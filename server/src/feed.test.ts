import { describe, expect, test } from 'bun:test';
import { feedRows } from './feed';
import type { ParsedEvent } from './parsers/session-parser';

const SESSION = { isSubagent: false };

function event(over: Partial<ParsedEvent>): ParsedEvent {
  return {
    sessionId: 's1', slug: undefined, timestamp: 100, activity: 'thinking', toolCalls: [],
    file: undefined, command: undefined, cwd: undefined, ...over,
  };
}

const call = (name: string, input: Record<string, unknown> = {}) => ({ name, input, timestamp: 50 }) as ParsedEvent['toolCalls'][number];

describe('feedRows', () => {
  test('a tool call shows its file, else its command', () => {
    expect(feedRows(event({ toolCalls: [call('Read')], file: '/a.ts' }), SESSION)).toEqual([{ action: 'Read', detail: '/a.ts', timestamp: 50 }]);
    expect(feedRows(event({ toolCalls: [call('Bash')], command: 'ls' }), SESSION)[0]?.detail).toBe('ls');
  });

  test('a skill gets one row, whether it came from the tool or was loaded', () => {
    const viaTool = event({ toolCalls: [call('Skill', { skill: 'review' })], skillInvocations: ['review'] });
    expect(feedRows(viaTool, SESSION)).toEqual([{ action: 'Skill', detail: 'review', timestamp: 50 }]);
    expect(feedRows(event({ skillInvocations: ['review'] }), SESSION)).toEqual([{ action: 'Skill', detail: 'review', timestamp: 100 }]);
  });

  test('a failed tool gets a row, a user rejection does not', () => {
    expect(feedRows(event({ toolError: 'minor', errorText: 'boom' }), SESSION).map((r) => r.action)).toEqual(['Error']);
    expect(feedRows(event({ toolError: 'user', errorText: 'no' }), SESSION)).toEqual([]);
  });

  test('a user prompt is cut at 500 characters', () => {
    const [row] = feedRows(event({ kind: 'task', currentTask: 'x'.repeat(501) }), SESSION);
    expect(row).toEqual({ action: 'Prompt', detail: `${'x'.repeat(500)}…`, timestamp: 100 });
  });

  test('resume hints and subagent prompts stay out of the feed', () => {
    const prompt = { kind: 'task', currentTask: 'go' } as const;
    expect(feedRows(event({ ...prompt, isResumeHint: true }), SESSION)).toEqual([]);
    expect(feedRows(event(prompt), { isSubagent: true })).toEqual([]);
  });

  test('a reply is cut at 300 characters and only shows when the turn ends', () => {
    const reply = 'y'.repeat(301);
    expect(feedRows(event({ isTurnEnd: true, lastMessage: reply }), SESSION)[0]?.detail).toBe(`${'y'.repeat(300)}…`);
    expect(feedRows(event({ lastMessage: reply }), SESSION)).toEqual([]);
  });

  test('a compaction is numbered', () => {
    expect(feedRows(event({ isCompaction: true }), SESSION)[0]?.detail).toBe('context compacted (#1)');
  });
});
