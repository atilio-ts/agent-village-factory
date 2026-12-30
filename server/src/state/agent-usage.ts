import type { ParsedEvent } from '../parsers/session-parser';
import { estimateTokens, type AgentState, type PluginUsage, type SkillUsage } from '../types';
import { resolveContextWindow, type ResolvedContextWindow } from './context-window';

/** A sample below this fraction of the previous one (which was above the floor) counts as a compaction. */
const COMPACTION_DROP_RATIO = 0.6;
const COMPACTION_MIN_PREV_TOKENS = 50_000;
/** A compaction episode is over once a new usage sample lands, or after this long. */
const COMPACTION_EPISODE_MAX_MS = 10 * 60_000;

/** What usage accounting remembers per agent and never leaves the server. */
export interface UsageLedger {
  configuredModel?: string;
  /** Assistant message ids whose usage has already been counted. */
  countedMessages: Set<string>;
  /** Skill names invoked whose bodies haven't been seen yet (matched by name, else FIFO). */
  pendingSkillLoads: string[];
  /** True from a compaction marker until the next usage sample: Claude Code writes two markers per compaction. */
  compactionPending: boolean;
}

export const newUsageLedger = (): UsageLedger => ({ countedMessages: new Set(), pendingSkillLoads: [], compactionPending: false });

/** Real API model ids only — Claude Code writes `<synthetic>` on lines it fabricates (errors, retries). */
export function isRealModelId(model: string | undefined): model is string {
  return model !== undefined && model.length > 0 && !model.startsWith('<');
}

/** `superpowers:brainstorming` → `superpowers`; standalone skills have no plugin. */
function pluginFromSkillName(name: string): string | undefined {
  const i = name.indexOf(':');
  return i > 0 ? name.slice(0, i) : undefined;
}

