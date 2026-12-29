import type { AgentActivity, JsonlLine, JsonlToolResult, JsonlToolUse, ToolCall } from '../types';
import { parsePluginTool } from './plugin-tool';

/**
 * First line of the synthetic user message Claude Code injects right after a
 * `Skill` tool call: the skill body that actually enters the context.
 */
export const SKILL_BODY_PREFIX = 'Base directory for this skill: ';

const TOOL_ACTIVITY_MAP: Record<string, AgentActivity> = {
  Read: 'reading',
  Grep: 'reading',
  Glob: 'reading',
  Edit: 'editing',
  Write: 'editing',
  Bash: 'bash',
  NotebookEdit: 'editing',
  Agent: 'delegating',
  WebFetch: 'external',
  WebSearch: 'external',
};

/** MCP servers that run on this machine: they stand in for a built-in tool, so they go where that tool goes. */
const LOCAL_MCP_ACTIVITY: Record<string, AgentActivity> = {
  'filestash': 'reading',
  'cachebro': 'reading',
  'cachebro-sqlite': 'reading',
  'code-review-graph': 'reading',
  'graphify': 'reading',
  'ide': 'reading',
  'idea': 'reading',
  'context-mode': 'reading',
};
const MCP_EDIT_TOOL = /(?:^|_)(?:write|edit|replace|apply|refactor|create|delete)/;
const MCP_SHELL_TOOL = /(?:^|_)(?:execute|exec|run)/;

// Match write-oriented git subcommands anywhere in the Bash command (covers
// `git add … && git commit …`, `cd repo && git push`, heredoc'd commits, etc.).
// Read-only subcommands like `git status`/`log`/`diff` intentionally stay as 'bash'.
const GIT_COMMAND_PATTERN = /\bgit\s+(commit|push|merge|rebase|cherry-pick)\b/;

// A test runner at the start of a command, so `echo pytest` or `gradlew build -x test` do not count.
const COMMAND_START = String.raw`(?:^|[;&|(\n]|\b(?:then|do)\b)\s*` +
  String.raw`(?:(?:time|env|caffeinate(?:\s+-\w+)*|rtk(?:\s+proxy)?|(?:ba)?sh(?:\s+-\w+)*)\s+['"]?)*` +
  String.raw`(?:[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|\$\([^)]*\)|\S*)\s+)*` +
  String.raw`(?:(?:time|caffeinate(?:\s+-\w+)*|rtk(?:\s+proxy)?|(?:ba)?sh(?:\s+-\w+)*)\s+['"]?)*`;
const TEST_RUNNER = String.raw`(?:` +
  String.raw`(?:bun|npm|pnpm|yarn|deno|cargo|go|dotnet|swift|mix)(?:\s+-{1,2}[\w-]+(?:[ =](?!test\b)[^\s;&|]+)?)*` +
  String.raw`(?:\s+workspace\s+\S+)?\s+(?:run\s+)?test(?![\w-])` +
  String.raw`|(?:\.\/)?(?:gradlew|gradle|mvnw|mvn)\b[^;&|\n]*?(?<!-x)\s(?:[\w-]*:)*(?:test|check|verify)(?![\w-])` +
  String.raw`|(?:(?:npx|bunx|uv\s+run|poetry\s+run|pnpm(?:\s+exec)?|yarn)\s+)?(?:vitest|jest|pytest|phpunit|rspec|tox|nox|ctest)(?=\s|$)` +
  String.raw`|python3?\s+-m\s+(?:pytest|unittest)\b|(?:npx\s+)?playwright\s+test\b|just\s+test\b)`;
const TEST_COMMAND_PATTERN = new RegExp(COMMAND_START + TEST_RUNNER);

function bashActivity(command: string): AgentActivity {
  if (GIT_COMMAND_PATTERN.test(command)) return 'git';
  return TEST_COMMAND_PATTERN.test(command) ? 'testing' : 'bash';
}

export function toolNameToActivity(toolName: string): AgentActivity {
  const plugin = parsePluginTool(toolName);
  if (plugin === null) return TOOL_ACTIVITY_MAP[toolName] ?? 'thinking';
  if (!Object.prototype.hasOwnProperty.call(LOCAL_MCP_ACTIVITY, plugin.name)) return 'external';
  const tool = toolName.slice(toolName.lastIndexOf('__') + 2).toLowerCase();
  if (MCP_EDIT_TOOL.test(tool)) return 'editing';
  return MCP_SHELL_TOOL.test(tool) ? 'bash' : LOCAL_MCP_ACTIVITY[plugin.name]!;
}

