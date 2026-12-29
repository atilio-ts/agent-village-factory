
// Kept in sync with server/src/types.ts — the state manager assigns round-robin
// across the full palette. The order matches the color blocks of the character sheets.
export const HERO_COLORS = [
  'blue', 'yellow', 'red', 'black', 'purple',
  'teal', 'orange', 'green',
] as const;
export type HeroColor = (typeof HERO_COLORS)[number];

export const AGENT_SOURCES = ['claude'] as const;
export type AgentSource = (typeof AGENT_SOURCES)[number];

/**
 * Hero color tinted for text labels on dark backgrounds (Party Bar, Detail
 * Panel, Activity Feed rows). Bright enough to read
 * against #1a1a2e.
 */
export const HERO_LABEL_COLOR: Record<HeroColor, string> = {
  blue:   '#88BBFF',
  yellow: '#FFD700',
  red:    '#FF8866',
  black:  '#B8B8D0',
  purple: '#C48BE8',
  teal:   '#7ED9CF',
  orange: '#FF9F4A',
  green:  '#88E08A',
};

export type AgentActivity =
  | 'reading'
  | 'editing'
  | 'thinking'
  | 'bash'
  | 'idle'
  | 'git'
  | 'debugging'
  | 'testing'
  | 'delegating'
  | 'external';

export interface ToolCall {
  id: string;
  name: string;
  timestamp: number;
  input: Record<string, unknown>;
}

/**
 * Occupancy of the model's context window after the latest response.
 * Kept in sync with server/src/types.ts.
 */
export interface ContextUsage {
  /** Tokens in the context after the latest response (prompt + output). */
  used: number;
  /** Highest `used` observed during the session (survives compactions). */
  peak: number;
  /** Model context window in tokens; null when unknown. */
  window: number | null;
  /** How `window` was determined. */
  windowSource: 'reported' | 'configured' | 'inferred' | 'default';
  /** Context compactions detected (explicit marker or a large drop). */
  compactions: number;
  lastCompactionAt?: number;
  /** Timestamp (ms) of the sample `used` comes from. */
  updatedAt: number;
}

/** A skill whose instructions were loaded into the agent's context. */
export interface SkillUsage {
  /** Canonical name, e.g. `superpowers:brainstorming` or `pdf`. */
  name: string;
  /** Owning plugin when known (e.g. `superpowers`). */
  plugin?: string;
  /** How many times the skill body entered the context. */
  loads: number;
  /** Estimated tokens the skill bodies injected (chars / 4). */
  loadTokens: number;
  /** Assistant messages Claude Code attributed to this skill. */
  attributedMessages: number;
  /** Output tokens of those attributed messages. */
  attributedOutputTokens: number;
  firstUsedAt: number;
  lastUsedAt: number;
}

/** A plugin or MCP server the agent called tools through. */
export interface PluginUsage {
  /** Plugin id (`chrome-devtools-mcp`) or MCP server name. */
  name: string;
  kind: 'plugin' | 'mcp';
  calls: number;
  /** Estimated tokens its tool results pushed into the context (chars / 4). */
  resultTokens: number;
  lastUsedAt: number;
}

