import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { AgentStateManager } from './state/agent-state-manager';
import { SessionRegistry } from './session-registry';
import { WebSocketServer } from './ws/websocket-server';
import type { WsClient } from './ws/websocket-server';
import { ClaudeProvider } from './providers/claude-provider';
import { discoverClaudeDirs } from './providers/config-dirs';
import type { SessionPayload } from './providers/types';
import { MAX_NOTIFICATION_BYTES, parseNotification } from './hooks/notification';
import {
  isAllowedOrigin, isAllowedPeer, isAllowedRequest, isLanEnabled, isMisconfiguredClient, lanClientUrls, listLanAddresses, type AccessRules,
} from './access';
import { feedRows, type FeedRow } from './feed';
import type { AgentState } from './types';

const PORT = Number(process.env.PORT || 4444);
const CLIENT_URL = process.env.CLIENT_URL ?? 'http://localhost:4445';
const LAN_ENABLED = isLanEnabled(process.env.AGENT_QUEST_LAN);
const IDLE_THRESHOLD_MS = 5 * 60_000;       // 5 minutes without events → idle
const COMPLETED_THRESHOLD_MS = 30 * 60_000; // 30 minutes idle → completed
const STALE_THRESHOLD_MS = 2 * 60 * 60_000; // 2 hours completed → remove (keep min 5)
const SWEEP_INTERVAL_MS = 10_000;           // how often statuses age and dead pids are noticed
const SESSION_MAX_AGE_MS = 3 * 60 * 60_000; // skip JSONL files older than 3h on startup
const MIN_VISIBLE_AGENTS = 5;               // always keep at least 5 agents visible
// Subagents have no pidfile, so we lean on the `busy` flag (set by JSONL tool
// events, cleared by turn-end) to decide between "still working" and "finished".
// Busy subagents stay active up to the crash timeout; non-busy ones get a
// tight idle/completed sweep so the dashboard doesn't accumulate ghosts.
const SUBAGENT_IDLE_THRESHOLD_MS = 120_000;                // 2 min silent, post turn-end → idle
const SUBAGENT_COMPLETED_THRESHOLD_MS = 5 * 60_000;        // 5 min idle → completed
const SUBAGENT_BUSY_COMPLETED_THRESHOLD_MS = 15 * 60_000;  // 15 min busy silent → presumed crashed

const app = new Hono<{ Bindings: { peer: string } }>();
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

// --- Access: only the village's own pages, from this machine or the LAN ---
const ACCESS_TTL_MS = 5_000; // how long a Wi-Fi change may go unnoticed
let rules: AccessRules = { clientUrl: CLIENT_URL, lan: [] };
let rulesReadAt = 0;
function accessRules(): AccessRules {
  if (LAN_ENABLED && Date.now() - rulesReadAt > ACCESS_TTL_MS) {
    rules = { clientUrl: CLIENT_URL, lan: listLanAddresses() };
    rulesReadAt = Date.now();
  }
  return rules;
}

let warnedAboutPort = false;
function refuse(req: Request): Response {
  const origin = req.headers.get('origin') ?? '';
  if (!warnedAboutPort && isMisconfiguredClient(origin, accessRules())) {
    warnedAboutPort = true;
    console.warn(`[Server] Refused the village at ${origin}: set CLIENT_URL to its port (now ${CLIENT_URL}).`);
  }
  return new Response('Forbidden', { status: 403 });
}

app.use('*', cors({ origin: (origin) => (isAllowedOrigin(origin, accessRules()) ? origin : CLIENT_URL) }));

// --- HTTP endpoints ---
app.get('/api/health', (c) => c.json({ status: 'ok', agents: stateManager.getAll().length, clients: wsServer.clientCount }));

app.get('/api/agents', (c) => c.json(stateManager.getAll()));

