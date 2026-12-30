import { basename, dirname, join } from 'node:path';
import { nonEmpty, truncate } from './strings';

const MAX_LABEL_LEN = 60;

interface SubagentFirstLine {
  message?: { content?: unknown };
}

interface ParentAssistantLine {
  type?: string;
  message?: { content?: unknown };
}

interface AgentToolUse {
  type?: string;
  name?: string;
  input?: {
    prompt?: unknown;
    description?: unknown;
    subagent_type?: unknown;
  };
}

const asLabel = (text: string): string => truncate(text, MAX_LABEL_LEN);

function firstSentence(prompt: string): string | undefined {
  const head = prompt.trim().split(/[.\n]/, 1)[0]?.trim();
  return head ? asLabel(head) : undefined;
}

interface SubagentMeta {
  description?: string;
  agentType?: string;
  /** The parent's `Agent` tool_use id that spawned this subagent. */
  toolUseId?: string;
  /** Id of the spawning subagent (transcript `agent-<id>.jsonl`), set from depth 2 on. */
  parentAgentId?: string;
  spawnDepth?: number;
}

/** The `agent-*.meta.json` next to a subagent transcript. */
export const metaPathOf = (filePath: string): string => filePath.replace(/\.jsonl$/, '.meta.json');

/**
 * Read the sibling `agent-*.meta.json` the CLI writes next to each subagent
 * transcript. Classic Task subagents carry `description` + `agentType`;
 * workflow agents usually only `agentType` (the generic `workflow-subagent`
 * value carries no information and is dropped).
 */
async function readSubagentMeta(filePath: string): Promise<SubagentMeta> {
  try {
    const meta = (await Bun.file(metaPathOf(filePath)).json()) as Record<string, unknown>;
    const agentType = nonEmpty(meta.agentType);
    const { spawnDepth } = meta;
    return {
      description: nonEmpty(meta.description),
      agentType: agentType === 'workflow-subagent' ? undefined : agentType,
      toolUseId: nonEmpty(meta.toolUseId),
      parentAgentId: nonEmpty(meta.parentAgentId),
      spawnDepth: typeof spawnDepth === 'number' && Number.isInteger(spawnDepth) && spawnDepth > 0 ? spawnDepth : undefined,
    };
  } catch {
    return {}; // missing or half-written
  }
}

function readFirstLineContent(text: string): string | undefined {
  const [firstLine] = text.split('\n', 1);
  if (firstLine === undefined || firstLine.trim() === '') return undefined;
  let parsed: SubagentFirstLine;
  try { parsed = JSON.parse(firstLine) as SubagentFirstLine; } catch { return undefined; }
  const content = parsed.message?.content;
  return typeof content === 'string' ? content : undefined;
}

function matchAgentLabel(parentText: string, targetPrompt: string): string | undefined {
  for (const line of parentText.split('\n')) {
    if (line.trim() === '') continue;
    // Cheap pre-filter: skip lines that can't possibly hold an Agent tool_use.
    if (!line.includes('"Agent"')) continue;
    let parsed: ParentAssistantLine;
    try { parsed = JSON.parse(line) as ParentAssistantLine; } catch { continue; }
    if (parsed.type !== 'assistant') continue;
    const content = parsed.message?.content;
    if (!Array.isArray(content)) continue;
    for (const block of content as AgentToolUse[]) {
      if (block === null || typeof block !== 'object') continue;
      if (block.type !== 'tool_use' || block.name !== 'Agent') continue;
      const prompt = block.input?.prompt;
      if (typeof prompt !== 'string' || prompt !== targetPrompt) continue;
      const label = nonEmpty(block.input?.description) ?? nonEmpty(block.input?.subagent_type);
      if (label !== undefined) return asLabel(label);
    }
  }
  return undefined;
}

/** What the transcript location and sibling meta.json tell us about a subagent. */
export interface SubagentInfo {
  /** Human-readable label. */
  label?: string;
  /** Session id of the parent: the spawning subagent when meta.json names one, else the session. */
  parentId?: string;
  /** 1 for a subagent of the session, 2+ for subagents spawned by subagents. */
  depth: number;
  /** Role from meta.json (`Explore`, `general-purpose`, …); undefined for the generic workflow value. */
  agentType?: string;
  /** The parent's `Agent` tool_use id that spawned this subagent, when meta.json records it. */
  toolUseId?: string;
}

/**
 * Given a subagent JSONL path (`.../<parentSessionId>/subagents/agent-*.jsonl`,
 * or the ultra-mode variant `.../<parentSessionId>/subagents/workflows/wf_<runId>/agent-*.jsonl`),
 * return the parent session id plus the meta.json facts and a human-readable
 * label. Label tiers, best first:
 *
 * 1. `description` from the sibling `agent-*.meta.json`
 * 2. the parent's matching `Agent` tool_use (description / subagent_type)
 * 3. `agentType` from meta.json combined with the prompt's first sentence —
 *    the only informative pair for workflow agents, whose prompts live in
 *    the Workflow script rather than in the parent transcript
 * 4. the first sentence of the subagent prompt
 *
 * Returns `undefined` for non-subagent paths.
 */
export async function resolveSubagentInfo(filePath: string): Promise<SubagentInfo | undefined> {
  let subagentsDir = dirname(filePath);
  // Workflow runs nest two levels deeper: subagents/workflows/wf_<runId>/
  if (basename(dirname(subagentsDir)) === 'workflows') {
    subagentsDir = dirname(dirname(subagentsDir));
  }
  if (basename(subagentsDir) !== 'subagents') return undefined;

  const parentSessionDir = dirname(subagentsDir);
  const projectDir = dirname(parentSessionDir);
  const sessionId = basename(parentSessionDir);
  const parentPath = join(projectDir, `${sessionId}.jsonl`);

  const meta = await readSubagentMeta(filePath);
  const base: SubagentInfo = {
    parentId: meta.parentAgentId !== undefined ? `agent-${meta.parentAgentId}` : sessionId,
    depth: meta.spawnDepth ?? (meta.parentAgentId !== undefined ? 2 : 1),
    agentType: meta.agentType,
    toolUseId: meta.toolUseId,
  };
  if (meta.description !== undefined) return { ...base, label: asLabel(meta.description) };

  const childFile = Bun.file(filePath);
  if (!(await childFile.exists())) return base;
  const childText = await childFile.text();
  const prompt = readFirstLineContent(childText);

  if (prompt !== undefined) {
    const parentFile = Bun.file(parentPath);
    if (await parentFile.exists()) {
      const parentText = await parentFile.text();
      const matched = matchAgentLabel(parentText, prompt);
      if (matched !== undefined) return { ...base, label: matched };
    }
  }

  const sentence = prompt !== undefined ? firstSentence(prompt) : undefined;
  if (meta.agentType !== undefined) {
    return { ...base, label: asLabel(sentence !== undefined ? `${meta.agentType}: ${sentence}` : meta.agentType) };
  }
  return { ...base, label: sentence };
}
