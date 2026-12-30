import type { SessionPayload } from '../providers/types';
import type { AgentState, ErrorLevel, HeroColor } from '../types';
import { HERO_COLORS, estimateTokens } from '../types';
import { USER_INPUT_TOOLS, extractFileFromToolUse, toolNameToActivity, type ParsedEvent, type ToolResultInfo } from '../parsers/session-parser';
import { cwdBasename, deriveAgentName, isSubagentSessionId, looksLikeSessionPrefix, projectKey } from './agent-naming';
import {
  applyAttribution, applySkillLoad, countUsage, creditPluginResult, isRealModelId, newUsageLedger, recordCompaction, recordPluginCall,
  recordSkillInvocation, type UsageLedger,
} from './agent-usage';

const EDIT_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit']);
/** Tools that spawn a subagent whose result flows back as a tool_result / task-notification. */
const AGENT_TOOLS = new Set(['Agent', 'Task']);
/** Per-agent cap on tool_use ids remembered while their result is pending. */
const TOOL_USE_INDEX_CAP = 500;
/** Caps on the cross-session maps that can otherwise grow for the life of the process. */
const PENDING_AGENT_RESULTS_CAP = 1000;
const PENDING_HINTS_CAP = 200;
const REPEATED_TOOL_ERRORS = 3;
/** Error texts kept per agent for the detail panel. */
const ERRORS_CAP = 10;

function countExternal(event: ParsedEvent): number {
  return event.toolCalls.filter((tc) => toolNameToActivity(tc.name) === 'external').length;
}

const TEMP_PATH = /^\/(?:private\/)?(?:tmp|var\/folders)\//;

/** Temporary files are not the session's work, unless its project lives there. */
function isProjectFile(path: string, cwd: string): boolean {
  return !TEMP_PATH.test(path) || (cwd.length > 0 && path.startsWith(`${projectKey(cwd)}/`));
}

function isUsableTime(ts: number): boolean {
  return Number.isFinite(ts) && ts > 0;
}

/** Raise the agent's error level; never lowers it. */
function flagError(agent: AgentState, level: ErrorLevel, timestamp: number): void {
  if (agent.errorLevel !== 'severe') agent.errorLevel = level;
  agent.lastErrorAt = timestamp;
}

function resetFailures(t: AgentTelemetry): void {
  t.failedTools = 0;
  t.realFailures = 0;
  t.deniedSinceSuccess = false;
}

/** Add an entry, dropping the oldest one when the Map is full (insertion order = age). */
function setCapped<V>(map: Map<string, V>, key: string, value: V, cap: number): void {
  if (!map.has(key) && map.size >= cap) map.delete(map.keys().next().value!);
  map.set(key, value);
}

export interface ProcessResult {
  agent: AgentState;
  isNew: boolean;
  /** Other agents whose visible state this event changed (e.g. a child agent receiving its result size). */
  alsoChanged: AgentState[];
}

/** Facts a provider knows about a session that the events themselves don't carry. */
export type SessionMeta = Partial<Omit<SessionPayload, 'sessionId' | 'events'>>;

/** Live-session oracle: tells the state manager whether a sessionId has a live Claude pid. */
export interface SessionLivenessOracle {
  /** True once at least one session dir has been scanned. When false the manager falls back to JSONL-only lifecycle. */
  hasAnyLive(): boolean;
  /** True if the sessionId is present in a `<configDir>/sessions/<pid>.json` whose pid is alive. */
  isLive(sessionId: string): boolean;
}

export interface AgentStateManagerOptions {
  /** Age above which an agent transitions from active → idle (ms). Default 5 min. */
  idleThresholdMs?: number;
  /** Age above which an agent transitions from idle → completed (ms). Default 30 min. */
  completedThresholdMs?: number;
  /** Grace window for busy agents — they stay active up to this age before going idle. Default 20 min. */
  busyIdleGraceMs?: number;
  /**
   * Subagent idle threshold (ms), applied only when `busy=false` (post turn-end).
   * Busy subagents never flip to idle — they are considered still working. Default 120s.
   */
  subagentIdleThresholdMs?: number;
  /** Subagent idle → completed threshold (ms), applied only when `busy=false`. Default 5 min. */
  subagentCompletedThresholdMs?: number;
  /**
   * Subagent crash timeout (ms): a `busy=true` subagent silent past this is
   * presumed crashed and is force-completed. Covers long single tool runs
   * (big Edit, slow MCP call, long Opus turn) without risking indefinite
   * ghosts. Default 15 min.
   */
  subagentBusyCompletedThresholdMs?: number;
  /** Optional oracle for cross-referencing sessions against live Claude pids. */
  livenessOracle?: SessionLivenessOracle;
  /** Forces the Claude context window (tokens) for every session, e.g. from `AGENT_QUEST_CLAUDE_CONTEXT_WINDOW`. */
  claudeContextWindowOverride?: string;
}

