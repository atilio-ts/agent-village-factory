import { networkInterfaces } from 'node:os';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { AgentStateManager } from './state/agent-state-manager';
import type { SessionMeta } from './state/agent-state-manager';
import { SessionRegistry } from './session-registry';
import { WebSocketServer } from './ws/websocket-server';
import type { WsClient } from './ws/websocket-server';
import { ClaudeProvider } from './providers/claude-provider';
import type { ProviderHandlers, SessionStartPayload, SessionEventsPayload } from './providers/types';
import type { ParsedEvent } from './parsers/session-parser';
import { MAX_NOTIFICATION_BYTES, parseNotification } from './hooks/notification';
import type { AgentState } from './types';

/** Return IPv4 addresses bound to non-internal, non-link-local interfaces. */
function listLanAddresses(): string[] {
  const ifaces = networkInterfaces();
  const out: string[] = [];
  for (const entries of Object.values(ifaces)) {
    if (entries === undefined) continue;
    for (const e of entries) {
      if (e.family !== 'IPv4') continue;
      if (e.internal) continue;
      if (e.address.startsWith('169.254.')) continue; // link-local, skip
      out.push(e.address);
    }
  }
  return out;
}

const PORT = Number(process.env.PORT) || 4444;
const CLIENT_URL = process.env.CLIENT_URL ?? 'http://localhost:4445';
const LAN_ENABLED = /^(1|true|yes|on)$/i.test(process.env.AGENT_QUEST_LAN ?? '');
const IDLE_THRESHOLD_MS = 5 * 60_000;       // 5 minutes without events → idle
const COMPLETED_THRESHOLD_MS = 30 * 60_000; // 30 minutes idle → completed
const STALE_THRESHOLD_MS = 2 * 60 * 60_000; // 2 hours completed → remove (keep min 5)
const SESSION_MAX_AGE_MS = 3 * 60 * 60_000; // skip JSONL files older than 3h on startup
const MIN_VISIBLE_AGENTS = 5;               // always keep at least 5 agents visible
// Subagents have no pidfile, so we lean on the `busy` flag (set by JSONL tool
// events, cleared by turn-end) to decide between "still working" and "finished".
// Busy subagents stay active up to the crash timeout; non-busy ones get a
// tight idle/completed sweep so the dashboard doesn't accumulate ghosts.
const SUBAGENT_IDLE_THRESHOLD_MS = 120_000;                // 2 min silent, post turn-end → idle
const SUBAGENT_COMPLETED_THRESHOLD_MS = 5 * 60_000;        // 5 min idle → completed
const SUBAGENT_BUSY_COMPLETED_THRESHOLD_MS = 15 * 60_000;  // 15 min busy silent → presumed crashed

const app = new Hono();
const sessionRegistry = new SessionRegistry({ configDirs: [] });
const stateManager = new AgentStateManager({
  idleThresholdMs: IDLE_THRESHOLD_MS,
  completedThresholdMs: COMPLETED_THRESHOLD_MS,
  subagentIdleThresholdMs: SUBAGENT_IDLE_THRESHOLD_MS,
  subagentCompletedThresholdMs: SUBAGENT_COMPLETED_THRESHOLD_MS,
  subagentBusyCompletedThresholdMs: SUBAGENT_BUSY_COMPLETED_THRESHOLD_MS,
  livenessOracle: sessionRegistry,
  // Optional escape hatch for installs whose settings.json doesn't reveal the window.
  claudeContextWindowOverride: process.env.AGENT_QUEST_CLAUDE_CONTEXT_WINDOW,
});
const wsServer = new WebSocketServer();

// --- CORS for client on :4445 ---
// In LAN mode we reflect any origin (the client is served from the host's
// LAN IP which we can't know in advance). Otherwise we stick to the
// configured CLIENT_URL for a tight localhost-only default.
console.log('[Server] CORS config', {
  LAN_ENABLED,
  AGENT_QUEST_LAN_env: process.env.AGENT_QUEST_LAN ?? '(unset)',
  CLIENT_URL,
});
app.use('*', cors({
  origin: LAN_ENABLED ? (origin) => origin ?? CLIENT_URL : CLIENT_URL,
}));

// --- HTTP endpoints ---
app.get('/api/health', (c) => c.json({ status: 'ok', agents: stateManager.getAll().length, clients: wsServer.clientCount }));

app.get('/api/agents', (c) => c.json(stateManager.getAll()));