/** Plugin that ships a skill, from the cache layout `plugins/cache/<marketplace>/<plugin>/<version>/skills/<name>`. */
function pluginFromSkillPath(path: string): string | undefined {
  return (path.match(/\/plugins\/cache\/[^/]+\/([^/]+)\//) ?? path.match(/\/plugins\/([^/]+)\/skills\//))?.[1];
}

/**
 * Accumulate token usage, deduped by assistant message id: Claude writes one
 * message as several JSONL lines that all repeat the same `usage`. Returns
 * true when this call counted a message not seen before.
 */
export function countUsage(agent: AgentState, ledger: UsageLedger, event: ParsedEvent, windowOverride: string | undefined): boolean {
  const { usage, usageMessageId: id } = event;
  if (usage === undefined) return false;
  if (id !== undefined) {
    if (ledger.countedMessages.has(id)) return false;
    ledger.countedMessages.add(id);
  }
  agent.tokenUsage.input += usage.input;
  agent.tokenUsage.output += usage.output;
  agent.tokenUsage.cacheRead += usage.cacheRead;
  agent.tokenUsage.cacheWrite += usage.cacheWrite;

  // The prompt of this request (input + both cache buckets) plus what the
  // model wrote is what sits in the context window right now.
  const used = event.contextTokens ?? usage.input + usage.cacheRead + usage.cacheWrite + usage.output;
  const window = resolveContextWindow({
    model: isRealModelId(event.model) ? event.model : agent.model,
    configuredModel: ledger.configuredModel,
    envOverride: windowOverride,
    used,
    current: agent.context,
  });
  applyContextSample(agent, ledger, used, window, event.timestamp);
  return true;
}

/** A sharp drop from a sizeable context counts as a compaction, unless a marker already counted it. */
function applyContextSample(agent: AgentState, ledger: UsageLedger, used: number, { window, source }: ResolvedContextWindow, ts: number): void {
  const prev = agent.context;
  const dropped = prev !== undefined && prev.used > COMPACTION_MIN_PREV_TOKENS && used < prev.used * COMPACTION_DROP_RATIO;
  const compacted = dropped && !ledger.compactionPending;
  ledger.compactionPending = false;
  agent.context = {
    used,
    peak: Math.max(prev?.peak ?? 0, used),
    window,
    windowSource: source,
    compactions: (prev?.compactions ?? 0) + (compacted ? 1 : 0),
    lastCompactionAt: compacted ? ts : prev?.lastCompactionAt,
    updatedAt: ts,
  };
}

/** Explicit compaction marker, with the tokens it left when known. Returns false when it changed nothing. */
export function recordCompaction(agent: AgentState, ledger: UsageLedger, ts: number, compactedTo?: number): boolean {
  const counted = countCompaction(agent, ledger, ts);
  if (compactedTo === undefined || agent.context === undefined) return counted;
  agent.context = { ...agent.context, used: compactedTo, updatedAt: ts };
  return true;
}

/** False when the marker belongs to an episode already counted. */
function countCompaction(agent: AgentState, ledger: UsageLedger, ts: number): boolean {
  const prev = agent.context ?? { used: 0, peak: 0, window: null, windowSource: 'default' as const, compactions: 0, updatedAt: ts };
  const episodeStart = prev.lastCompactionAt ?? Number.NEGATIVE_INFINITY;
  if (ledger.compactionPending && ts - episodeStart < COMPACTION_EPISODE_MAX_MS) return false;
  ledger.compactionPending = true;
  agent.context = { ...prev, compactions: prev.compactions + 1, lastCompactionAt: ts };
  return true;
}

/**
 * Claude Code stamps every assistant line with the skill whose instructions
 * apply: the latest line decides the active skill, and each distinct API
 * message counts once toward the skill's tally.
 */
export function applyAttribution(agent: AgentState, event: ParsedEvent, countedNewMessage: boolean): void {
  const name = event.attribution?.skill;
  // `isTurnEnd` is only set on assistant lines and on interrupted turns.
  if (event.isTurnEnd !== undefined) agent.activeSkill = name;
  if (name === undefined) return;
  const skill = upsertSkill(agent, name, event.timestamp, event.attribution?.plugin);
  if (countedNewMessage) {
    skill.attributedMessages += 1;
    skill.attributedOutputTokens += event.usage?.output ?? 0;
  }
}

export function recordSkillInvocation(agent: AgentState, ledger: UsageLedger, name: string, ts: number): void {
  upsertSkill(agent, name, ts);
  ledger.pendingSkillLoads.push(name);
}

/**
 * A skill body entered the context: attribute its size to the invoked skill.
 * The body's path ends with the skill's short name, so a pending invocation
 * whose name matches (`dataviz`, or `plugin:dataviz`) wins over FIFO order —
 * a failed invocation that never produced a body must not steal the next one.
 */
export function applySkillLoad(agent: AgentState, ledger: UsageLedger, load: NonNullable<ParsedEvent['skillLoad']>, ts: number): boolean {
  const base = load.path.split('/').findLast((part) => part.length > 0);
  const pending = ledger.pendingSkillLoads;
  const match = pending.findIndex((n) => n === base || n.endsWith(`:${base}`));
  const name = match === -1 ? pending.shift() ?? base : pending.splice(match, 1)[0];
  if (name === undefined) return false;
  const skill = upsertSkill(agent, name, ts, pluginFromSkillPath(load.path));
  skill.loads += 1;
  skill.loadTokens += estimateTokens(load.chars);
  return true;
}

function upsertSkill(agent: AgentState, name: string, ts: number, plugin?: string): SkillUsage {
  const known = agent.skills.find((s) => s.name === name);
  if (known !== undefined) {
    known.plugin ??= plugin;
    known.lastUsedAt = Math.max(known.lastUsedAt, ts);
    return known;
  }
  const skill: SkillUsage = {
    name,
    plugin: plugin ?? pluginFromSkillName(name),
    loads: 0,
    loadTokens: 0,
    attributedMessages: 0,
    attributedOutputTokens: 0,
    firstUsedAt: ts,
    lastUsedAt: ts,
  };
  agent.skills.push(skill);
  return skill;
}

export function recordPluginCall(agent: AgentState, name: string, kind: PluginUsage['kind'], ts: number): void {
  const known = agent.plugins.find((p) => p.name === name);
  if (known === undefined) {
    agent.plugins.push({ name, kind, calls: 1, resultTokens: 0, lastUsedAt: ts });
    return;
  }
  known.calls += 1;
  known.lastUsedAt = Math.max(known.lastUsedAt, ts);
}

export function creditPluginResult(agent: AgentState, name: string, chars: number): void {
  const plugin = agent.plugins.find((p) => p.name === name);
  if (plugin !== undefined) plugin.resultTokens += estimateTokens(chars);
}