export interface AgentState {
  id: string;
  name: string;
  heroColor: HeroColor;
  status: 'active' | 'waiting' | 'idle' | 'completed';
  currentActivity: AgentActivity;
  currentFile?: string;
  currentCommand?: string;
  tokenUsage: { input: number; output: number; cacheRead: number; cacheWrite: number };
  cost: number;
  sessionStart: number;
  toolCalls: ToolCall[];
  errors: string[];
  filesModified: string[];
  lastEvent: number;
  lastMessage?: string;
  /** External calls so far (web, remote MCP); the client sends one dove per new call. */
  externalCalls?: number;
  lastErrorAt?: number;
  /** medium: shown on the map, clears on the next successful tool result; severe: also alerts, clears on the next prompt. */
  errorLevel?: 'medium' | 'severe';
  busy?: boolean;
  /** Time the agent entered completed; absent while it is not completed. */
  completedAt?: number;
  currentTask?: string;
  /** Time of the user's latest typed prompt: the start of the current turn. */
  turnStart?: number;
  /** The user stopped the last turn, so its end raises no alert. */
  interrupted?: boolean;
  cwd: string;
  /** Session title from the transcript's ai-title line. */
  title?: string;
  /** Agent the session runs as (`claude --agent <name>`). */
  agentSetting?: string;
  /** Branch of the session's latest line; omitted outside a repo. */
  gitBranch?: string;
  /** Pending permission prompt, reported by the Notification hook. */
  permission?: { since: number; message: string };
  configDir: string;
  source: AgentSource;
  /** Raw model id from Claude Code (e.g. `claude-opus-4-6`). Undefined when the JSONL predates the field. */
  model?: string;
  /** True for Claude Code subagents (Task tool). */
  isSubagent?: boolean;
  /** Context-window occupancy; undefined until the first usage sample. */
  context?: ContextUsage;
  /** Skills loaded this session. */
  skills?: SkillUsage[];
  /** Plugins / MCP servers called this session. */
  plugins?: PluginUsage[];
  /** Skill the latest assistant message was attributed to. */
  activeSkill?: string;
  /** Session id of the parent agent, for subagents. */
  parentId?: string;
  /** Subagent nesting level: 1 = spawned by the session, 2+ = spawned by a subagent. */
  depth?: number;
  /** Subagent role, e.g. `Explore` or `general-purpose`. */
  subagentType?: string;
  /** Estimated tokens the subagent's final result pushed into the parent context. */
  returnedTokens?: number;
}

/** Estimated token count for a text of `chars` characters (≈ 4 chars per token, rounded up). */
export function estimateTokens(chars: number): number {
  return chars > 0 ? Math.ceil(chars / 4) : 0;
}

/** Percentage of the context window in use, or null when the window is unknown. */
export function contextPct(c: ContextUsage | undefined): number | null {
  if (c === undefined || c.window === null || c.window <= 0) return null;
  return Math.max(0, (c.used * 100) / c.window);
}

export type ContextLevel = 'ok' | 'warn' | 'hot' | 'critical';

/** Saturation level for a context percentage: <60 ok, <80 warn, <90 hot, otherwise critical. */
export function contextLevel(pct: number): ContextLevel {
  if (pct >= 90) return 'critical';
  if (pct >= 80) return 'hot';
  if (pct >= 60) return 'warn';
  return 'ok';
}

/** Color per saturation level — shared by the Phaser bar, Detail Panel and tooltip. */
export const CONTEXT_LEVEL_COLOR: Record<ContextLevel, string> = {
  ok:       '#7ED9A0',
  warn:     '#FFD27A',
  hot:      '#FF9F4A',
  critical: '#FF6B6B',
};

/** `superpowers:brainstorming` → `brainstorming`; standalone names are returned unchanged. */
export function skillShortName(name: string): string {
  const i = name.lastIndexOf(':');
  return i === -1 ? name : name.slice(i + 1);
}