// Claude Code's Notification hook (installed by hand, see README); only permission prompts matter here.
app.post('/api/hooks/notification', async (c) => {
  // Requiring JSON makes a browser preflight the request, so a web page cannot post here unnoticed.
  if (!(c.req.header('content-type') ?? '').includes('application/json')) return c.json({ error: 'expected application/json' }, 415);
  if (Number(c.req.header('content-length') ?? 0) > MAX_NOTIFICATION_BYTES) return c.json({ error: 'payload too large' }, 413);
  const raw = await c.req.text();
  if (raw.length > MAX_NOTIFICATION_BYTES) return c.json({ error: 'payload too large' }, 413);
  let body: unknown = null;
  try { body = JSON.parse(raw); } catch { /* reported as invalid below */ }
  const result = parseNotification(body);
  if (result.kind === 'invalid') return c.json({ error: result.error }, 400);
  if (result.kind === 'ignored') return c.json({ ok: true, ignored: true });
  if (stateManager.markPermission(result.sessionId, result.message, Date.now())) {
    const agent = stateManager.getAgent(result.sessionId);
    if (agent !== undefined) wsServer.broadcastAgentUpdate(agent);
  }
  return c.json({ ok: true });
});

// --- Provider handlers: shared logic that every SessionProvider feeds into ---
function broadcastAgentEventSideEffects(event: ParsedEvent, agent: AgentState): void {
  // Broadcast activity log for tool calls. Skill rows show the skill name —
  // the tool has no file/command to show otherwise.
  for (const tc of event.toolCalls) {
    const skill = tc.name === 'Skill' && typeof tc.input['skill'] === 'string' ? tc.input['skill'] : undefined;
    const detail = skill ?? event.file ?? event.command ?? '';
    wsServer.broadcastActivityLog(event.sessionId, tc.name, detail, tc.timestamp);
  }

  // Every failed tool result gets a row, whatever its error level; user rejections are not failures.
  if (event.toolError !== undefined && event.toolError !== 'user' && event.errorText) {
    wsServer.broadcastActivityLog(event.sessionId, 'Error', event.errorText, event.timestamp);
  }

  // Skills loaded without a Skill tool call still get a feed row.
  if (event.skillInvocations !== undefined && !event.toolCalls.some((tc) => tc.name === 'Skill')) {
    for (const name of event.skillInvocations) {
      wsServer.broadcastActivityLog(event.sessionId, 'Skill', name, event.timestamp);
    }
  }

  // Context compaction: the conversation was summarized to make room.
  if (event.isCompaction === true) {
    const n = agent.context?.compactions ?? 1;
    wsServer.broadcastActivityLog(event.sessionId, 'Compact', `context compacted (#${n})`, event.timestamp);
  }

  // User prompts: feed shows the message that kicked off the turn.
  // Skip resume hints (historical last-prompt dumps) and subagents (their
  // "prompt" is the parent's tool_use input, already visible as a Task row).
  if (
    event.kind === 'task' &&
    event.currentTask !== undefined &&
    event.isResumeHint !== true &&
    !agent.isSubagent
  ) {
    const detail = event.currentTask.length > 500
      ? `${event.currentTask.slice(0, 500)}…`
      : event.currentTask;
    wsServer.broadcastActivityLog(event.sessionId, 'Prompt', detail, event.timestamp);
  }

  // Claude's text reply at turn-end. The full message lives on AgentState
  // (DetailPanel lets the user expand it), but the activity feed row stays
  // compact — cap it here so scrolling the feed doesn't render walls of text.
  if (event.isTurnEnd === true && event.lastMessage !== undefined) {
    const feedDetail = event.lastMessage.length > 300
      ? `${event.lastMessage.slice(0, 300)}…`
      : event.lastMessage;
    wsServer.broadcastActivityLog(event.sessionId, 'Reply', feedDetail, event.timestamp);
  }
}

function sessionMetaOf(payload: SessionStartPayload | SessionEventsPayload): SessionMeta {
  return {
    configDir: payload.configDir,
    source: payload.source,
    nameOverride: payload.nameOverride,
    isSubagent: payload.isSubagent,
    parentId: payload.parentId,
    depth: payload.depth,
    subagentType: payload.subagentType,
    isWorkflow: payload.isWorkflow,
    spawnToolUseId: payload.spawnToolUseId,
    configuredModel: payload.configuredModel,
  };
}

const providerHandlers: ProviderHandlers = {
  onSessionStart: async (payload: SessionStartPayload) => {
    console.log(`[Server] new session: ${payload.sessionId} (${payload.source}, ${payload.configDir})`);
    const meta = sessionMetaOf(payload);
    for (const event of payload.events) {
      // Subagent JSONL lines carry the PARENT's sessionId — rekey on the
      // filename-derived id so each subagent becomes its own hero instead
      // of being folded into the parent agent.
      event.sessionId = payload.sessionId;
      const result = stateManager.processEvent(event, meta);
      if (result !== null && result.isNew) {
        wsServer.broadcastNewAgent(result.agent);
        // A parent discovered after its subagents recolors them.
        for (const other of result.alsoChanged ?? []) wsServer.broadcastAgentUpdate(other);
      }
    }
    // Broadcast final state after processing all events
    const agent = stateManager.getAgent(payload.sessionId);
    if (agent !== undefined) wsServer.broadcastAgentUpdate(agent);
  },

  onSessionEvents: (payload: SessionEventsPayload) => {
    const meta = sessionMetaOf(payload);
    for (const event of payload.events) {
      // See note in onSessionStart: rekey to filename-derived id for subagents.
      event.sessionId = payload.sessionId;
      const result = stateManager.processEvent(event, meta);
      if (result === null) continue; // resume-hint dump or telemetry with no visible change

      if (result.isNew) {
        wsServer.broadcastNewAgent(result.agent);
      } else {
        wsServer.broadcastAgentUpdate(result.agent);
      }
      for (const other of result.alsoChanged ?? []) {
        wsServer.broadcastAgentUpdate(other);
      }

      broadcastAgentEventSideEffects(event, result.agent);
    }
  },
};

