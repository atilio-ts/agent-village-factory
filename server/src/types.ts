
// --- Hero colors (assigned cyclically, independent of class) ---
// Kept in sync with client/src/types/agent.ts — the state manager assigns
// round-robin across the full palette, the client maps each entry to a sprite
// base + optional tint. Add new entries on BOTH sides.
export const HERO_COLORS = [
  'blue', 'yellow', 'red', 'black', 'purple',
  'teal', 'orange', 'green',
] as const;
export type HeroColor = (typeof HERO_COLORS)[number];

// --- Agent source (which external agent produced this session) ---
export const AGENT_SOURCES = ['claude'] as const;
export type AgentSource = (typeof AGENT_SOURCES)[number];

/** medium: denied or repeated failures, shown on the map; severe: also raises an alert. */
export type ErrorLevel = 'medium' | 'severe';

// --- Agent activity (maps to village buildings) ---
export type AgentActivity =
  | 'reading'    // Read, Grep, Glob
  | 'editing'    // Edit, Write, NotebookEdit
  | 'thinking'   // text and thinking blocks
  | 'bash'       // Bash
  | 'idle'       // no activity
  | 'git'        // git commit/push/merge/rebase/cherry-pick inside Bash
  | 'debugging'  // fix after errors
  | 'testing'    // test runner inside Bash
  | 'delegating' // Agent subagent
  | 'external';  // WebFetch, WebSearch, remote MCP servers

// --- Tool call record ---
export interface ToolCall {
  id: string;
  name: string;
  timestamp: number;
  input: Record<string, unknown>;
}

// --- Context / skill / plugin telemetry ---
// Kept in sync with client/src/types/agent.ts.