interface ToolUseRef {
  /** Plugin / MCP server the tool_use belongs to, for result-size attribution. */
  plugin?: string;
  /** File an edit tool_use writes, listed once its result says it worked. */
  file?: string;
  /** True for Agent/Task tool_uses whose result is a subagent's report. */
  isAgent: boolean;
  /** The Agent tool_use asked for run_in_background: its result is never the final report. */
  background?: boolean;
}

/** Per-agent bookkeeping that never leaves the server. */
interface AgentTelemetry extends UsageLedger {
  /** tool_use id → what to attribute its result to, until the result arrives. */
  toolUseIndex: Map<string, ToolUseRef>;
  /** The latest event ended the turn: the session waits for the user for as long as its pid lives. */
  turnEnded: boolean;
  /** AskUserQuestion / ExitPlanMode tool_use ids still waiting for the user's answer. */
  pendingUserInput: Set<string>;
  /** Failed tool results since the last success, user rejections aside. */
  failedTools: number;
  /** Failures since the last success that were not PreToolUse hook blocks. */
  realFailures: number;
  /** A permission denial happened since the last success. */
  deniedSinceSuccess: boolean;
  /** When the parent got this subagent's task-notification; later events mean it was resumed. */
  stoppedAt?: number;
}

function newTelemetry(): AgentTelemetry {
  return {
    ...newUsageLedger(),
    toolUseIndex: new Map(),
    turnEnded: false,
    pendingUserInput: new Set(),
    failedTools: 0,
    realFailures: 0,
    deniedSinceSuccess: false,
  };
}

/** Session labels that arrived before the session's first real event. */
interface SessionHints {
  title?: string;
  agentSetting?: string;
}

export class AgentStateManager {
  private agents = new Map<string, AgentState>();
  private telemetry = new Map<string, AgentTelemetry>();
  /** Parent Agent tool_use id → child agent id. */
  private spawnIndex = new Map<string, string>();
  /** Subagent results (tokens) seen before their child agent was discovered. */
  private pendingAgentResults = new Map<string, number>();
  /** Task-notification timestamps seen before their child agent was discovered. */
  private pendingStops = new Map<string, number>();
  /** Title / agent setting seen before the agent existed, applied on creation. */
  private pendingHints = new Map<string, SessionHints>();
  private colorIndex = 0;
  private idleThresholdMs: number;
  private completedThresholdMs: number;
  private busyIdleGraceMs: number;
  private subagentIdleThresholdMs: number;
  private subagentCompletedThresholdMs: number;
  private subagentBusyCompletedThresholdMs: number;
  private livenessOracle: SessionLivenessOracle | undefined;
  private claudeContextWindowOverride: string | undefined;

  constructor(opts: AgentStateManagerOptions = {}) {
    this.idleThresholdMs = opts.idleThresholdMs ?? 5 * 60_000;
    this.completedThresholdMs = opts.completedThresholdMs ?? 30 * 60_000;
    this.busyIdleGraceMs = opts.busyIdleGraceMs ?? 20 * 60_000;
    this.subagentIdleThresholdMs = opts.subagentIdleThresholdMs ?? 120_000;
    this.subagentCompletedThresholdMs = opts.subagentCompletedThresholdMs ?? 5 * 60_000;
    this.subagentBusyCompletedThresholdMs = opts.subagentBusyCompletedThresholdMs ?? 15 * 60_000;
    this.livenessOracle = opts.livenessOracle;
    this.claudeContextWindowOverride = opts.claudeContextWindowOverride;
  }

