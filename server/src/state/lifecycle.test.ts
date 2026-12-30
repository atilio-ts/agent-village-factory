import { describe, test, expect } from 'bun:test';
import { AgentStateManager } from './agent-state-manager';
import type { ParsedEvent } from '../parsers/session-parser';

const MIN = 60_000;

function ev(overrides: Partial<ParsedEvent> = {}): ParsedEvent {
  return {
    sessionId: 'sess-1',
    slug: 'a-slug',
    timestamp: Date.now(),
    activity: 'reading',
    toolCalls: [{ id: 'tc-1', name: 'Read', timestamp: Date.now(), input: {} }],
    file: '/foo.ts',
    command: undefined,
    cwd: '/project',
    ...overrides,
  };
}

const turnEnd = (extra: Partial<ParsedEvent> = {}) =>
  ev({ isTurnEnd: true, activity: 'thinking', toolCalls: [], file: undefined, ...extra });

function oracle(live: string[]) {
  return { hasAnyLive: () => live.length > 0, isLive: (id: string) => live.includes(id) };
}

function mgrWith(live: string[]) {
  return new AgentStateManager({ livenessOracle: oracle(live) });
}

function ageBy(mgr: AgentStateManager, id: string, ms: number) {
  mgr.getAgent(id)!.lastEvent -= ms;
}

describe('session waiting with a live pid', () => {
  test('stays waiting past the idle threshold', () => {
    const mgr = mgrWith(['sess-1']);
    mgr.processEvent(ev());
    mgr.processEvent(turnEnd());
    ageBy(mgr, 'sess-1', 20 * MIN);
    mgr.refreshAll();
    expect(mgr.getAgent('sess-1')!.status).toBe('waiting');
  });

  test('stays waiting past the completed threshold', () => {
    const mgr = mgrWith(['sess-1']);
    mgr.processEvent(ev());
    mgr.processEvent(turnEnd());
    ageBy(mgr, 'sess-1', 3 * 60 * MIN);
    mgr.refreshAll();
    expect(mgr.getAgent('sess-1')!.status).toBe('waiting');
  });

  test('goes completed when the pid dies', () => {
    let live = ['sess-1', 'anchor'];
    const mgr = new AgentStateManager({ livenessOracle: { hasAnyLive: () => live.length > 0, isLive: (id) => live.includes(id) } });
    mgr.processEvent(ev());
    mgr.processEvent(turnEnd());
    live = ['anchor'];
    mgr.refreshAll();
    expect(mgr.getAgent('sess-1')!.status).toBe('completed');
  });
});

describe('turn that ended long ago', () => {
  const old = () => turnEnd({ timestamp: Date.now() - 2 * 60 * MIN });

  test('with a live pid the session is waiting, also when the server just started', () => {
    const mgr = mgrWith(['sess-1']);
    mgr.processEvent(ev({ timestamp: Date.now() - 3 * 60 * MIN }));
    mgr.processEvent(old());
    expect(mgr.getAgent('sess-1')!.status).toBe('waiting');
    expect(mgr.refreshAll()).toEqual([]);
    expect(mgrWith(['sess-1']).processEvent(old())!.agent.status).toBe('waiting');
  });

  test('without pid data the session is not brought back', () => {
    expect(new AgentStateManager().processEvent(old())!.agent.status).toBe('completed');
  });

  test('goes back to waiting when its pid is missed by one scan', () => {
    let live = ['sess-1', 'anchor'];
    const mgr = new AgentStateManager({ livenessOracle: { hasAnyLive: () => live.length > 0, isLive: (id) => live.includes(id) } });
    mgr.processEvent(ev());
    mgr.processEvent(turnEnd());
    live = ['anchor'];
    mgr.refreshAll();
    live = ['sess-1', 'anchor'];
    mgr.refreshAll();
    expect(mgr.getAgent('sess-1')!.status).toBe('waiting');
  });
});