/** Occupancy of the model's context window after the latest response. */
export interface ContextUsage {
  /** Tokens in the context after the latest response (prompt + output). */
  used: number;
  /** Highest `used` observed during the session (survives compactions). */
  peak: number;
  /** Model context window in tokens; null when unknown. */
  window: number | null;
  /** How `window` was determined. */
  windowSource: 'configured' | 'inferred' | 'default';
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

/** Estimated token count for a text of `chars` characters (≈ 4 chars per token, rounded up). */
export function estimateTokens(chars: number): number {
  return chars > 0 ? Math.ceil(chars / 4) : 0;
}

// --- Core agent state ---
export interface AgentState {
  id: string;          // sessionId
  name: string;        // project folder of a session, label of a subagent
  heroColor: HeroColor;
  status: 'active' | 'waiting' | 'idle' | 'completed';
  currentActivity: AgentActivity;
  currentFile?: string;
  currentCommand?: string;
  tokenUsage: { input: number; output: number; cacheRead: number; cacheWrite: number };
  sessionStart: number;   // timestamp ms
  errors: string[];       // latest failures since the last prompt or successful tool result
  filesModified: string[];
  lastEvent: number;      // timestamp ms
  completedAt?: number;   // timestamp ms of the transition into completed; absent while not completed
  lastMessage?: string;   // last text output from agent
  /** External calls so far (web, remote MCP); the client sends one dove per new call. */
  externalCalls?: number;
  lastErrorAt?: number;   // timestamp ms of the last error worth showing (see errorLevel)
  errorLevel?: ErrorLevel; // medium clears on the next successful tool result, both on the next prompt
  busy?: boolean;         // true when agent is mid-turn (user prompt or tool_use without isTurnEnd)
  currentTask?: string;   // current user prompt (from JSONL last-prompt) — what the agent is working on
  /** Time of the user's latest typed prompt: the start of the current turn. */
  turnStart?: number;
  /** The user stopped the last turn, so its end raises no alert. */
  interrupted?: boolean;
  /** The last turn ended on a question or a plan the user has to answer. */
  needsAnswer?: boolean;
  cwd: string;            // project working directory
  title?: string;         // session title from the transcript's ai-title line
  agentSetting?: string;  // agent the session runs as (`claude --agent <name>`)
  gitBranch?: string;     // branch of the session's latest line, omitted outside a repo
  permission?: { since: number; message: string }; // pending permission prompt, from the Notification hook
  configDir: string;      // Config dir of the provider that produced the session (e.g. ~/.claude,
                          // ~/.claude-work) — identifies which installation
  source: AgentSource;    // which CLI produced this session
  /**
   * Model id as emitted by Claude Code in `message.model` of assistant lines
   * (e.g. `claude-opus-4-6`, `claude-sonnet-4-20250514`). Undefined for
   * sessions whose JSONL predates the field.
   */
  model?: string;
  /**
   * True for subagents spawned via the Agent/Task tool (filename-derived
   * `agent-` id). Drives the subagent lifecycle
   * and lets the client suppress per-subagent notifications.
   */
  isSubagent: boolean;
  /** Context-window occupancy; undefined until the first usage sample. */
  context?: ContextUsage;
  /** Skills loaded this session, most recently used last. */
  skills: SkillUsage[];
  /** Plugins / MCP servers called this session. */
  plugins: PluginUsage[];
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

// --- JSONL line structures ---
export interface JsonlToolUse {
  type: 'tool_use';
  id: string;
  name: string;
  input: Record<string, unknown>;
  caller?: { type: string };
}

export interface JsonlToolResult {
  type: 'tool_result';
  tool_use_id: string;
  content: string | Array<{ type: string; text?: string }>;
  is_error?: boolean;
}

export interface JsonlLine {
  type: string;
  subtype?: string;
  uuid: string;
  parentUuid: string | null;
  timestamp: string;
  sessionId: string;
  cwd?: string;
  gitBranch?: string;
  /** Only on `type: 'queue-operation'` lines: enqueue, dequeue or remove. */
  operation?: string;
  /** Only on `type: 'queue-operation'` lines: the queued text. */
  content?: string;
  /** Only on `type: 'last-prompt'` lines. */
  lastPrompt?: string;
  /** Only on `type: 'ai-title'` lines. */
  aiTitle?: string;
  /** Only on `type: 'agent-setting'` lines. */
  agentSetting?: string;
  message?: {
    role: 'user' | 'assistant' | 'system';
    content: string | Array<JsonlToolUse | JsonlToolResult | { type: string; text?: string }>;
    /** API message id — present on assistant lines; one id spans several JSONL lines. */
    id?: string;
    /** Model id — present on `type: 'assistant'` lines produced by Claude Code. */
    model?: string;
    /** Token usage — present on Claude assistant lines. Shape is read defensively. */
    usage?: unknown;
    /** `tool_use` on every line of a message that goes on to call a tool, `end_turn` when the turn is over. */
    stop_reason?: string | null;
  };
  /** Skill Claude Code attributes this assistant line to (e.g. `superpowers:brainstorming`). */
  attributionSkill?: string;
  /** Plugin Claude Code attributes this assistant line to (e.g. `superpowers`). */
  attributionPlugin?: string;
  /** True on the user line that carries the post-compaction summary. */
  isCompactSummary?: boolean;
  /** Only on `subtype: 'compact_boundary'` lines. */
  compactMetadata?: { postTokens?: unknown };
  /** Only on `type: 'attachment'` lines; `queued_command` carries a prompt sent mid-turn. */
  attachment?: { type?: string; prompt?: string | Array<{ type: string; text?: string }>; origin?: { kind?: string } };
  /** True on the synthetic assistant line Claude Code writes for an API failure (login, usage limit, overload). */
  isApiErrorMessage?: boolean;
  /** True on synthetic user lines injected by Claude Code (skill bodies, reminders). */
  isMeta?: boolean;
}

// --- WebSocket event types ---
export type WsEvent =
  | { type: 'agent:update'; agent: AgentState }
  | { type: 'agent:new'; agent: AgentState }
  | { type: 'agent:remove'; id: string }
  | { type: 'activity:log'; agentId: string; action: string; detail: string; timestamp: number }
  | { type: 'snapshot'; agents: AgentState[]; configDirs: string[] };