  processEvent(event: ParsedEvent, meta: SessionMeta = {}): ProcessResult | null {
    const existing = this.agents.get(event.sessionId);

    // Resume hints (last-prompt dumps) never create new agents and never advance
    // lifecycle timers — they would otherwise resurrect historical sessions.
    if (event.isResumeHint === true) {
      if (existing === undefined) return null;
      if (event.currentTask !== undefined) {
        existing.currentTask = event.currentTask;
      }
      return { agent: existing, isNew: false, alsoChanged: [] };
    }

    if (event.kind === 'telemetry') return this.processTelemetry(existing, event);
    if (existing !== undefined) return this.advanceAgent(existing, event, meta);
    // An interruption alone says nothing about a session not seen yet.
    return event.interrupted === true ? null : this.discoverAgent(event, meta);
  }

  private discoverAgent(event: ParsedEvent, meta: SessionMeta): ProcessResult {
    const agent = this.createAgent(event, meta);
    this.agents.set(event.sessionId, agent);
    this.registerSpawn(agent, meta.spawnToolUseId);
    this.applyHints(agent);
    this.applySessionLabels(agent, event);
    this.ingestToolLine(agent, event);
    this.applyDerivedStatus(agent);
    this.applyTurnAndError(agent, event);
    // Liveness wins over turn-end: a dead pid can't be mid-turn.
    this.applyLivenessOverride(agent);
    if (agent.completedAt !== undefined) agent.completedAt = Math.min(agent.completedAt, agent.lastEvent);
    return { agent, isNew: true, alsoChanged: this.adoptChildren(agent) };
  }

  private advanceAgent(agent: AgentState, event: ParsedEvent, meta: SessionMeta): ProcessResult {
    const alsoChanged = this.refreshSubagentMeta(agent, meta);
    this.applySessionLabels(agent, event);
    this.clearPermission(agent, event);
    this.telemetryFor(agent).turnEnded = false;
    if (event.kind === 'task') {
      this.applyTaskUpdate(agent, event);
      this.applyDerivedStatus(agent);
    } else {
      this.updateAgent(agent, event);
      this.applyDerivedStatus(agent);
      this.applyTurnAndError(agent, event);
      this.applyLivenessOverride(agent);
      for (const changed of this.settleToolResults(agent, event)) {
        if (changed !== agent) alsoChanged.push(changed);
      }
    }
    return { agent, isNew: false, alsoChanged };
  }

  /**
   * Telemetry lines (tool results, skill bodies, compaction markers) only feed
   * accounting: no activity or timer changes, and they never create an agent.
   */
  private processTelemetry(existing: AgentState | undefined, event: ParsedEvent): ProcessResult | null {
    if (existing === undefined) {
      this.stashHints(event);
      return null;
    }
    const changed = this.applyTelemetry(existing, event);
    // This agent goes first when it changed at all.
    const first = changed.has(existing) ? existing : [...changed][0];
    if (first === undefined) return null;
    changed.delete(first);
    return { agent: first, isNew: false, alsoChanged: [...changed] };
  }

  /**
   * A subagent can be seen before its meta.json exists: take the facts it
   * reports now and move it under its real parent. Returns the descendants
   * that changed color.
   */
  private refreshSubagentMeta(agent: AgentState, meta: SessionMeta): AgentState[] {
    if (!agent.isSubagent) return [];
    agent.subagentType ??= meta.subagentType;
    if (meta.nameOverride) agent.name = meta.nameOverride;
    if (meta.spawnToolUseId !== undefined && !this.spawnIndex.has(meta.spawnToolUseId)) this.registerSpawn(agent, meta.spawnToolUseId);
    if (meta.parentId === undefined || meta.parentId === agent.parentId) return [];
    agent.parentId = meta.parentId;
    if (meta.depth !== undefined) agent.depth = meta.depth;
    const parent = this.agents.get(meta.parentId);
    if (parent !== undefined) agent.heroColor = parent.heroColor;
    return this.adoptChildren(agent);
  }

  /** Re-run derived status on every tracked agent; returns the ids that changed. The only sweep that ages agents. */
  refreshAll(): string[] {
    const changed: string[] = [];
    for (const agent of this.agents.values()) {
      const before = agent.status;
      const beforeActivity = agent.currentActivity;
      this.applyDerivedStatus(agent);
      if (agent.status !== before || agent.currentActivity !== beforeActivity) {
        changed.push(agent.id);
      }
    }
    return changed;
  }

  /**
   * With pid data at hand, a session (never a subagent: they have no pidfile)
   * that matches no live Claude pid is over. Returns true when that applied.
   */
  private applyLivenessOverride(agent: AgentState): boolean {
    if (agent.isSubagent || !this.livenessOracle?.hasAnyLive() || this.livenessOracle.isLive(agent.id)) return false;
    this.rest(agent, 'completed');
    return true;
  }

