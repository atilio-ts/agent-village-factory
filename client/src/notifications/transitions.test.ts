import { describe, it, expect } from 'bun:test';
import type { AgentState } from '../types/agent';
import { awaitsSubagent, computeAlerts, type AgentSnapshot } from './transitions';

function makeAgent(over: Partial<AgentState> = {}): AgentState {
  return {
    id: 'sess-1',
    name: 'hero',
    heroColor: 'blue',
    status: 'active',
    currentActivity: 'idle',
    tokenUsage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    sessionStart: 0,
    errors: [],
    filesModified: [],
    lastEvent: 0,
    cwd: '/tmp',
    configDir: '~/.claude',
    source: 'claude',
    ...over,
  };
}

function snap(agents: AgentState[]): Map<string, AgentSnapshot> {
  return computeAlerts(new Map(), agents).next;
}

describe('computeAlerts', () => {
  it('does not alert on first sight (baseline seeding)', () => {
    const { alerts, next } = computeAlerts(new Map(), [makeAgent({ status: 'waiting' })]);
    expect(alerts).toEqual([]);
    expect(next.size).toBe(1);
  });

  it('alerts when an agent enters waiting', () => {
    const prev = snap([makeAgent({ status: 'active' })]);
    const { alerts } = computeAlerts(prev, [makeAgent({ status: 'waiting' })]);
    expect(alerts).toEqual([{ agentId: 'sess-1', name: 'hero', category: 'waiting' }]);
  });

  it('does not alert when the user stopped the turn, but does on the next turn end', () => {
    const stopped = makeAgent({ status: 'waiting', interrupted: true });
    expect(computeAlerts(snap([makeAgent()]), [stopped]).alerts).toEqual([]);
    const resumed = snap([makeAgent({ status: 'active', interrupted: true })]);
    expect(computeAlerts(resumed, [makeAgent({ status: 'waiting' })]).alerts).toHaveLength(1);
  });

  it('does not alert when a finished session is reopened and waits', () => {
    const prev = snap([makeAgent({ status: 'completed' })]);
    expect(computeAlerts(prev, [makeAgent({ status: 'waiting' })]).alerts).toEqual([]);
    expect(computeAlerts(prev, [makeAgent({ status: 'waiting', lastEvent: 1 })]).alerts).toHaveLength(1);
  });

  it('does NOT alert on a mid-turn error (lastErrorAt advancing without turn-end)', () => {
    const prev = snap([makeAgent({ status: 'active', lastErrorAt: undefined })]);
    const { alerts } = computeAlerts(prev, [makeAgent({ status: 'active', lastErrorAt: 123 })]);
    expect(alerts).toEqual([]);
  });

  it('emits a waiting transition even when an error happened in the same turn', () => {
    const prev = snap([makeAgent({ status: 'active', lastErrorAt: 1 })]);
    const { alerts } = computeAlerts(prev, [makeAgent({ status: 'waiting', lastErrorAt: 2 })]);
    // Category is 'waiting' here; the hook reclassifies to 'error' at fire time
    // based on lastErrorAt recency.
    expect(alerts[0]?.category).toBe('waiting');
  });

  it('alerts once when a permission prompt appears', () => {
    const prev = snap([makeAgent()]);
    const p = { since: 1, message: 'm' };
    const r = computeAlerts(prev, [makeAgent({ permission: p })]);
    expect(r.alerts).toEqual([{ agentId: 'sess-1', name: 'hero', category: 'permission' }]);
    expect(computeAlerts(r.next, [makeAgent({ permission: p })]).alerts).toEqual([]);
    expect(computeAlerts(prev, [makeAgent({ status: 'waiting', permission: p })]).alerts.map((a) => a.category)).toEqual(['waiting']);
  });

  it('does not re-alert while status stays waiting', () => {
    const prev = snap([makeAgent({ status: 'waiting' })]);
    const { alerts } = computeAlerts(prev, [makeAgent({ status: 'waiting' })]);
    expect(alerts).toEqual([]);
  });

  it('suppresses alerts for subagents (agent- prefix)', () => {
    const prev = snap([makeAgent({ id: 'agent-explore-abcdef0123456789', status: 'active' })]);
    const { alerts } = computeAlerts(prev, [
      makeAgent({ id: 'agent-explore-abcdef0123456789', status: 'waiting' }),
    ]);
    expect(alerts).toEqual([]);
  });

  it('suppresses alerts for agents flagged isSubagent', () => {
    const prev = snap([makeAgent({ id: 'sub', isSubagent: true, status: 'active' })]);
    const { alerts } = computeAlerts(prev, [makeAgent({ id: 'sub', isSubagent: true, status: 'waiting' })]);
    expect(alerts).toEqual([]);
  });

  it('drops removed agents from the next snapshot map', () => {
    const prev = snap([makeAgent({ id: 'a' }), makeAgent({ id: 'b' })]);
    const { next } = computeAlerts(prev, [makeAgent({ id: 'a' })]);
    expect(next.has('a')).toBe(true);
    expect(next.has('b')).toBe(false);
  });

  it('re-alerts after leaving and re-entering waiting', () => {
    let prev = snap([makeAgent({ status: 'active' })]);
    let r = computeAlerts(prev, [makeAgent({ status: 'waiting' })]);
    expect(r.alerts).toHaveLength(1);
    prev = r.next;
    r = computeAlerts(prev, [makeAgent({ status: 'active' })]); // back to work
    expect(r.alerts).toHaveLength(0);
    prev = r.next;
    r = computeAlerts(prev, [makeAgent({ status: 'waiting' })]); // waiting again
    expect(r.alerts).toHaveLength(1);
  });
});

describe('awaitsSubagent', () => {
  const session = makeAgent({ status: 'waiting' });
  const child = (over: Partial<AgentState>) => makeAgent({ id: 'agent-1', isSubagent: true, parentId: 'sess-1', ...over });

  it('holds the alert only while a subagent of that session works', () => {
    expect(awaitsSubagent(session, [session, child({})])).toBe(true);
    expect(awaitsSubagent(session, [session, child({ status: 'completed' })])).toBe(false);
    expect(awaitsSubagent(session, [session, child({ parentId: 'other' })])).toBe(false);
  });

  it('never holds a question to the user', () => {
    expect(awaitsSubagent({ ...session, needsAnswer: true }, [child({})])).toBe(false);
  });
});