describe('pending permission', () => {
  test('is dropped when the pid dies', () => {
    let live = ['sess-1', 'anchor'];
    const mgr = new AgentStateManager({ livenessOracle: { hasAnyLive: () => live.length > 0, isLive: (id) => live.includes(id) } });
    mgr.processEvent(ev());
    mgr.markPermission('sess-1', 'May I?', Date.now());
    live = ['anchor'];
    mgr.refreshAll();
    expect(mgr.getAgent('sess-1')!.status).toBe('completed');
    expect(mgr.getAgent('sess-1')!.permission).toBeUndefined();
  });
});

describe('session without pid data', () => {
  test('waiting becomes completed 30 min after its last event', () => {
    const mgr = new AgentStateManager();
    mgr.processEvent(ev());
    mgr.processEvent(turnEnd());
    ageBy(mgr, 'sess-1', 31 * MIN);
    mgr.refreshAll();
    expect(mgr.getAgent('sess-1')!.status).toBe('completed');
  });
});

describe('idle session with a live pid', () => {
  test('never becomes completed by time', () => {
    const mgr = mgrWith(['sess-1']);
    mgr.processEvent(ev());
    ageBy(mgr, 'sess-1', 3 * 60 * MIN);
    mgr.refreshAll();
    expect(mgr.getAgent('sess-1')!.status).toBe('idle');
  });

  test('is created idle, not completed, from an old log', () => {
    const mgr = mgrWith(['sess-1']);
    const r = mgr.processEvent(ev({ timestamp: Date.now() - 2 * 60 * MIN }))!;
    expect(r.agent.status).toBe('idle');
  });
});

describe('completedAt', () => {
  test('is set when the pid dies and kept on later passes', () => {
    let live = ['sess-1', 'anchor'];
    const mgr = new AgentStateManager({ livenessOracle: { hasAnyLive: () => live.length > 0, isLive: (id) => live.includes(id) } });
    mgr.processEvent(ev());
    expect(mgr.getAgent('sess-1')!.completedAt).toBeUndefined();
    live = ['anchor'];
    const before = Date.now();
    mgr.refreshAll();
    const at = mgr.getAgent('sess-1')!.completedAt!;
    expect(at).toBeGreaterThanOrEqual(before);
    mgr.refreshAll();
    expect(mgr.getAgent('sess-1')!.completedAt).toBe(at);
  });

  test('is removed when the agent is active again', () => {
    const mgr = new AgentStateManager();
    mgr.processEvent(ev({ timestamp: Date.now() - 60 * MIN }));
    expect(mgr.getAgent('sess-1')!.completedAt).toBeDefined();
    mgr.processEvent(ev({ timestamp: Date.now() + 1 }));
    expect(mgr.getAgent('sess-1')!.status).toBe('active');
    expect(mgr.getAgent('sess-1')!.completedAt).toBeUndefined();
  });

  test('a completed agent first seen from an old log is dated by its last event', () => {
    const mgr = new AgentStateManager();
    const ts = Date.now() - 60 * MIN;
    const r = mgr.processEvent(ev({ timestamp: ts }))!;
    expect(r.agent.status).toBe('completed');
    expect(r.agent.completedAt).toBe(ts);
  });
});