const claudeProvider = new ClaudeProvider({ maxAgeMs: SESSION_MAX_AGE_MS });

function allConfigDirs(): readonly string[] {
  return claudeProvider.getConfigDirs();
}

// --- Lifecycle: active → idle (5m) → completed (30m) → removed (2h, keep min 5) ---
setInterval(() => {
  // active → idle (5 min without events)
  const idled = stateManager.checkIdleAgents(IDLE_THRESHOLD_MS);
  for (const sessionId of idled) {
    const agent = stateManager.getAgent(sessionId);
    if (agent !== undefined) {
      wsServer.broadcastAgentUpdate(agent);
    }
  }

  // idle → completed (30 min without events)
  const completed = stateManager.checkCompletedAgents(COMPLETED_THRESHOLD_MS);
  for (const sessionId of completed) {
    const agent = stateManager.getAgent(sessionId);
    if (agent !== undefined) {
      wsServer.broadcastAgentUpdate(agent);
    }
  }

  // remove completed agents older than 2h (always keep at least 5)
  const removed = stateManager.cleanupStaleAgents(STALE_THRESHOLD_MS, MIN_VISIBLE_AGENTS);
  for (const sessionId of removed) {
    wsServer.broadcastAgentComplete(sessionId);
  }

  if (removed.length > 0) {
    console.log(`[Server] cleaned up ${removed.length} stale agent(s)`);
  }
}, 30_000);

// Start the provider before the HTTP server so the first snapshot already carries the discovered configDirs.
await claudeProvider.start(providerHandlers);

if (allConfigDirs().length === 0) {
  console.warn('[Server] WARNING: no Claude Code install detected. Start a session to see heroes here.');
}

// Seed the liveness registry with the same config dirs the watcher just
// auto-discovered, then prime it synchronously so the first WS snapshot can
// already filter out phantom sessions.
sessionRegistry.setConfigDirs(claudeProvider.getConfigDirs());
await sessionRegistry.start(10_000);
console.log(`[SessionRegistry] live session ids: ${sessionRegistry.snapshot().length}`);

// Every time the registry refreshes, re-derive every agent's status so that
// sessions that just died get demoted to `completed`, and resumed pids come
// back into view without waiting for the next JSONL event.
let knownConfigDirs = JSON.stringify(allConfigDirs());
setInterval(() => {
  const dirs = allConfigDirs();
  const nextConfigDirs = JSON.stringify(dirs);
  if (nextConfigDirs !== knownConfigDirs) {
    knownConfigDirs = nextConfigDirs;
    sessionRegistry.setConfigDirs(claudeProvider.getConfigDirs());
    wsServer.broadcastSnapshot(stateManager.getAll(), dirs);
  }
  const changed = stateManager.refreshAll();
  for (const sessionId of changed) {
    const agent = stateManager.getAgent(sessionId);
    if (agent !== undefined) wsServer.broadcastAgentUpdate(agent);
  }
}, 10_000);

// --- Start ---
const server = Bun.serve({
  port: PORT,
  fetch(req, server) {
    // WebSocket upgrade
    if (new URL(req.url).pathname === '/ws') {
      const id = crypto.randomUUID();
      const upgraded = server.upgrade(req, { data: { id } });
      if (upgraded) return undefined;
      return new Response('WebSocket upgrade failed', { status: 400 });
    }

    // Hono handles HTTP
    return app.fetch(req);
  },
  websocket: {
    open(ws: WsClient) {
      wsServer.handleOpen(ws);
      wsServer.sendSnapshot(ws, stateManager.getAll(), allConfigDirs());
    },
    close(ws: WsClient) {
      wsServer.handleClose(ws);
    },
    message() {
      // The client sends nothing.
    },
  },
});

console.log(`[Server] Agent Village Factory server running on http://localhost:${PORT}`);
console.log(`[Server] WebSocket endpoint: ws://localhost:${PORT}/ws`);
console.log(`[Server] Health check: http://localhost:${PORT}/api/health`);

if (LAN_ENABLED) {
  const lanIps = listLanAddresses();
  if (lanIps.length === 0) {
    console.log(`[Server] LAN mode enabled but no non-internal IPv4 interfaces found.`);
  } else {
    console.log(`[Server] LAN mode enabled — reachable from other devices at:`);
    for (const ip of lanIps) {
      console.log(`[Server]   http://${ip}:${PORT} (API)  |  http://${ip}:4445 (UI)`);
    }
    console.log(`[Server] If this is the first time, macOS will prompt to allow incoming connections — click Allow.`);
  }
}