  private setStatus(agent: AgentState, status: AgentState['status']): void {
    agent.status = status;
    if (status !== 'completed') delete agent.completedAt;
    else agent.completedAt ??= Date.now();
  }

  /** The agent stopped working: nothing in progress survives. */
  private rest(agent: AgentState, status: 'idle' | 'completed'): void {
    this.setStatus(agent, status);
    agent.currentActivity = 'idle';
    agent.busy = false;
    delete agent.permission;
  }

  /** The turn is over; the 'idle' activity keeps the hero off the thinking building while it waits. */
  private waitForUser(agent: AgentState): void {
    this.setStatus(agent, 'waiting');
    agent.currentActivity = 'idle';
  }

  /** True when the oracle has pid data and this session's pid is among the live ones. */
  private hasLivePid(agent: AgentState): boolean {
    return this.livenessOracle !== undefined && this.livenessOracle.hasAnyLive() && this.livenessOracle.isLive(agent.id);
  }

  /** Derive status from the age of the agent's last event. */
  private applyDerivedStatus(agent: AgentState): void {
    if (this.applyLivenessOverride(agent)) return;
    if (agent.isSubagent) this.deriveSubagentStatus(agent);
    else this.deriveSessionStatus(agent);
  }

  private deriveSubagentStatus(agent: AgentState): void {
    if (this.isStopped(agent)) {
      this.rest(agent, 'completed');
      return;
    }
    // A newer event means the subagent was resumed.
    delete this.telemetryFor(agent).stoppedAt;
    // Mid-tool a subagent can stay silent for minutes: it is never idle, only presumed crashed in the end.
    const idleAfter = agent.busy === true ? Infinity : this.subagentIdleThresholdMs;
    const completedAfter = agent.busy === true ? this.subagentBusyCompletedThresholdMs : this.subagentCompletedThresholdMs;
    const age = Date.now() - agent.lastEvent;
    if (age > completedAfter) this.rest(agent, 'completed');
    else if (age > idleAfter) this.rest(agent, 'idle');
    else this.setStatus(agent, 'active');
  }

  private deriveSessionStatus(agent: AgentState): void {
    const age = Date.now() - agent.lastEvent;
    const pidLive = this.hasLivePid(agent);
    const idleAfter = agent.busy === true ? this.busyIdleGraceMs : this.idleThresholdMs;
    if (!pidLive && age > this.completedThresholdMs) this.rest(agent, 'completed');
    else if (this.telemetryFor(agent).turnEnded && (pidLive || agent.status === 'waiting')) this.waitForUser(agent);
    // A pending permission prompt keeps the session active however long it waits.
    else if (age > idleAfter && agent.permission === undefined) this.rest(agent, 'idle');
    else this.setStatus(agent, 'active');
  }

  /** Overlay turn-end ('waiting') and error timestamps on top of derived status. */
  private applyTurnAndError(agent: AgentState, event: ParsedEvent): void {
    this.applyError(agent, event);
    if (event.isTurnEnd === true) {
      agent.busy = false;
      agent.interrupted = event.interrupted;
      agent.needsAnswer = event.toolCalls.some((tc) => USER_INPUT_TOOLS.has(tc.name)) || undefined;
      this.telemetryFor(agent).turnEnded = true;
      // Without a live pid, a turn that ended long ago leaves the session resting.
      if (!agent.isSubagent && (agent.status === 'active' || this.hasLivePid(agent))) this.waitForUser(agent);
    } else if (!this.isStopped(agent)) {
      // Any other non-task event means the agent is mid-turn.
      agent.busy = true;
    }
  }

  /** A subagent whose task-notification arrived and that wrote nothing newer since. */
  private isStopped(agent: AgentState): boolean {
    const stoppedAt = this.telemetry.get(agent.id)?.stoppedAt;
    return stoppedAt !== undefined && agent.lastEvent <= stoppedAt;
  }