function asNonNegInt(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

/**
 * Parse Claude's `message.usage` block into the four *billable* token buckets.
 * Cache READ tokens (`cache_read_input_tokens`, billed at 0.1× input) and cache
 * WRITE tokens (`cache_creation_input_tokens`, billed at 1.25×–2× input) are kept
 * SEPARATE: writes are 12.5–20× more expensive than reads, so folding them into
 * a single "cached" bucket and pricing it at the read rate massively misprices a
 * session. Returns undefined when there's no usable usage
 * data so we don't manufacture zero rows.
 */
export function parseUsage(
  usage: unknown,
): { input: number; output: number; cacheRead: number; cacheWrite: number } | undefined {
  if (usage === null || typeof usage !== 'object') return undefined;
  const u = usage as Record<string, unknown>;
  const input = asNonNegInt(u['input_tokens']);
  const output = asNonNegInt(u['output_tokens']);
  const cacheRead = asNonNegInt(u['cache_read_input_tokens']);
  const cacheWrite = asNonNegInt(u['cache_creation_input_tokens']);
  if (input === 0 && output === 0 && cacheRead === 0 && cacheWrite === 0) return undefined;
  return { input, output, cacheRead, cacheWrite };
}

export function extractFileFromToolUse(
  toolName: string,
  input: Record<string, unknown>,
): string | undefined {
  if (toolName === 'Bash') {
    const cmd = input['command'];
    return typeof cmd === 'string' ? cmd : undefined;
  }
  const filePath = input['file_path'];
  return typeof filePath === 'string' ? filePath : undefined;
}

/** Tools that stop the turn until the user answers. */
export const USER_INPUT_TOOLS = new Set(['AskUserQuestion', 'ExitPlanMode']);

/** A background subagent's last call: it hands its report to the parent and stops. */
const HANDBACK_TOOL = 'SubagentHandback';

/** Stop reasons that mean the message continues after this line. */
const CONTINUING_STOP_REASONS = new Set(['tool_use', 'pause_turn']);

/** First question of an AskUserQuestion call, shown as the agent's last message. */
function askedQuestion(toolCalls: ToolCall[]): string | undefined {
  const ask = toolCalls.find((tc) => tc.name === 'AskUserQuestion');
  const questions = ask?.input['questions'];
  const first = Array.isArray(questions) ? (questions[0] as { question?: unknown } | undefined) : undefined;
  return typeof first?.question === 'string' && first.question.length > 0 ? first.question : undefined;
}

export type ToolErrorKind = 'user' | 'hook' | 'minor' | 'denied';

export interface ParsedEvent {
  sessionId: string;
  slug: string | undefined;
  timestamp: number;
  activity: AgentActivity;
  toolCalls: ToolCall[];
  file: string | undefined;
  command: string | undefined;
  cwd: string | undefined;
  lastMessage?: string;
  /**
   * Discriminator: 'tool' from assistant tool_use, 'task' from user prompts /
   * last-prompt updates, 'telemetry' for lines that only carry accounting data
   * (tool results, skill bodies, token counts, compaction markers). Telemetry
   * events never touch status, activity or lifecycle timers.
   */
  kind?: 'tool' | 'task' | 'telemetry';
  /** Skill/plugin Claude Code attributes this assistant line to. */
  attribution?: { skill?: string; plugin?: string };
  /** Skills invoked on this line (Claude `Skill` tool). */
  skillInvocations?: string[];
  /** A skill body that entered the context: its on-disk path (when known) and size. */
  skillLoad?: { name?: string; path?: string; chars: number };
  /** Plugin / MCP tool calls on this line; `resultChars` when the result is already known. */
  pluginCalls?: Array<{ name: string; kind: 'plugin' | 'mcp'; toolUseId?: string; resultChars?: number }>;
  /** Tool results carried by a user line, with their text size in characters. */
  toolResults?: Array<{ toolUseId: string; chars: number; launchAck?: boolean; isError?: boolean }>;
  /** Context-window sample: tokens in use and/or the model's window size. */
  contextSample?: { used?: number; window?: number };
  /** True when this line marks a context compaction. */
  isCompaction?: boolean;
  /** Result of a background subagent delivered to the parent as a task-notification. */
  taskNotification?: { toolUseId: string; resultChars: number };
  /** Session title Claude Code writes on `ai-title` lines. */
  title?: string;
  /** Agent the session runs as (`claude --agent <name>`), from the `agent-setting` line. */
  agentSetting?: string;
  /** Git branch the session was on when it wrote this line. */
  gitBranch?: string;
  /** Current user prompt — populated on 'task' events only. */
  currentTask?: string;
  /** True when assistant message has only text blocks (turn ended, awaiting user). */
  isTurnEnd?: boolean;
  /** The user stopped the turn; set together with `isTurnEnd`. */
  interrupted?: boolean;
  /**
   * Worst tool_result with is_error:true on this user line: 'user' when the user
   * rejected the call, 'hook' when a PreToolUse hook blocked it, 'denied' when a
   * permission check refused it, 'minor' otherwise.
   */
  toolError?: ToolErrorKind;
  /** First line of the worst error's text, for the activity feed. */
  errorText?: string;
  /** Tool results on the same line that succeeded. */
  toolSuccesses?: number;
  /** True on the synthetic assistant line of an API failure (login, usage limit, overload). */
  apiError?: boolean;
  /**
   * True when this event was synthesized from a session-state dump (e.g. `last-prompt`)
   * rather than a timestamped user/assistant message. The state manager must not use it
   * to create agents or advance `lastEvent` — those dumps are re-appended by Claude Code
   * to historical JSONLs on resume and would otherwise resurrect long-dead sessions.
   */
  isResumeHint?: boolean;
  /**
   * Model id from `message.model` on Claude assistant lines (e.g. `claude-opus-4-6`).
   * Populated only on assistant events; the state manager carries forward the last
   * seen value so a mid-session model change is reflected.
   */
  model?: string;
  /**
   * Token usage from a Claude assistant line's `message.usage`. Per-message and
   * additive across the session (each turn's `input` re-bills the context — that
   * is the real cost basis, so the state manager sums these). Undefined for
   * lines without usage.
   */
  usage?: { input: number; output: number; cacheRead: number; cacheWrite: number };
  /**
   * The assistant `message.id`. Claude splits one logical assistant message
   * across several JSONL lines (one per content block) that all repeat the same
   * `usage`, so the state manager dedupes token accounting by this id to avoid
   * counting a message's tokens 2-3×.
   */
  usageMessageId?: string;
}

interface LastPromptLine {
  type: 'last-prompt';
  lastPrompt?: string;
  sessionId: string;
}

function isSlashCommandArtefact(content: string): boolean {
  return content.startsWith('<command-') || content.startsWith('<local-command-');
}

/** The line Claude Code writes when the user stops a turn with Esc. */
const INTERRUPTED = /^\[Request interrupted by user(?: for tool use)?\]$/;

const TASK_NOTIFICATION_PREFIX = '<task-notification>';

/**
 * Parse the `<task-notification>` block Claude Code enqueues as a user message
 * when a background subagent finishes. Returns the parent's `Agent` tool_use id
 * and the size of the `<result>` text (what re-enters the parent context).
 */
export function parseTaskNotification(text: string): { toolUseId: string; resultChars: number } | null {
  if (!text.startsWith(TASK_NOTIFICATION_PREFIX)) return null;
  const idMatch = text.match(/<tool-use-id>([^<]+)<\/tool-use-id>/);
  if (idMatch === null || idMatch[1] === undefined) return null;
  const resultMatch = text.match(/<result>([\s\S]*?)<\/result>/);
  const resultChars = resultMatch?.[1]?.length ?? 0;
  return { toolUseId: idMatch[1], resultChars };
}

/** A background Agent launch answers with this text instead of the subagent's report. */
const ASYNC_LAUNCH_ACK = 'Async agent launched';

/** Size in characters of a tool_result's text content (image/other blocks don't count). */
function toolResultChars(content: JsonlToolResult['content']): number {
  if (typeof content === 'string') return content.length;
  if (!Array.isArray(content)) return 0;
  let total = 0;
  for (const block of content) {
    if (typeof block === 'object' && block !== null && typeof block.text === 'string') total += block.text.length;
  }
  return total;
}

function toolResultText(content: JsonlToolResult['content']): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((b) => (typeof b === 'object' && b !== null && typeof b.text === 'string' ? b.text : '')).join('\n');
}

