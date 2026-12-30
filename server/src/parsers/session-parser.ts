import type { AgentActivity, JsonlLine, JsonlToolResult, JsonlToolUse, ToolCall } from '../types';
import { parsePluginTool } from './plugin-tool';
import { nonEmpty, truncate } from './strings';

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
// Global options (`git -C <dir> commit`) are skipped; `merge-base` and other longer names are not writes.
const GIT_COMMAND_PATTERN = /\bgit\s+(?:(?:-[Cc]\s+(?:"[^"]*"|'[^']*'|[^\s"']\S*)|--[\w-]+(?:=\S+)?)\s+)*(?:commit|push|merge|rebase|cherry-pick)(?![\w-])/;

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

/**
 * Tokens in the context after a message answered in several passes (an advisor
 * call in the middle): `usage` adds the passes up, the context is the last one.
 */
export function lastPassTokens(usage: unknown): number | undefined {
  const passes = (usage as { iterations?: unknown } | null | undefined)?.iterations;
  if (!Array.isArray(passes) || passes.length < 2) return undefined;
  const last = parseUsage(passes.findLast((pass) => pass?.type !== 'advisor_message'));
  return last && last.input + last.output + last.cacheRead + last.cacheWrite;
}

export function extractFileFromToolUse(
  toolName: string,
  input: Record<string, unknown>,
): string | undefined {
  if (toolName === 'Bash') {
    const cmd = input['command'];
    return typeof cmd === 'string' ? cmd : undefined;
  }
  const filePath = input['file_path'] ?? input['notebook_path'];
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

export interface ToolResultInfo {
  toolUseId: string;
  /** Text size in characters. */
  chars: number;
  /** The receipt of a background Agent launch, not the subagent's report. */
  launchAck?: boolean;
  isError?: boolean;
}

export interface ParsedEvent {
  sessionId: string;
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
  /** A skill body that entered the context: its on-disk path and size. */
  skillLoad?: { path: string; chars: number };
  /** Plugin / MCP tool calls on this line. */
  pluginCalls?: Array<{ name: string; kind: 'plugin' | 'mcp'; toolUseId: string }>;
  /** Tool results carried by a user line. */
  toolResults?: ToolResultInfo[];
  /** True when this line marks a context compaction. */
  isCompaction?: boolean;
  /** Tokens left in the context by the compaction. */
  compactedTo?: number;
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
  /** Tokens in the context after this message, when `usage` adds up more than one pass. */
  contextTokens?: number;
  /**
   * The assistant `message.id`. Claude splits one logical assistant message
   * across several JSONL lines (one per content block) that all repeat the same
   * `usage`, so the state manager dedupes token accounting by this id to avoid
   * counting a message's tokens 2-3×.
   */
  usageMessageId?: string;
}

type MessageBlock = Exclude<NonNullable<JsonlLine['message']>['content'], string>[number];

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

/** The text blocks of a tool_result (image and other blocks don't count). */
function toolResultTexts(content: JsonlToolResult['content']): string[] {
  if (typeof content === 'string') return [content];
  if (!Array.isArray(content)) return [];
  return content.map((block) => block?.text).filter((text): text is string => typeof text === 'string');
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
  return truncate(text.trimStart().split('\n', 1)[0] ?? '', ERROR_TEXT_MAX);
}

/** The fields every event of a timestamped line shares; `extra` adds what the line says. */
function lineEvent(line: JsonlLine, extra: Partial<ParsedEvent>): ParsedEvent {
  return {
    sessionId: line.sessionId,
    timestamp: new Date(line.timestamp).getTime(),
    activity: 'idle',
    toolCalls: [],
    file: undefined,
    command: undefined,
    cwd: line.cwd,
    ...extra,
  };
}

/** An event that carries only accounting data (see `ParsedEvent.kind`). */
function telemetryEvent(line: JsonlLine, extra: Partial<ParsedEvent>): ParsedEvent {
  return lineEvent(line, { kind: 'telemetry', ...extra });
}

/** Session-state lines carry no timestamp and say nothing about what the session is doing. */
function stateEvent(line: JsonlLine, extra: Partial<ParsedEvent>): ParsedEvent {
  return lineEvent(line, { cwd: undefined, timestamp: 0, ...extra });
}

export function parseJsonlLine(raw: string): ParsedEvent | null {
  let line: JsonlLine;
  try {
    line = JSON.parse(raw) as JsonlLine;
  } catch {
    return null;
  }
  if (line === null || typeof line !== 'object') return null;

  switch (line.type) {
    case 'last-prompt': {
      // Claude Code re-appends this line to historical transcripts on resume, so it must not look like
      // fresh activity. The real prompt arrives on a timestamped `user` line.
      const currentTask = nonEmpty(line.lastPrompt);
      return currentTask === undefined ? null : stateEvent(line, { kind: 'task', currentTask: promptText(currentTask), isResumeHint: true });
    }
    case 'ai-title': {
      const title = nonEmpty(line.aiTitle);
      return title === undefined ? null : stateEvent(line, { kind: 'telemetry', title });
    }
    case 'agent-setting':
      return typeof line.agentSetting === 'string' ? stateEvent(line, { kind: 'telemetry', agentSetting: line.agentSetting }) : null;
    case 'queue-operation': {
      // Claude Code enqueues a background subagent's task-notification here instead of writing it as a user line.
      const taskNotification = line.operation === 'enqueue' && typeof line.content === 'string' ? parseTaskNotification(line.content) : null;
      return taskNotification === null ? null : telemetryEvent(line, { taskNotification });
    }
    case 'attachment':
      return parseQueuedPrompt(line);
  }

  const event = parseMessageLine(line);
  // 'HEAD' is what Claude Code writes outside a repo or on a detached head.
  const gitBranch = nonEmpty(line.gitBranch);
  if (event !== null && gitBranch !== undefined && gitBranch !== 'HEAD') event.gitBranch = gitBranch;
  return event;
}

function parseMessageLine(line: JsonlLine): ParsedEvent | null {
  // Compaction markers: the system boundary line and the user line carrying the
  // post-compaction summary. Neither is activity — the summary text is not a prompt.
  if (line.type === 'system') {
    if (line.subtype !== 'compact_boundary') return null;
    return telemetryEvent(line, { isCompaction: true, compactedTo: asNonNegInt(line.compactMetadata?.postTokens) || undefined });
  }
  const content = line.message?.content;
  if (line.type === 'user') {
    if (line.isCompactSummary === true) return telemetryEvent(line, { isCompaction: true });
    if (line.message?.role !== 'user') return null;
    if (typeof content === 'string') return parseUserText(line, content);
    return Array.isArray(content) ? parseUserBlocks(line, content) : null;
  }
  if (line.type === 'assistant' && line.message?.role === 'assistant' && Array.isArray(content)) {
    return parseAssistantBlocks(line, line.message, content);
  }
  return null;
}

/** A prompt the user sent while the agent was working. Agents' messages are queued the same way. */
function parseQueuedPrompt(line: JsonlLine): ParsedEvent | null {
  const { type, prompt, origin } = line.attachment ?? {};
  if (type !== 'queued_command' || origin?.kind !== 'human') return null;
  return parseUserText(line, Array.isArray(prompt) ? textsOf(prompt.filter(isBlock)).join('\n') : prompt ?? '');
}

const PASTED_BLOCK = /<pasted_content\b[^>]*>[\s\S]*?<\/pasted_content[^>]*>/g;
const PASTED_TAG = /<\/?pasted_content\b[^>]*>/g;
const IMAGE_MARK = /\[Image(?: #\d+|: source: [^\]]*)\]/g;

/** The user's own words, without paste tags or image marks; what was pasted only when there is nothing else. */
export function promptText(raw: string): string {
  const text = raw.replace(IMAGE_MARK, '');
  return text.replace(PASTED_BLOCK, '').trim() || text.replace(PASTED_TAG, '').trim() || raw.trim();
}

/**
 * A prompt the user typed, unless the text is something Claude Code injected. Surfacing it lets the hero
 * react at once: the first assistant line can take 30–90 s.
 */
function parseUserText(line: JsonlLine, text: string): ParsedEvent | null {
  if (line.isMeta === true || text.length === 0 || isSlashCommandArtefact(text)) return null;
  const taskNotification = parseTaskNotification(text);
  if (taskNotification !== null) return telemetryEvent(line, { taskNotification });
  if (text.startsWith(TASK_NOTIFICATION_PREFIX)) return null;
  if (INTERRUPTED.test(text.trim())) return lineEvent(line, { kind: 'tool', isTurnEnd: true, interrupted: true });
  return lineEvent(line, { kind: 'task', activity: 'thinking', currentTask: promptText(text) });
}

const isBlock = (b: MessageBlock): boolean => typeof b === 'object' && b !== null;

const textsOf = (blocks: MessageBlock[]): string[] =>
  blocks.flatMap((b) => (b.type === 'text' && 'text' in b && typeof b.text === 'string' ? [b.text] : []));

/** Tool results, a synthetic skill body or a prompt written as text blocks. Images remain unparsed. */
function parseUserBlocks(line: JsonlLine, content: MessageBlock[]): ParsedEvent | null {
  const blocks = content.filter(isBlock);
  const results = blocks.filter((b): b is JsonlToolResult => b.type === 'tool_result');
  if (results.length > 0) return parseToolResults(line, results);

  const texts = textsOf(blocks);
  if (line.isMeta !== true) return parseUserText(line, texts.join('\n'));

  const body = texts[0];
  if (body === undefined || !body.startsWith(SKILL_BODY_PREFIX)) return null;
  const path = body.slice(SKILL_BODY_PREFIX.length).split('\n', 1)[0]!.trim();
  return telemetryEvent(line, { skillLoad: { path, chars: body.length } });
}

/** Result sizes feed plugin and subagent accounting; the worst error of the line flags debugging. */
function parseToolResults(line: JsonlLine, results: JsonlToolResult[]): ParsedEvent {
  const toolResults: ToolResultInfo[] = [];
  let worst: { kind: ToolErrorKind; text: string } | undefined;
  for (const result of results) {
    const texts = toolResultTexts(result.content);
    const text = texts.join('\n');
    const isError = result.is_error === true;
    if (isError) {
      const kind = classifyToolError(text);
      if (worst === undefined || TOOL_ERROR_RANK[kind] > TOOL_ERROR_RANK[worst.kind]) worst = { kind, text };
    }
    toolResults.push({
      toolUseId: result.tool_use_id,
      chars: texts.reduce((total, t) => total + t.length, 0),
      ...(text.trimStart().startsWith(ASYNC_LAUNCH_ACK) ? { launchAck: true } : {}),
      ...(isError ? { isError } : {}),
    });
  }
  if (worst === undefined) return telemetryEvent(line, { toolResults });
  return lineEvent(line, {
    kind: 'tool',
    activity: 'debugging',
    toolError: worst.kind,
    errorText: firstLine(worst.text),
    toolSuccesses: toolResults.filter((r) => r.isError !== true).length,
    toolResults,
  });
}

type ToolLine = Pick<ParsedEvent, 'activity' | 'toolCalls' | 'file' | 'command' | 'skillInvocations' | 'pluginCalls'>;

/** What the tool_use blocks of an assistant line say about the work in progress. */
function readToolUses(blocks: MessageBlock[], timestamp: number): ToolLine {
  const out: ToolLine = { activity: 'thinking', toolCalls: [], file: undefined, command: undefined };
  for (const block of blocks) {
    if (block.type !== 'tool_use') continue;
    const { id, name } = block as JsonlToolUse;
    const input = (block as JsonlToolUse).input ?? {};
    out.toolCalls.push({ id, name, timestamp, input });

    const skill = name === 'Skill' ? nonEmpty(input['skill']) : undefined;
    if (skill !== undefined) (out.skillInvocations ??= []).push(skill);
    const plugin = parsePluginTool(name);
    if (plugin !== null) (out.pluginCalls ??= []).push({ ...plugin, toolUseId: id });

    const target = extractFileFromToolUse(name, input);
    if (name === 'Bash') out.command = target ?? out.command;
    else out.file = target ?? out.file;

    // The first tool of the line sets the activity; a git write or a test run always wins.
    const activity = name === 'Bash' && target !== undefined ? bashActivity(target) : toolNameToActivity(name);
    if (out.activity === 'thinking' || activity === 'git' || activity === 'testing') out.activity = activity;
  }
  return out;
}

function parseAssistantBlocks(line: JsonlLine, message: NonNullable<JsonlLine['message']>, content: MessageBlock[]): ParsedEvent {
  const blocks = content.filter(isBlock);
  const tools = readToolUses(blocks, new Date(line.timestamp).getTime());
  const text = textsOf(blocks).at(-1);

  // Turn end: text with no tool call still to come, or a tool that asks the user.
  // A missing stop_reason (older transcripts) keeps the text-only rule.
  const continues = CONTINUING_STOP_REASONS.has(message.stop_reason ?? '');
  const isTurnEnd = (tools.toolCalls.length === 0 && text !== undefined && !continues)
    || tools.toolCalls.some((tc) => USER_INPUT_TOOLS.has(tc.name) || tc.name === HANDBACK_TOOL);

  const skill = nonEmpty(line.attributionSkill);
  const plugin = nonEmpty(line.attributionPlugin);
  return lineEvent(line, {
    ...tools,
    kind: 'tool',
    lastMessage: text ?? askedQuestion(tools.toolCalls),
    isTurnEnd,
    apiError: line.isApiErrorMessage === true ? true : undefined,
    model: nonEmpty(message.model),
    usage: parseUsage(message.usage),
    contextTokens: lastPassTokens(message.usage),
    usageMessageId: nonEmpty(message.id),
    attribution: skill !== undefined || plugin !== undefined ? { skill, plugin } : undefined,
  });
}

/** Every event of a chunk of JSONL, in order. */
export function parseJsonlLines(contents: string): ParsedEvent[] {
  const events: ParsedEvent[] = [];
  for (const line of contents.split('\n')) {
    if (line.trim() === '') continue;
    const event = parseJsonlLine(line);
    if (event !== null) events.push(event);
  }
  return events;
}