  /**
   * Minor failures only reach the feed. Denials or REPEATED_TOOL_ERRORS in a row
   * show on the map. A turn that ends after one real failure is medium; after a
   * denial or two real failures it is severe and alerts, like an API error.
   */
  private applyError(agent: AgentState, event: ParsedEvent): void {
    const t = this.telemetryFor(agent);
    if (event.interrupted === true || event.toolError === 'user' || (event.toolSuccesses ?? 0) > 0) {
      resetFailures(t);
      if ((event.toolSuccesses ?? 0) > 0) this.clearError(agent, true);
    } else if (event.toolError !== undefined) {
      t.failedTools += 1;
      if (event.toolError !== 'hook') t.realFailures += 1;
      if (event.toolError === 'denied') t.deniedSinceSuccess = true;
      if (t.failedTools >= REPEATED_TOOL_ERRORS) flagError(agent, 'medium', event.timestamp);
    }
    if (event.toolError === 'denied') flagError(agent, 'medium', event.timestamp);
    const errorText = event.apiError === true ? event.lastMessage : event.toolError === 'user' ? undefined : event.errorText;
    if (errorText) agent.errors = [...agent.errors, errorText].slice(-ERRORS_CAP);
    if (event.isTurnEnd === true && t.realFailures > 0) {
      const severe = t.deniedSinceSuccess || t.realFailures >= 2;
      flagError(agent, severe ? 'severe' : 'medium', event.timestamp);
    }
    if (event.apiError === true) flagError(agent, 'severe', event.timestamp);
    if (event.isTurnEnd === true) resetFailures(t);
  }

  /** A severe error lasts until the user's next prompt, so the turn-end alert can still read it. */
  private clearError(agent: AgentState, keepSevere: boolean): boolean {
    if (keepSevere && agent.errorLevel === 'severe') return false;
    agent.errors = [];
    if (agent.errorLevel === undefined) return false;
    agent.errorLevel = undefined;
    agent.lastErrorAt = undefined;
    return true;
  }

  private applyTaskUpdate(agent: AgentState, event: ParsedEvent): void {
    if (event.currentTask !== undefined) agent.currentTask = event.currentTask;
    if (isUsableTime(event.timestamp)) agent.turnStart = event.timestamp;
    resetFailures(this.telemetryFor(agent));
    this.clearError(agent, false);
    // A user prompt is real activity: bump lastEvent so the agent gets revived
    // out of idle/completed when the next applyDerivedStatus runs.
    agent.lastEvent = event.timestamp;
    agent.busy = true;
    // A resting hero that starts thinking leaves idle; heroes already mid-activity keep theirs.
    if (agent.currentActivity === 'idle' && event.activity === 'thinking') agent.currentActivity = 'thinking';
  }

  getAgent(sessionId: string): AgentState | undefined {
    return this.agents.get(sessionId);
  }

  /** A permission prompt reported by the Notification hook; the next transcript line clears it. */
  markPermission(sessionId: string, message: string, now: number): boolean {
    const agent = this.agents.get(sessionId);
    if (agent === undefined || agent.isSubagent || agent.status !== 'active') return false;
    agent.permission = { since: now, message };
    return true;
  }

  private clearPermission(agent: AgentState, event: ParsedEvent): boolean {
    if (agent.permission === undefined || !Number.isFinite(event.timestamp) || event.timestamp <= agent.permission.since) return false;
    delete agent.permission;
    return true;
  }

  /**
   * Remove completed agents older than staleThresholdMs,
   * but always keep at least `minKeep` agents (the most recent by lastEvent).
   */
  cleanupStaleAgents(staleThresholdMs: number, minKeep = 5): string[] {
    const now = Date.now();

    // Collect candidates for removal (completed + old enough)
    const candidates: AgentState[] = [];
    for (const agent of this.agents.values()) {
      if (agent.status === 'completed' && now - (agent.completedAt ?? agent.lastEvent) > staleThresholdMs) {
        candidates.push(agent);
      }
    }

    if (candidates.length === 0) return [];

    // Ensure we keep at least minKeep agents total
    const totalAfterRemoval = this.agents.size - candidates.length;
    if (totalAfterRemoval < minKeep) {
      // Sort candidates by lastEvent desc — keep the most recent ones
      candidates.sort((a, b) => b.lastEvent - a.lastEvent);
      const maxRemovable = Math.max(0, this.agents.size - minKeep);
      candidates.splice(0, candidates.length - maxRemovable);
    }

    const removed: string[] = [];
    for (const agent of candidates) {
      this.agents.delete(agent.id);
      this.telemetry.delete(agent.id);
      for (const [toolUseId, childId] of this.spawnIndex) {
        if (childId === agent.id) this.spawnIndex.delete(toolUseId);
      }
      removed.push(agent.id);
    }

    return removed;
  }

