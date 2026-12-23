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