const TOOL_ERROR_RANK: Record<ToolErrorKind, number> = { user: 0, hook: 1, minor: 2, denied: 3 };
const ERROR_TEXT_MAX = 200;

/** Only Claude Code's own denial texts count; a stderr "Permission denied" stays minor. */
export function classifyToolError(text: string): ToolErrorKind {
  const t = text.trimStart();
  if (t.startsWith("The user doesn't want to")) return 'user';
  if (t.startsWith('PreToolUse:')) return 'hook';
  if (/^Permission (to use .+ has been denied|for this action was denied)/s.test(t)) return 'denied';
  return 'minor';
}

function firstLine(text: string): string {
  const line = text.trimStart().split('\n', 1)[0] ?? '';
  return line.length > ERROR_TEXT_MAX ? `${line.slice(0, ERROR_TEXT_MAX)}…` : line;
}

/** Build an event that carries only accounting data (see `ParsedEvent.kind`). */
function telemetryEvent(line: JsonlLine, extra: Partial<ParsedEvent>): ParsedEvent {
  return {
    sessionId: line.sessionId,
    slug: line.slug,
    timestamp: new Date(line.timestamp).getTime(),
    activity: 'idle',
    toolCalls: [],
    file: undefined,
    command: undefined,
    cwd: line.cwd,
    kind: 'telemetry',
    ...extra,
  };
}

