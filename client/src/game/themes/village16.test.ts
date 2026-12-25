import { describe, expect, test } from 'bun:test';
import { ACTION_COL, SHEET_COLS, charFrame, critterFrame } from './village16';
import { avatarCrop } from '../../components/HeroAvatar';
import type { AgentState, HeroColor } from '../../types/agent';

describe('charFrame', () => {
  const trim = (color: HeroColor) => ({ role: 'scribe', color, outfit: 'trim' }) as const;

  test('walks the color blocks of the 4-row, 14-column sheet', () => {
    expect(charFrame(trim('blue'), 0, 0)).toBe(0);
    expect(charFrame(trim('yellow'), 0, 0)).toBe(4 * SHEET_COLS);
    expect(charFrame(trim('green'), 3, 3)).toBe((7 * 4 + 3) * SHEET_COLS + 3);
    expect(charFrame(trim('blue'), 0, ACTION_COL.guard + 1)).toBe(13);
  });

  test('full-outfit blocks follow the trim blocks', () => {
    expect(charFrame({ ...trim('blue'), outfit: 'full' }, 0, 0)).toBe(8 * 4 * SHEET_COLS);
    expect(charFrame({ ...trim('green'), outfit: 'full' }, 1, 2)).toBe((15 * 4 + 1) * SHEET_COLS + 2);
  });

  test('the king has a single color block whatever color is asked', () => {
    expect(charFrame({ role: 'king', color: 'green', outfit: 'full' }, 2, 1)).toBe(2 * SHEET_COLS + 1);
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

  test('a session shows the face of its full-outfit block', () => {
    expect(avatarCrop(agent({}))).toMatchObject({ sheetW: 224, sheetH: 2048, x: 0, y: (8 + 2) * 128 + 8 });
    expect(avatarCrop(agent({ agentSetting: 'tester' })).url).toEndWith('/chars/blacksmith.png');
  });

  test('a worker shows the face of its trim block', () => {
    expect(avatarCrop(agent({ id: 'agent-1', isSubagent: true, depth: 1, subagentType: 'reviewer' })))
      .toMatchObject({ sheetH: 2048, y: 2 * 128 + 8 });
  });

  test('a critter shows its row of the critter sheet', () => {
    expect(avatarCrop(agent({ id: 'agent-1', isSubagent: true, depth: 1, subagentType: 'Explore' })))
      .toMatchObject({ sheetW: 32, sheetH: 80, x: 0, y: 16 });
  });
});