  /** Return all agents sorted by lastEvent (most recent first). */
  getAll(): AgentState[] {
    return Array.from(this.agents.values()).sort((a, b) => b.lastEvent - a.lastEvent);
  }

  /**
   * A parent discovered after its subagents: pull every descendant onto its
   * color so the family reads as one group. Returns the agents that changed.
   */
  private adoptChildren(parent: AgentState, seen = new Set<string>([parent.id])): AgentState[] {
    const changed: AgentState[] = [];
    for (const a of this.agents.values()) {
      if (!a.isSubagent || a.parentId !== parent.id || seen.has(a.id)) continue;
      seen.add(a.id);
      if (a.heroColor !== parent.heroColor) {
        a.heroColor = parent.heroColor;
        changed.push(a);
      }
      changed.push(...this.adoptChildren(a, seen));
    }
    return changed;
  }

  private nextHeroColor(): HeroColor {
    const color = HERO_COLORS[this.colorIndex % HERO_COLORS.length]!;
    this.colorIndex++;
    return color;
  }

  /** Sessions of one project share a color; a new project (or one without cwd) takes a color no other project uses. */
  private pickProjectColor(cwd: string): HeroColor {
    const project = projectKey(cwd);
    const used = new Set<HeroColor>();
    for (const a of this.agents.values()) {
      if (a.isSubagent) continue;
      if (project.length > 0 && projectKey(a.cwd) === project) return a.heroColor;
      used.add(a.heroColor);
    }
    for (let i = 0; i < HERO_COLORS.length; i++) {
      const color = HERO_COLORS[(this.colorIndex + i) % HERO_COLORS.length]!;
      if (!used.has(color)) {
        this.colorIndex += i + 1;
        return color;
      }
    }
    return this.nextHeroColor();
  }

  private createAgent(event: ParsedEvent, meta: SessionMeta): AgentState {
    const name = meta.nameOverride !== undefined && meta.nameOverride.length > 0
      ? meta.nameOverride
      : deriveAgentName(event.cwd, event.sessionId);
    const isSubagent = meta.isSubagent ?? isSubagentSessionId(event.sessionId);
    // Subagents wear their parent's color (when the parent is already known);
    // main agents wear their project's color.
    const parent = isSubagent && meta.parentId !== undefined ? this.agents.get(meta.parentId) : undefined;
    const agent: AgentState = {
      id: event.sessionId,
      name,
      heroColor: parent !== undefined ? parent.heroColor : this.pickProjectColor(event.cwd ?? ''),
      status: 'active',
      currentActivity: event.activity,
      currentFile: event.file,
      currentCommand: event.command,
      tokenUsage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      sessionStart: event.timestamp,
      externalCalls: countExternal(event),
      errors: [],
      filesModified: [],
      lastEvent: event.timestamp,
      lastMessage: event.lastMessage,
      currentTask: event.currentTask,
      turnStart: event.kind === 'task' && isUsableTime(event.timestamp) ? event.timestamp : undefined,
      cwd: event.cwd ?? '',
      configDir: meta.configDir ?? '',
      source: meta.source ?? 'claude',
      model: isRealModelId(event.model) ? event.model : undefined,
      isSubagent,
      parentId: meta.parentId,
      depth: isSubagent ? meta.depth ?? 1 : undefined,
      subagentType: meta.subagentType,
      skills: [],
      plugins: [],
    };
    this.telemetryFor(agent).configuredModel = meta.configuredModel;
    return agent;
  }

  private telemetryFor(agent: AgentState): AgentTelemetry {
    let t = this.telemetry.get(agent.id);
    if (t === undefined) {
      t = newTelemetry();
      this.telemetry.set(agent.id, t);
    }
    return t;
  }

  /** Title, agent and branch belong to the session; subagent transcripts repeat the parent's. */
  private applySessionLabels(agent: AgentState, event: ParsedEvent): boolean {
    if (agent.isSubagent) return false;
    let changed = false;
    if (event.title !== undefined && event.title !== agent.title) {
      agent.title = event.title;
      changed = true;
    }
    const setting = event.agentSetting === '' ? undefined : event.agentSetting;
    if (event.agentSetting !== undefined && setting !== agent.agentSetting) {
      agent.agentSetting = setting;
      changed = true;
    }
    if (event.gitBranch !== undefined && event.gitBranch !== agent.gitBranch) {
      agent.gitBranch = event.gitBranch;
      changed = true;
    }
    return changed;
  }