describe('subagent lifecycle', () => {
  const child = (extra: Partial<ParsedEvent> = {}) => ev({ sessionId: 'agent-abc', timestamp: Date.now() - 1000, kind: 'tool', ...extra });
  const meta = { isSubagent: true, parentId: 'sess-1', spawnToolUseId: 'toolu_F' };
  const launch = (mgr: AgentStateManager) => {
    mgr.processEvent(ev());
    mgr.processEvent(ev({ toolCalls: [{ id: 'toolu_F', name: 'Agent', timestamp: Date.now(), input: {} }], activity: 'delegating', file: undefined }));
  };
  const result = (extra: Record<string, unknown>) =>
    ev({ kind: 'telemetry', toolCalls: [], timestamp: Date.now(), toolResults: [{ toolUseId: 'toolu_F', chars: 100, ...extra }] });

  test('a foreground Agent result completes the child', () => {
    const mgr = new AgentStateManager();
    launch(mgr);
    mgr.processEvent(child(), meta);
    expect(mgr.getAgent('agent-abc')!.status).toBe('active');
    mgr.processEvent(result({}));
    expect(mgr.getAgent('agent-abc')).toMatchObject({ status: 'completed', busy: false });
    expect(mgr.getAgent('agent-abc')!.completedAt).toBeDefined();
  });

  test('a failed foreground Agent result completes the child too', () => {
    const mgr = new AgentStateManager();
    launch(mgr);
    mgr.processEvent(child(), meta);
    const r = mgr.processEvent({ ...result({ isError: true }), kind: 'tool', activity: 'debugging', toolError: 'minor' })!;
    expect(r.alsoChanged.map((a) => a.id)).toEqual(['agent-abc']);
    expect(mgr.getAgent('agent-abc')).toMatchObject({ status: 'completed', busy: false });
  });

  test('a background launch acknowledgement does not stop the child', () => {
    const mgr = new AgentStateManager();
    launch(mgr);
    mgr.processEvent(child(), meta);
    mgr.processEvent(result({ launchAck: true }));
    expect(mgr.getAgent('agent-abc')!.status).toBe('active');
  });

  test('a foreground result read before the child is discovered still completes it', () => {
    const mgr = new AgentStateManager();
    launch(mgr);
    mgr.processEvent(result({}));
    mgr.processEvent(child({ timestamp: Date.now() - 1000 }), meta);
    expect(mgr.getAgent('agent-abc')!.status).toBe('completed');
  });

  test('a subagent turn end does not make it waiting', () => {
    const mgr = new AgentStateManager();
    launch(mgr);
    mgr.processEvent(child(), meta);
    mgr.processEvent(turnEnd({ sessionId: 'agent-abc', timestamp: Date.now() }), meta);
    expect(mgr.getAgent('agent-abc')).toMatchObject({ status: 'active', busy: false });
  });

  test('a parent replaying an old result does not date the completion to now', () => {
    const mgr = new AgentStateManager();
    launch(mgr);
    const old = Date.now() - 10 * MIN;
    mgr.processEvent(child({ timestamp: old - 1000 }), meta);
    mgr.processEvent({ ...result({}), timestamp: old });
    expect(mgr.getAgent('agent-abc')!.status).toBe('completed');
    expect(mgr.getAgent('agent-abc')!.completedAt).toBeLessThanOrEqual(old);
  });

  test('a result of an Agent launched with run_in_background never stops the child', () => {
    const mgr = new AgentStateManager();
    mgr.processEvent(ev());
    mgr.processEvent(ev({ toolCalls: [{ id: 'toolu_F', name: 'Agent', timestamp: Date.now(), input: { run_in_background: true } }], file: undefined }));
    mgr.processEvent(child(), meta);
    mgr.processEvent(result({}));
    expect(mgr.getAgent('agent-abc')!.status).toBe('active');
  });

  test('an error result with no child yet does not park a stop for the spawn', () => {
    const mgr = new AgentStateManager();
    launch(mgr);
    mgr.processEvent(result({ isError: true }));
    mgr.processEvent(child(), meta);
    expect(mgr.getAgent('agent-abc')!.status).toBe('active');
  });

  test('an empty result with no child yet does not park a stop for the spawn', () => {
    const mgr = new AgentStateManager();
    launch(mgr);
    mgr.processEvent(result({ chars: 0 }));
    mgr.processEvent(child(), meta);
    expect(mgr.getAgent('agent-abc')!.status).toBe('active');
  });

  test('a freshly created subagent is busy, so its worker animates', () => {
    const mgr = new AgentStateManager();
    launch(mgr);
    mgr.processEvent(child(), meta);
    expect(mgr.getAgent('agent-abc')!.busy).toBe(true);
  });
});

describe('cleanupStaleAgents', () => {
  test('measures the two hours from completedAt, not from the last event', () => {
    const mgr = new AgentStateManager();
    mgr.processEvent(ev({ timestamp: Date.now() - 5 * 60 * MIN }));
    expect(mgr.getAgent('sess-1')!.status).toBe('completed');
    mgr.getAgent('sess-1')!.completedAt = Date.now() - 10 * MIN;
    expect(mgr.cleanupStaleAgents(120 * MIN, 0)).toEqual([]);
    mgr.getAgent('sess-1')!.completedAt = Date.now() - 130 * MIN;
    expect(mgr.cleanupStaleAgents(120 * MIN, 0)).toEqual(['sess-1']);
  });
});
