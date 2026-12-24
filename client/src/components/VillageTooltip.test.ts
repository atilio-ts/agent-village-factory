import { describe, expect, test } from 'bun:test';
import { tooltipContent } from './VillageTooltip';
import type { AgentState } from '../types/agent';

const agent = (over: Partial<AgentState>): AgentState => ({
  id: 's', name: 'village', heroClass: 'warrior', heroColor: 'blue', status: 'active', currentActivity: 'editing',
  lastEvent: 0, source: 'claude', ...over,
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
    expect(tooltipContent(agent({ context: { used: 50_500, window: 200_000 } as AgentState['context'] })).context?.pct).toBe(25);
    expect(tooltipContent(agent({})).context).toBeNull();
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