  /** Remember the labels of a session we haven't created yet. */
  private stashHints(event: ParsedEvent): void {
    if (event.title === undefined && event.agentSetting === undefined) return;
    const hints = this.pendingHints.get(event.sessionId) ?? {};
    if (event.title !== undefined) hints.title = event.title;
    if (event.agentSetting !== undefined) hints.agentSetting = event.agentSetting === '' ? undefined : event.agentSetting;
    setCapped(this.pendingHints, event.sessionId, hints, PENDING_HINTS_CAP);
  }

  private applyHints(agent: AgentState): void {
    const hints = this.pendingHints.get(agent.id);
    if (hints === undefined) return;
    this.pendingHints.delete(agent.id);
    if (agent.isSubagent) return;
    agent.title ??= hints.title;
    agent.agentSetting ??= hints.agentSetting;
  }

  /** Link a child to the parent tool_use that spawned it; settle any result that arrived first. */
  private registerSpawn(child: AgentState, spawnToolUseId: string | undefined): void {
    if (spawnToolUseId === undefined) return;
    this.spawnIndex.set(spawnToolUseId, child.id);
    const pending = this.pendingAgentResults.get(spawnToolUseId);
    if (pending !== undefined) {
      this.pendingAgentResults.delete(spawnToolUseId);
      child.returnedTokens = (child.returnedTokens ?? 0) + pending;
    }
    const stoppedAt = this.pendingStops.get(spawnToolUseId);
    if (stoppedAt !== undefined) {
      this.pendingStops.delete(spawnToolUseId);
      this.telemetryFor(child).stoppedAt = stoppedAt;
    }
  }

  /** Accounting carried by assistant/tool events, and the tool_use ids whose results we still have to attribute. */
  private ingestToolLine(agent: AgentState, event: ParsedEvent): void {
    const t = this.telemetryFor(agent);
    const countedNewMessage = countUsage(agent, t, event, this.claudeContextWindowOverride);
    applyAttribution(agent, event, countedNewMessage);
    for (const name of event.skillInvocations ?? []) recordSkillInvocation(agent, t, name, event.timestamp);
    for (const { name, kind, toolUseId } of event.pluginCalls ?? []) {
      recordPluginCall(agent, name, kind, event.timestamp);
      setCapped(t.toolUseIndex, toolUseId, { plugin: name, isAgent: false }, TOOL_USE_INDEX_CAP);
    }
    for (const tc of event.toolCalls) {
      if (AGENT_TOOLS.has(tc.name)) {
        setCapped(t.toolUseIndex, tc.id, { isAgent: true, background: tc.input['run_in_background'] === true }, TOOL_USE_INDEX_CAP);
      }
      const file = EDIT_TOOLS.has(tc.name) ? extractFileFromToolUse(tc.name, tc.input) : undefined;
      if (file !== undefined) setCapped(t.toolUseIndex, tc.id, { file, isAgent: false }, TOOL_USE_INDEX_CAP);
      if (USER_INPUT_TOOLS.has(tc.name)) t.pendingUserInput.add(tc.id);
    }
  }

  /** Apply a telemetry event; returns the agents whose visible state changed. */
  private applyTelemetry(agent: AgentState, event: ParsedEvent): Set<AgentState> {
    const t = this.telemetryFor(agent);
    const changed = new Set<AgentState>();
    if (this.applySessionLabels(agent, event)) changed.add(agent);
    if (this.clearPermission(agent, event)) changed.add(agent);
    if (event.isCompaction === true && recordCompaction(agent, t, event.timestamp, event.compactedTo)) changed.add(agent);
    if (event.skillLoad !== undefined && applySkillLoad(agent, t, event.skillLoad, event.timestamp)) changed.add(agent);
    if ((event.toolResults?.length ?? 0) > 0) {
      resetFailures(t);
      if (this.clearError(agent, true)) changed.add(agent);
    }
    for (const other of this.settleToolResults(agent, event)) changed.add(other);
    if (event.taskNotification !== undefined) {
      for (const child of this.applyTaskNotification(event.taskNotification, event.timestamp)) changed.add(child);
    }
    return changed;
  }