export function parseJsonlLine(raw: string): ParsedEvent | null {
  let parsed: JsonlLine | LastPromptLine;
  try {
    parsed = JSON.parse(raw) as JsonlLine | LastPromptLine;
  } catch {
    return null;
  }

  if (parsed.type === 'last-prompt') {
    const p = parsed as LastPromptLine;
    if (typeof p.lastPrompt !== 'string' || p.lastPrompt.length === 0) return null;
    // Sentinel timestamp 0 + isResumeHint flag: Claude Code re-appends this line to
    // historical JSONL files on resume, so trusting Date.now() here would make
    // long-dead sessions look freshly active. The real user prompt arrives via a
    // properly-timestamped `type:'user'` line.
    return {
      sessionId: p.sessionId,
      slug: undefined,
      timestamp: 0,
      activity: 'idle',
      toolCalls: [],
      file: undefined,
      command: undefined,
      cwd: undefined,
      kind: 'task',
      currentTask: p.lastPrompt,
      isResumeHint: true,
    };
  }

  if (parsed.type === 'ai-title') {
    const t = parsed as JsonlLine;
    if (typeof t.aiTitle !== 'string' || t.aiTitle.length === 0) return null;
    // ai-title lines carry no timestamp and say nothing about what the session is doing.
    return {
      sessionId: t.sessionId, slug: undefined, timestamp: 0, activity: 'idle', toolCalls: [],
      file: undefined, command: undefined, cwd: undefined, kind: 'telemetry', title: t.aiTitle,
    };
  }

  if (parsed.type === 'agent-setting') {
    const a = parsed as JsonlLine;
    if (typeof a.agentSetting !== 'string') return null;
    return {
      sessionId: a.sessionId, slug: undefined, timestamp: 0, activity: 'idle', toolCalls: [],
      file: undefined, command: undefined, cwd: undefined, kind: 'telemetry', agentSetting: a.agentSetting,
    };
  }

  const line = parsed as JsonlLine;
  // Claude Code enqueues a background subagent's task-notification here instead of writing it as a user line.
  if (line.type === 'queue-operation') {
    const notification = line.operation === 'enqueue' && typeof line.content === 'string' ? parseTaskNotification(line.content) : null;
    return notification === null ? null : telemetryEvent(line, { taskNotification: notification });
  }
  const event = parseMessageLine(line);
  // 'HEAD' is what Claude Code writes outside a repo or on a detached head.
  if (event !== null && typeof line.gitBranch === 'string' && line.gitBranch.length > 0 && line.gitBranch !== 'HEAD') {
    event.gitBranch = line.gitBranch;
  }
  return event;
}