/** Compact token count: 999 → `999`, 1234 → `1.2k`, 1_200_000 → `1.2M`. */
export function formatTokens(n: number): string {
  if (n >= 999_950) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

/** Whether an agent is a subagent rather than a top-level session; falls back to the `agent-` id prefix. */
export function isSubagentAgent(a: Pick<AgentState, 'id' | 'isSubagent'>): boolean {
  if (typeof a.isSubagent === 'boolean') return a.isSubagent;
  return a.id.startsWith('agent-');
}

const projectKey = (cwd: string) => cwd.replace(/\/+$/, '');

/** Tells apart sessions of one project: the title, else a branch no sibling shares, else the id. */
export function sessionLabel(agent: AgentState, agents: readonly AgentState[]): string | undefined {
  if (isSubagentAgent(agent)) return undefined;
  if (agent.title !== undefined && agent.title.length > 0) return agent.title;
  const siblings = agents.filter((a) => a.id !== agent.id && !isSubagentAgent(a) && projectKey(a.cwd) === projectKey(agent.cwd));
  if (siblings.length === 0) return undefined;
  if (agent.gitBranch !== undefined && siblings.every((a) => a.gitBranch !== agent.gitBranch)) return agent.gitBranch;
  return `#${agent.id.slice(0, 4)}`;
}

/** Project name plus the session label when there is one. */
/** Role shown next to the name: the subagent type, or the agent a session was started with. */
export const agentRole = (agent: Pick<AgentState, 'subagentType' | 'agentSetting'>): string | undefined =>
  agent.subagentType ?? (agent.agentSetting === '' ? undefined : agent.agentSetting);

export function agentLabel(agent: AgentState, agents: readonly AgentState[]): string {
  const label = sessionLabel(agent, agents);
  return label === undefined ? agent.name : `${agent.name} · ${label}`;
}

/**
 * The single label to show for an agent across the UI (Party Bar, Detail Panel).
 * When the agent is actively working we surface the tool activity
 * (reading / editing / …); otherwise the lifecycle status IS the meaningful
 * state, so we show that instead. This keeps every view in sync — without it,
 * a `waiting`/`completed` agent (whose `currentActivity` the server sets to
 * `idle`) would read as "idle" everywhere except the hero label.
 */
export function displayActivity(agent: Pick<AgentState, 'status' | 'currentActivity' | 'permission'>): string {
  switch (agent.status) {
    case 'waiting': return 'waiting';
    case 'completed': return 'completed';
    case 'idle': return 'idle';
    case 'active': return agent.permission !== undefined ? 'needs permission' : agent.currentActivity;
  }
}

/** Compact badge for the model id (`claude-opus-4-6` → `OPUS`); null when the JSONL has no model. */
export interface ModelBadge {
  /** Short, uppercase label (e.g. `OPUS`). */
  short: string;
  /** Hex color, 6 chars. */
  color: string;
}

/** Curated colors for the model families we know; new families fall through to the hashed palette. */
const KNOWN_MODEL_COLORS: ReadonlyArray<{ key: string; color: string }> = [
  { key: 'fable',  color: '#8FE8B0' },
  { key: 'opus',   color: '#C48BE8' },
  { key: 'sonnet', color: '#88BBFF' },
  { key: 'haiku',  color: '#FFD27A' },
];

/** Palette for unknown families — distinct from the curated colors above. */
const FALLBACK_MODEL_COLORS: ReadonlyArray<string> = ['#E8A38F', '#8FDCE8', '#D6E88F', '#E88FCB'];

export function modelBadge(model: string | undefined): ModelBadge | null {
  if (model === undefined || model.length === 0) return null;
  const id = model.toLowerCase();
  for (const { key, color } of KNOWN_MODEL_COLORS) {
    if (id.includes(key)) return { short: key.toUpperCase(), color };
  }
  // Unknown model: extract the family name — the first alphabetic run after a
  // `claude-`/`claude.` marker (handles Bedrock-style `us.anthropic.claude-...`),
  // or the first alphabetic run of the whole id for non-Claude providers.
  const family = id.match(/claude[.-]([a-z]+)/)?.[1] ?? id.match(/[a-z]+/)?.[0];
  if (family === undefined || family === 'claude') return null;
  let hash = 0;
  for (let i = 0; i < family.length; i++) hash = (hash * 31 + family.charCodeAt(i)) >>> 0;
  return {
    short: family.slice(0, 8).toUpperCase(),
    color: FALLBACK_MODEL_COLORS[hash % FALLBACK_MODEL_COLORS.length]!,
  };
}

export interface ActivityLogEntry {
  agentId: string;
  action: string;
  detail: string;
  timestamp: number;
}

export type WsEvent =
  | { type: 'agent:update'; agent: AgentState }
  | { type: 'agent:new'; agent: AgentState }
  | { type: 'agent:remove'; id: string }
  | { type: 'activity:log'; agentId: string; action: string; detail: string; timestamp: number }
  | { type: 'snapshot'; agents: AgentState[]; configDirs: string[] };