  /** Settle every tool result of a line, failed or not; returns the agents that changed. */
  private settleToolResults(agent: AgentState, event: ParsedEvent): AgentState[] {
    const t = this.telemetryFor(agent);
    const changed: AgentState[] = [];
    for (const result of event.toolResults ?? []) {
      changed.push(...this.applyToolResult(agent, result, event.timestamp));
      if (t.pendingUserInput.delete(result.toolUseId) && agent.status === 'waiting') {
        // The user answered: the model is working again.
        t.turnEnded = false;
        this.setStatus(agent, 'active');
        agent.currentActivity = 'thinking';
        agent.busy = true;
        changed.push(agent);
      }
    }
    return changed;
  }

  /**
   * The notification carries the subagent's actual report, so it replaces the
   * launch acknowledgement credited from the Agent tool_result, and it means
   * the subagent stopped even if its own transcript ends mid-turn. Background
   * Bash runs notify too; only Agent spawns were linked or parked by their ack.
   */
  private applyTaskNotification({ toolUseId, resultChars }: NonNullable<ParsedEvent['taskNotification']>, ts: number): AgentState[] {
    if (!this.spawnIndex.has(toolUseId) && !this.pendingAgentResults.has(toolUseId)) return [];
    const children = this.applyAgentResult(toolUseId, resultChars, 'set');
    if (children.length === 0) setCapped(this.pendingStops, toolUseId, ts, PENDING_AGENT_RESULTS_CAP);
    return children.map((child) => this.stopChild(child, ts));
  }

  private stopChild(child: AgentState, ts: number): AgentState {
    this.telemetryFor(child).stoppedAt = ts;
    this.applyDerivedStatus(child);
    // The stop is dated by the event, so a replayed parent line does not look recent.
    if (child.completedAt !== undefined && Number.isFinite(ts)) child.completedAt = Math.min(child.completedAt, ts);
    return child;
  }

  /** A tool result landed: attribute its size to the plugin or subagent its tool_use belongs to. */
  private applyToolResult(agent: AgentState, { toolUseId, chars, launchAck, isError }: ToolResultInfo, ts: number): AgentState[] {
    const { toolUseIndex } = this.telemetryFor(agent);
    const ref = toolUseIndex.get(toolUseId);
    if (ref === undefined) return [];
    toolUseIndex.delete(toolUseId);
    if (ref.plugin !== undefined) {
      creditPluginResult(agent, ref.plugin, chars);
      return [agent];
    }
    if (ref.file !== undefined) {
      if (isError === true || agent.filesModified.includes(ref.file) || !isProjectFile(ref.file, agent.cwd)) return [];
      agent.filesModified.push(ref.file);
      return [agent];
    }
    const children = this.applyAgentResult(toolUseId, chars, 'add');
    // A foreground result is the child's final report; a background launch only gets a receipt.
    if (launchAck === true || ref.background === true) return children;
    if (children.length === 0 && isError !== true && chars > 0) setCapped(this.pendingStops, toolUseId, ts, PENDING_AGENT_RESULTS_CAP);
    return children.map((child) => this.stopChild(child, ts));
  }

  /**
   * A subagent's report re-entered its parent's context. Credits the child
   * (looked up through the spawn index) or parks the size until the child's
   * transcript is discovered.
   */
  private applyAgentResult(toolUseId: string, chars: number, mode: 'add' | 'set'): AgentState[] {
    const tokens = estimateTokens(chars);
    const childId = this.spawnIndex.get(toolUseId);
    const child = childId !== undefined ? this.agents.get(childId) : undefined;
    const before = child !== undefined ? child.returnedTokens : this.pendingAgentResults.get(toolUseId);
    const total = mode === 'set' ? tokens : (before ?? 0) + tokens;
    if (child === undefined) {
      setCapped(this.pendingAgentResults, toolUseId, total, PENDING_AGENT_RESULTS_CAP);
      return [];
    }
    child.returnedTokens = total;
    return [child];
  }

  private updateAgent(agent: AgentState, event: ParsedEvent): void {
    this.setStatus(agent, 'active');
    agent.currentActivity = event.activity;
    agent.currentFile = event.file;
    agent.currentCommand = event.command;
    agent.lastEvent = event.timestamp;
    if (event.lastMessage !== undefined) agent.lastMessage = event.lastMessage;
    agent.externalCalls = (agent.externalCalls ?? 0) + countExternal(event);
    if (isRealModelId(event.model)) agent.model = event.model;
    this.ingestToolLine(agent, event);

    if (!agent.isSubagent && looksLikeSessionPrefix(agent.name) && event.cwd !== undefined) agent.name = cwdBasename(event.cwd);
  }
}
