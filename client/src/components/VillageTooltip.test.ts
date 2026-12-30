import { describe, expect, test } from 'bun:test';
import { elapsed, isTicking, tooltipContent } from './VillageTooltip';
import type { AgentState } from '../types/agent';

const agent = (over: Partial<AgentState>): AgentState => ({
  id: 's', name: 'village', heroColor: 'blue', status: 'active', currentActivity: 'editing',
  lastEvent: 0, source: 'claude', tokenUsage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, ...over,
} as AgentState);

describe('tooltipContent', () => {
  test('shows the file being edited by name only', () => {
    expect(tooltipContent(agent({ currentFile: '/repo/src/game/VillageScene.ts' })).tool).toBe('editing · VillageScene.ts');
  });

  test('shows the status instead of the tool while the agent is not working', () => {
    expect(tooltipContent(agent({ status: 'waiting', currentCommand: 'bun test' })).tool).toBe('waiting');
  });

  test('clips long tasks to one line', () => {
    const task = tooltipContent(agent({ currentTask: 'a\n'.repeat(80) })).task!;
    expect(task.length).toBeLessThanOrEqual(90);
    expect(task.endsWith('…')).toBe(true);
  });

  test('context shows a rounded percentage only when the window is known', () => {
    expect(tooltipContent(agent({ context: { used: 50_500, window: 200_000 } as AgentState['context'] })).usage?.context?.pct).toBe(25);
    expect(tooltipContent(agent({})).usage).toBeNull();
  });

  test('usage shows the tokens in context, not the session total, and never a cost', () => {
    const usage = tooltipContent(agent({
      tokenUsage: { input: 1_000, output: 4_000, cacheRead: 38_000, cacheWrite: 2_000 },
      context: { used: 124_000, window: 200_000 } as AgentState['context'],
    })).usage;
    expect(usage?.tokens).toBe('124.0k tok');
    expect(usage?.context?.pct).toBe(62);
    expect(JSON.stringify(usage)).not.toContain('$');
  });

  test('usage sums every token kind while the context is unknown', () => {
    const usage = tooltipContent(agent({ tokenUsage: { input: 1_000, output: 4_000, cacheRead: 38_000, cacheWrite: 2_000 } })).usage;
    expect(usage).toEqual({ tokens: '45.0k tok', context: null });
  });

  test('role sits apart from the name and the model is gone', () => {
    const c = tooltipContent(agent({ name: 'tester', isSubagent: true, subagentType: 'tester', model: 'claude-opus-4-7' }));
    expect(c.role).toBe('tester');
    expect(JSON.stringify(c)).not.toContain('OPUS');
  });

  test('a session shows the agent it runs as, and no role without one', () => {
    expect(tooltipContent(agent({ agentSetting: 'reviewer' })).role).toBe('reviewer');
    expect(tooltipContent(agent({})).role).toBeNull();
  });
});

describe('turn time', () => {
  const t0 = 1_000_000;

  test('follows the tool line, minutes since the last prompt', () => {
    const c = tooltipContent(agent({ currentFile: '/a/App.tsx', turnStart: t0 }), [], t0 + 7 * 60_000 + 30_000);
    expect(c.tool).toBe('editing · App.tsx · 7m');
  });

  test('also follows a pending permission', () => {
    const c = tooltipContent(agent({ turnStart: t0, permission: { since: t0, message: 'use Bash' } }), [], t0 + 42_000);
    expect(c.tool).toBe('needs permission · use Bash · 42s');
  });

  test('is dropped once the agent rests', () => {
    expect(tooltipContent(agent({ status: 'idle', turnStart: t0 }), [], t0 + 185 * 60_000).tool).toBe('idle');
    expect(tooltipContent(agent({ status: 'waiting', turnStart: t0 }), [], t0 + 12 * 60_000).tool).toBe('waiting');
    expect(tooltipContent(agent({ status: 'completed', turnStart: t0 }), [], t0 + 60_000).tool).toBe('completed');
  });

  test.each(['idle', 'waiting', 'completed'] as const)('the tool line of a %s agent does not end in a time', (status) => {
    const tool = tooltipContent(agent({ status, turnStart: t0, permission: { since: t0, message: 'use Bash' } }), [], t0 + 42_000).tool;
    expect(tool).not.toMatch(/· \d+[smh]/);
  });

  test('an active agent shows it', () => {
    expect(tooltipContent(agent({ turnStart: t0 }), [], t0 + 42_000).tool).toMatch(/· 42s$/);
  });

  test('is left out before the first prompt', () => {
    expect(tooltipContent(agent({}), [], t0).tool).toBe('editing');
  });

  test('formats seconds, minutes and hours and never goes negative', () => {
    expect(elapsed(t0, t0 - 5_000)).toBe('0s');
    expect(elapsed(t0, t0 + 59_000)).toBe('59s');
    expect(elapsed(t0, t0 + 65 * 60_000)).toBe('1h 5m');
  });
});

describe('permission prompt', () => {
  test('replaces the tool line while the session waits for approval', () => {
    const c = tooltipContent(agent({ currentFile: '/a.ts', permission: { since: 1, message: 'Claude needs your permission to use Bash' } }));
    expect(c.tool).toBe('needs permission · Claude needs your permission to use Bash');
  });
});

describe('session label', () => {
  const s1 = agent({ id: 'aaaa1111', cwd: '/p/village', gitBranch: 'main' });
  const s2 = agent({ id: 'bbbb2222', cwd: '/p/village/', gitBranch: 'main' });

  test('a lone session without a title shows only the project', () => {
    expect(tooltipContent(s1, [s1]).name).toBe('village');
  });

  test('the title wins whenever there is one', () => {
    const t = { ...s1, title: 'Etapa 5' };
    expect(tooltipContent(t, [t]).name).toBe('village · Etapa 5');
  });

  test('sessions of one project fall back to a branch no sibling shares, then to the id', () => {
    expect(tooltipContent(s1, [s1, s2]).name).toBe('village · #aaaa');
    const f = { ...s2, gitBranch: 'feature/x' };
    expect(tooltipContent(f, [s1, f]).name).toBe('village · feature/x');
  });

  test('subagents keep their own name', () => {
    const w = agent({ id: 'agent-w', name: 'tester', isSubagent: true, cwd: '/p/village', title: 'Parent' });
    expect(tooltipContent(w, [s1, w]).name).toBe('tester');
  });
});

describe('isTicking', () => {
  test('only an active agent with a turn start ticks', () => {
    expect(isTicking(agent({ status: 'active', turnStart: 1 }))).toBe(true);
    expect(isTicking(agent({ status: 'active', turnStart: undefined }))).toBe(false);
    expect(isTicking(agent({ status: 'waiting', turnStart: 1 }))).toBe(false);
    expect(isTicking(undefined)).toBe(false);
  });
});
