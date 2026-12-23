import { describe, expect, test } from 'bun:test';
import { ACTION_COL, SHEET_COLS, charFrame, critterFrame } from './village16';
import { avatarCrop } from '../../components/HeroAvatar';
import type { AgentState } from '../../types/agent';

describe('charFrame', () => {
  test('walks the color blocks of the 4-row, 14-column sheet', () => {
    expect(charFrame('knight', 'blue', 0, 0)).toBe(0);
    expect(charFrame('knight', 'yellow', 0, 0)).toBe(4 * SHEET_COLS);
    expect(charFrame('knight', 'green', 3, 3)).toBe((7 * 4 + 3) * SHEET_COLS + 3);
    expect(charFrame('knight', 'blue', 0, ACTION_COL.guard + 1)).toBe(13);
  });

  test('the king has a single color block whatever color is asked', () => {
    expect(charFrame('king', 'green', 2, 1)).toBe(2 * SHEET_COLS + 1);
  });
});

describe('critterFrame', () => {
  test('two frames per critter row', () => {
    expect(critterFrame('chicken', 0)).toBe(0);
    expect(critterFrame('cat', 1)).toBe(9);
  });
});

describe('avatarCrop', () => {
  const agent = (over: Partial<AgentState>): AgentState => ({
    id: 's', name: 's', heroClass: 'warrior', heroColor: 'red', status: 'active', currentActivity: 'idle',
    lastEvent: 0, source: 'claude', ...over,
  } as AgentState);

  test('a knight shows the face of its color block', () => {
    expect(avatarCrop(agent({}))).toMatchObject({ sheetW: 224, sheetH: 1024, x: 0, y: 2 * 128 + 8 });
  });

  test('a critter shows its row of the critter sheet', () => {
    expect(avatarCrop(agent({ id: 'agent-1', isSubagent: true, depth: 1, subagentType: 'Explore' })))
      .toMatchObject({ sheetW: 32, sheetH: 80, x: 0, y: 16 });
  });
});
