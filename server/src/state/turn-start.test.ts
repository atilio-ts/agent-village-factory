import { describe, test, expect } from 'bun:test';
import { AgentStateManager } from './agent-state-manager';
import { parseJsonlLine } from '../parsers/session-parser';

const T0 = Date.parse('2026-12-25T10:00:00.000Z');
const at = (s: number) => new Date(T0 + s * 1000).toISOString();
const base = { sessionId: 'sess-turn', cwd: '/p/village' };

const prompt = (s: number, content: unknown = 'fix the tooltip') =>
  JSON.stringify({ ...base, type: 'user', timestamp: at(s), message: { role: 'user', content } });
const assistant = (s: number) =>
  JSON.stringify({ ...base, type: 'assistant', timestamp: at(s), message: { role: 'assistant', content: [{ type: 'tool_use', id: 'tu1', name: 'Read', input: { file_path: '/p/village/a.ts' } }] } });

function feed(mgr: AgentStateManager, ...lines: string[]) {
  for (const line of lines) {
    const ev = parseJsonlLine(line);
    if (ev !== null) mgr.processEvent(ev);
  }
  return mgr.getAgent('sess-turn');
}

describe('turnStart', () => {
  test('an agent created by a typed prompt starts its turn at that line', () => {
    expect(feed(new AgentStateManager(), prompt(0))?.turnStart).toBe(T0);
  });

  test('an agent first seen through the assistant has no turn start yet', () => {
    expect(feed(new AgentStateManager(), assistant(0))?.turnStart).toBeUndefined();
  });

  test('only lines the user typed move it', () => {
    const mgr = new AgentStateManager();
    feed(mgr, prompt(0), assistant(5));
    const agent = feed(mgr,
      prompt(10, [{ type: 'tool_result', tool_use_id: 'tu1', content: 'ok' }]),
      JSON.stringify({ ...base, type: 'user', isMeta: true, timestamp: at(20), message: { role: 'user', content: 'Caveat: local command output' } }),
      JSON.stringify({ ...base, type: 'user', isCompactSummary: true, timestamp: at(30), message: { role: 'user', content: 'Summary of the conversation' } }),
      prompt(40, '<task-notification>\n<task-id>a1</task-id>\n<tool-use-id>toolu_01X</tool-use-id>\n<status>completed</status>\n<result>done</result>\n</task-notification>'),
      JSON.stringify({ type: 'last-prompt', lastPrompt: 'old prompt', sessionId: 'sess-turn' }),
    );
    expect(agent?.turnStart).toBe(T0);
  });

  test('a resume hint neither creates an agent nor resets the turn to its zero timestamp', () => {
    const mgr = new AgentStateManager();
    const hint = JSON.stringify({ type: 'last-prompt', lastPrompt: 'old prompt', sessionId: 'sess-turn' });
    expect(feed(mgr, hint)).toBeUndefined();
    feed(mgr, prompt(0));
    const agent = feed(mgr, hint);
    expect(agent?.turnStart).toBe(T0);
    expect(agent?.currentTask).toBe('old prompt');
  });

  test('the next typed prompt, as a string or as text blocks, moves it', () => {
    const mgr = new AgentStateManager();
    feed(mgr, prompt(0), assistant(5));
    expect(feed(mgr, prompt(60, 'and now the detail panel'))?.turnStart).toBe(T0 + 60_000);
    expect(feed(mgr, prompt(90, [{ type: 'text', text: 'one more' }]))?.turnStart).toBe(T0 + 90_000);
  });

  test('an agent created by a prompt with an unreadable timestamp has no turn start', () => {
    const bad = JSON.stringify({ ...base, type: 'user', timestamp: 'garbage', message: { role: 'user', content: 'first' } });
    expect(feed(new AgentStateManager(), bad)?.turnStart).toBeUndefined();
  });

  test('a prompt with an unreadable timestamp leaves the turn start alone', () => {
    const mgr = new AgentStateManager();
    feed(mgr, prompt(0));
    const bad = JSON.stringify({ ...base, type: 'user', timestamp: 'garbage', message: { role: 'user', content: 'later' } });
    expect(feed(mgr, bad)?.turnStart).toBe(T0);
  });
});