function parseMessageLine(userLine: JsonlLine): ParsedEvent | null {
  // Compaction markers: the system boundary line and the user line carrying the
  // post-compaction summary. Neither is activity — the summary text is not a prompt.
  if (userLine.type === 'system') {
    return userLine.subtype === 'compact_boundary' ? telemetryEvent(userLine, { isCompaction: true }) : null;
  }
  if (userLine.type === 'user' && userLine.isCompactSummary === true) {
    return telemetryEvent(userLine, { isCompaction: true });
  }

  // User-typed prompts (string content). Surfacing these lets the hero react the
  // moment the user hits Enter, instead of waiting for the first assistant
  // response (which on Opus with reasoning can be 30–90s later).
  if (userLine.type === 'user' && userLine.message?.role === 'user' && typeof userLine.message.content === 'string') {
    const content = userLine.message.content;
    if (userLine.isMeta === true || content.length === 0 || isSlashCommandArtefact(content)) {
      return null;
    }
    // A background subagent finishing is delivered as a user message: accounting
    // data for the parent, not something the user typed.
    const notification = parseTaskNotification(content);
    if (notification !== null) {
      return telemetryEvent(userLine, { taskNotification: notification });
    }
    if (INTERRUPTED.test(content.trim())) {
      return {
        sessionId: userLine.sessionId,
        slug: userLine.slug,
        timestamp: new Date(userLine.timestamp).getTime(),
        activity: 'idle',
        toolCalls: [],
        file: undefined,
        command: undefined,
        cwd: userLine.cwd,
        kind: 'tool',
        isTurnEnd: true,
        interrupted: true,
      };
    }
    return {
      sessionId: userLine.sessionId,
      slug: userLine.slug,
      timestamp: new Date(userLine.timestamp).getTime(),
      activity: 'thinking',
      toolCalls: [],
      file: undefined,
      command: undefined,
      cwd: userLine.cwd,
      kind: 'task',
      currentTask: content,
    };
  }

  // User-role messages with block content: tool results (sizes feed plugin and
  // subagent accounting; errors flag debugging) or a synthetic skill body.
  if (userLine.type === 'user' && userLine.message?.role === 'user' && Array.isArray(userLine.message.content)) {
    const blocks = userLine.message.content;
    const toolResults: Array<{ toolUseId: string; chars: number; launchAck?: boolean; isError?: boolean }> = [];
    let toolError: ToolErrorKind | undefined;
    let errorText: string | undefined;
    let toolSuccesses = 0;
    for (const b of blocks) {
      if (typeof b !== 'object' || b === null || b.type !== 'tool_result') continue;
      const r = b as JsonlToolResult & { is_error?: boolean };
      if (r.is_error === true) {
        const text = toolResultText(r.content);
        const kind = classifyToolError(text);
        if (toolError === undefined || TOOL_ERROR_RANK[kind] > TOOL_ERROR_RANK[toolError]) {
          toolError = kind;
          errorText = firstLine(text);
        }
      } else {
        toolSuccesses += 1;
      }
      const launchAck = toolResultText(r.content).trimStart().startsWith(ASYNC_LAUNCH_ACK);
      toolResults.push({
        toolUseId: r.tool_use_id,
        chars: toolResultChars(r.content),
        ...(launchAck ? { launchAck } : {}),
        ...(r.is_error === true ? { isError: true } : {}),
      });
    }
    if (toolError !== undefined) {
      return {
        sessionId: userLine.sessionId,
        slug: userLine.slug,
        timestamp: new Date(userLine.timestamp).getTime(),
        activity: 'debugging',
        toolCalls: [],
        file: undefined,
        command: undefined,
        cwd: userLine.cwd,
        kind: 'tool',
        toolError,
        errorText,
        toolSuccesses,
        toolResults,
      };
    }
    if (toolResults.length > 0) {
      return telemetryEvent(userLine, { toolResults });
    }
    if (userLine.isMeta === true) {
      const first = blocks[0] as { type?: string; text?: unknown } | undefined;
      const text = first !== undefined && typeof first.text === 'string' ? first.text : undefined;
      if (text !== undefined && text.startsWith(SKILL_BODY_PREFIX)) {
        const pathEnd = text.indexOf('\n');
        const path = text.slice(SKILL_BODY_PREFIX.length, pathEnd === -1 ? undefined : pathEnd).trim();
        return telemetryEvent(userLine, { skillLoad: { path, chars: text.length } });
      }
    }
    if (userLine.isMeta !== true) {
      // Prompts can arrive as text blocks, not strings.
      // Reuse the string path's slash-command/notification guards after excluding
      // tool results and synthetic skill bodies above. Images remain unparsed.
      const text = blocks.filter((b) => b !== null && typeof b === 'object' && b.type === 'text' && 'text' in b && typeof b.text === 'string')
        .map((b) => (b as { text: string }).text).join('\n');
      if (text.length > 0) return parseJsonlLine(JSON.stringify({ ...userLine, message: { ...userLine.message, content: text } }));
    }
    return null;
  }

  const asst = userLine;
  if (asst.type !== 'assistant' || asst.message?.role !== 'assistant') {
    return null;
  }

  const content = asst.message.content;
  if (!Array.isArray(content)) {
    return null;
  }

  const toolCalls: ToolCall[] = [];
  const skillInvocations: string[] = [];
  const pluginCalls: NonNullable<ParsedEvent['pluginCalls']> = [];
  let activity: AgentActivity = 'thinking';
  let file: string | undefined;
  let command: string | undefined;

  // Extract last text content from assistant message
  let lastMessage: string | undefined;
  for (const block of content) {
    if (typeof block === 'object' && block !== null && block.type === 'text' && 'text' in block) {
      const textBlock = block as { type: string; text: string };
      lastMessage = textBlock.text;
    }
  }

  for (const block of content) {
    if (typeof block !== 'object' || block === null) continue;

    if (block.type === 'tool_use') {
      const tu = block as unknown as JsonlToolUse;
      const ts = new Date(asst.timestamp).getTime();

      toolCalls.push({
        id: tu.id,
        name: tu.name,
        timestamp: ts,
        input: tu.input,
      });

      if (tu.name === 'Skill' && typeof tu.input['skill'] === 'string' && tu.input['skill'].length > 0) {
        skillInvocations.push(tu.input['skill']);
      }
      const plugin = parsePluginTool(tu.name);
      if (plugin !== null) {
        pluginCalls.push({ name: plugin.name, kind: plugin.kind, toolUseId: tu.id });
      }

      // Determine activity — git and test runners override Bash
      const bash = tu.name === 'Bash' && typeof tu.input['command'] === 'string' ? bashActivity(tu.input['command']) : 'bash';
      if (bash !== 'bash') {
        activity = bash;
        command = tu.input['command'] as string;
      } else {
        const mapped = toolNameToActivity(tu.name);
        // Only override if we haven't already set a more specific activity
        if (activity === 'thinking') {
          activity = mapped;
        }
      }

      const extracted = extractFileFromToolUse(tu.name, tu.input);
      if (extracted !== undefined) {
        if (tu.name === 'Bash') {
          command = extracted;
        } else {
          file = extracted;
        }
      }
    }
  }

  // Turn end: text with no tool call still to come, or a tool that asks the user.
  // A missing stop_reason (older transcripts) keeps the text-only rule.
  const stopReason = asst.message.stop_reason ?? undefined;
  const isTurnEnd = (toolCalls.length === 0 && lastMessage !== undefined && (stopReason === undefined || !CONTINUING_STOP_REASONS.has(stopReason)))
    || toolCalls.some((tc) => USER_INPUT_TOOLS.has(tc.name) || tc.name === HANDBACK_TOOL);
  if (lastMessage === undefined) lastMessage = askedQuestion(toolCalls);

  const model = typeof asst.message.model === 'string' && asst.message.model.length > 0
    ? asst.message.model
    : undefined;

  const usage = parseUsage(asst.message.usage);
  const usageMessageId = typeof asst.message.id === 'string' && asst.message.id.length > 0
    ? asst.message.id
    : undefined;

  const attributionSkill = typeof asst.attributionSkill === 'string' && asst.attributionSkill.length > 0
    ? asst.attributionSkill
    : undefined;
  const attributionPlugin = typeof asst.attributionPlugin === 'string' && asst.attributionPlugin.length > 0
    ? asst.attributionPlugin
    : undefined;
  const attribution = attributionSkill !== undefined || attributionPlugin !== undefined
    ? { skill: attributionSkill, plugin: attributionPlugin }
    : undefined;

  return {
    sessionId: asst.sessionId,
    slug: asst.slug,
    timestamp: new Date(asst.timestamp).getTime(),
    activity,
    toolCalls,
    file,
    command,
    cwd: asst.cwd,
    lastMessage,
    kind: 'tool',
    isTurnEnd,
    apiError: asst.isApiErrorMessage === true ? true : undefined,
    model,
    usage,
    usageMessageId,
    attribution,
    skillInvocations: skillInvocations.length > 0 ? skillInvocations : undefined,
    pluginCalls: pluginCalls.length > 0 ? pluginCalls : undefined,
  };
}

/**
 * Parse an entire JSONL file contents and return all events in order.
 */
export function parseSessionFile(contents: string): ParsedEvent[] {
  const events: ParsedEvent[] = [];
  for (const line of contents.split('\n')) {
    if (line.trim() === '') continue;
    const event = parseJsonlLine(line);
    if (event !== null) {
      events.push(event);
    }
  }
  return events;
}
