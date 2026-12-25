import { describe, expect, test } from 'bun:test';
import { removeAgent, statusEntry, upsertAgent } from './useAgentState';
import type { AgentState } from '../types/agent';

const agent = (over: Partial<AgentState>): AgentState => ({
  id: 's', name: 'village', status: 'active', isSubagent: false, errors: [], ...over,
} as AgentState);

describe('statusEntry', () => {
  test('a session that starts waiting logs the first line of its last message', () => {
    const e = statusEntry(agent({}), agent({ status: 'waiting', lastMessage: '\nShall I commit?\nDetails…' }), 5);
    expect(e).toEqual({ agentId: 's', action: 'Waiting', detail: 'Shall I commit?', timestamp: 5 });
  });

  test('errors log the last error and completed sessions log Done', () => {
    expect(statusEntry(agent({}), agent({ status: 'error', errors: ['a', 'exit 1'] }), 1)?.detail).toBe('exit 1');
    expect(statusEntry(agent({}), agent({ status: 'completed' }), 1)?.action).toBe('Done');
  });

  test('a pending permission logs its message once', () => {
    const p = { since: 1, message: 'Claude needs your permission to use Bash' };
    expect(statusEntry(agent({}), agent({ permission: p }), 2)?.action).toBe('Permission');
    expect(statusEntry(agent({ permission: p }), agent({ permission: p }), 3)).toBeNull();
  });

  test('nothing for first sight, unchanged status, idle, or subagents', () => {
    expect(statusEntry(undefined, agent({ status: 'waiting' }), 1)).toBeNull();
    expect(statusEntry(agent({ status: 'waiting' }), agent({ status: 'waiting' }), 1)).toBeNull();
    expect(statusEntry(agent({}), agent({ status: 'idle' }), 1)).toBeNull();
    expect(statusEntry(agent({ id: 'agent-x', isSubagent: true }), agent({ id: 'agent-x', isSubagent: true, status: 'waiting' }), 1)).toBeNull();
  });
});

describe('upsertAgent', () => {
  test('a re-announced agent replaces the old one in place', () => {
    const list = [agent({ id: 'a' }), agent({ id: 'b' }), agent({ id: 'c' })];
    const next = upsertAgent(list, agent({ id: 'b', status: 'waiting' }));
    expect(next.map((a) => [a.id, a.status])).toEqual([['a', 'active'], ['b', 'waiting'], ['c', 'active']]);
  });

  test('a new agent is appended', () => {
    expect(upsertAgent([agent({ id: 'a' })], agent({ id: 'b' })).map((a) => a.id)).toEqual(['a', 'b']);
  });
});

describe('removeAgent', () => {
  test('drops only the agent with that id', () => {
    const list = [agent({ id: 'a' }), agent({ id: 'b' })];
    expect(removeAgent(list, 'a').map((a) => a.id)).toEqual(['b']);
    expect(removeAgent(list, 'x')).toEqual(list);
  });
});
