import type { ParsedEvent } from './parsers/session-parser';
import type { AgentState } from './types';

const PROMPT_MAX = 500;
/** The full reply lives on AgentState for the detail panel; the feed row stays compact. */
const REPLY_MAX = 300;

export interface FeedRow { action: string; detail: string; timestamp: number }

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** The activity feed rows one parsed log line adds, in order. */
export function feedRows(event: ParsedEvent, agent: Pick<AgentState, 'context' | 'isSubagent'>): FeedRow[] {
  const rows: FeedRow[] = [];
  const add = (action: string, detail: string, timestamp = event.timestamp) => { rows.push({ action, detail, timestamp }); };

  // Skill rows show the skill name: the tool has no file or command to show otherwise.
  for (const tc of event.toolCalls) {
    const skill = tc.name === 'Skill' && typeof tc.input['skill'] === 'string' ? tc.input['skill'] : undefined;
    add(tc.name, skill ?? event.file ?? event.command ?? '', tc.timestamp);
  }

  // Every failed tool result gets a row, whatever its error level; user rejections are not failures.
  if (event.toolError !== undefined && event.toolError !== 'user' && event.errorText) add('Error', event.errorText);

  // Skills loaded without a Skill tool call still get a row.
  if (event.skillInvocations !== undefined && !event.toolCalls.some((tc) => tc.name === 'Skill')) {
    for (const name of event.skillInvocations) add('Skill', name);
  }

  if (event.isCompaction === true) add('Compact', `context compacted (#${agent.context?.compactions ?? 1})`);

  // Resume hints are historical, and a subagent's prompt is already visible as its parent's Task row.
  if (event.kind === 'task' && event.currentTask !== undefined && event.isResumeHint !== true && !agent.isSubagent) {
    add('Prompt', truncate(event.currentTask, PROMPT_MAX));
  }

  if (event.isTurnEnd === true && event.lastMessage !== undefined) add('Reply', truncate(event.lastMessage, REPLY_MAX));
  return rows;
}