// Claude Code's Notification hook (installed by hand, see docs/guides/configuration.md); only permission prompts matter here.
app.post('/api/hooks/notification', async (c) => {
  // The hook runs on this machine; another device could only fake a prompt.
  if (!isAllowedPeer(c.env.peer, { lan: [] })) return c.json({ error: 'only from this machine' }, 403);
  // Requiring JSON makes a browser preflight the request, so a web page cannot post here unnoticed.
  if (!(c.req.header('content-type') ?? '').includes('application/json')) return c.json({ error: 'expected application/json' }, 415);
  const raw = await c.req.text();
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

/** Feed a batch into the state manager, then send each agent it touched once, in its final state. Returns its feed rows. */
async function applyBatch({ events, ...meta }: SessionPayload): Promise<FeedRow[]> {
  // A session that just started is not in the registry yet; without this it would look dead until the next scan.
  if (meta.isSubagent !== true) await sessionRegistry.recheck(meta.sessionId);

  const added = new Set<AgentState>();
  const changed = new Set<AgentState>();
  const rows: FeedRow[] = [];
  for (const event of events) {
    // Subagent lines carry the parent's sessionId: rekey them so each subagent is its own villager.
    event.sessionId = meta.sessionId;
    const result = stateManager.processEvent(event, meta);
    if (result === null) continue; // resume-hint dump or telemetry with no visible change
    (result.isNew ? added : changed).add(result.agent);
    for (const other of result.alsoChanged) changed.add(other);
    rows.push(...feedRows(event, result.agent));
  }
  for (const agent of added) wsServer.broadcastNewAgent(agent);
  for (const agent of changed) if (!added.has(agent)) wsServer.broadcastAgentUpdate(agent);
  return rows;
}

const claudeProvider = new ClaudeProvider({ maxAgeMs: SESSION_MAX_AGE_MS });

// Pid data comes first, so the first read of the logs already knows which sessions are alive.
sessionRegistry.setConfigDirs(await discoverClaudeDirs());
await sessionRegistry.scan();
console.log(`[SessionRegistry] live session ids: ${sessionRegistry.snapshot().length}`);

// Start the provider before the HTTP server so the first snapshot already carries the discovered configDirs.
await claudeProvider.start({
  onSessionStart: async (payload) => {
    console.log(`[Server] new session: ${payload.sessionId} (${payload.source}, ${payload.configDir})`);
    await applyBatch(payload); // history, so nothing goes to the feed
  },
  onSessionEvents: async (payload) => {
    for (const row of await applyBatch(payload)) {
      wsServer.broadcastActivityLog(payload.sessionId, row.action, row.detail, row.timestamp);
    }
  },
});

if (claudeProvider.getConfigDirs().length === 0) {
  console.warn('[Server] WARNING: no Claude Code install detected. Start a session to see villagers here.');
}

// --- Lifecycle: refresh the live pids, age every agent, drop the ones finished long ago ---
let knownConfigDirs = JSON.stringify(claudeProvider.getConfigDirs());
async function sweep(): Promise<void> {
  const dirs = claudeProvider.getConfigDirs();
  const nextConfigDirs = JSON.stringify(dirs);
  if (nextConfigDirs !== knownConfigDirs) {
    knownConfigDirs = nextConfigDirs;
    sessionRegistry.setConfigDirs(dirs);
    wsServer.broadcastSnapshot(stateManager.getAll(), dirs);
  }
  await sessionRegistry.scan();
  for (const sessionId of stateManager.refreshAll()) {
    const agent = stateManager.getAgent(sessionId);
    if (agent !== undefined) wsServer.broadcastAgentUpdate(agent);
  }
  const removed = stateManager.cleanupStaleAgents(STALE_THRESHOLD_MS, MIN_VISIBLE_AGENTS);
  for (const sessionId of removed) {
    claudeProvider.forget(sessionId);
    wsServer.broadcastAgentRemove(sessionId);
  }
  if (removed.length > 0) console.log(`[Server] cleaned up ${removed.length} stale agent(s)`);
}
setInterval(() => {
  sweep().catch((err) => console.error('[Server] sweep failed:', err));
}, SWEEP_INTERVAL_MS);

// --- Start ---
const server = Bun.serve({
  port: PORT,
  hostname: LAN_ENABLED ? undefined : 'localhost',
  maxRequestBodySize: MAX_NOTIFICATION_BYTES, // the hook is the only request with a body
  fetch(req, server) {
    const peer = server.requestIP(req)?.address ?? '';
    if (!isAllowedRequest(req, peer, accessRules())) return refuse(req);

    // WebSocket upgrade
    if (new URL(req.url).pathname === '/ws') {
      const id = crypto.randomUUID();
      const upgraded = server.upgrade(req, { data: { id } });
      if (upgraded) return undefined;
      return new Response('WebSocket upgrade failed', { status: 400 });
    }

    // Hono handles HTTP
    return app.fetch(req, { peer });
  },
  websocket: {
    data: {} as WsClient['data'],
    open(ws: WsClient) {
      wsServer.handleOpen(ws);
      wsServer.sendSnapshot(ws, stateManager.getAll(), claudeProvider.getConfigDirs());
    },
    close(ws: WsClient) {
      wsServer.handleClose(ws);
    },
    message() {
      // The client sends nothing.
    },
  },
});

console.log(`[Server] API and WebSocket on port ${server.port}`);
console.log(`[Server] Open the village: ${CLIENT_URL}`);
if (LAN_ENABLED) {
  const urls = lanClientUrls(accessRules());
  if (urls.length === 0) console.log('[Server] No network found, so other devices cannot open it.');
  for (const url of urls) console.log(`[Server] From your phone, on the same Wi-Fi: ${url}`);
}
