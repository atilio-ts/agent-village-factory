import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { HERO_COLORS } from '../../types/agent';
import type { HeroAction } from '../data/roles';
import { ACTION_STRIP, KING_IDLE, ROWS_PER_COLOR, SHEET_COLS, WALK_FRAMES, charFrame, critterFrame } from './village16';
import { avatarCrop } from '../../components/HeroAvatar';
import type { AgentState, HeroColor } from '../../types/agent';

describe('charFrame', () => {
  const trim = (color: HeroColor) => ({ role: 'writer', color, outfit: 'trim' }) as const;

  test('walks the color blocks of the 4-row, 16-column sheet', () => {
    expect(charFrame(trim('blue'), 0, 0)).toBe(0);
    expect(charFrame(trim('yellow'), 0, 0)).toBe(4 * SHEET_COLS);
    expect(charFrame(trim('green'), 3, 3)).toBe((7 * 4 + 3) * SHEET_COLS + 3);
    expect(charFrame(trim('blue'), 3, SHEET_COLS - 1)).toBe(4 * SHEET_COLS - 1);
  });

  test('full-outfit blocks follow the trim blocks', () => {
    expect(charFrame({ ...trim('blue'), outfit: 'full' }, 0, 0)).toBe(8 * 4 * SHEET_COLS);
    expect(charFrame({ ...trim('green'), outfit: 'full' }, 1, 2)).toBe((15 * 4 + 1) * SHEET_COLS + 2);
  });

  test('the king has a single color block whatever color is asked', () => {
    expect(charFrame({ role: 'king', color: 'green', outfit: 'full' }, 2, 1)).toBe(2 * SHEET_COLS + 1);
  });
});

describe('ACTION_STRIP', () => {
  test('every strip sits beside the walk, inside one color block, and no two share a cell', () => {
    const used = new Set<string>();
    for (const [action, { row, col, frames }] of Object.entries({ ...ACTION_STRIP, 'king-idle': KING_IDLE })) {
      expect(row, action).toBeGreaterThanOrEqual(0);
      expect(row, action).toBeLessThan(ROWS_PER_COLOR);
      expect(col, action).toBeGreaterThanOrEqual(WALK_FRAMES);
      expect(col + frames, action).toBeLessThanOrEqual(SHEET_COLS);
      expect(frames, action).toBeGreaterThanOrEqual(2);
      for (let k = 0; k < frames; k++) {
        const cell = `${row}:${col + k}`;
        expect(used.has(cell), `${action} ${cell}`).toBe(false);
        used.add(cell);
      }
    }
  });
});

describe('art script tables', () => {
  const script = readFileSync(new URL('../../../../tools/art/people.py', import.meta.url), 'utf8');

  test('people.py draws every strip in the cells ACTION_STRIP plays', () => {
    const block = script.slice(script.indexOf('STRIPS = {'), script.indexOf('}', script.indexOf('STRIPS = {')));
    const strips = Object.fromEntries([...block.matchAll(/'([\w-]+)': \((\d+), (\d+), (\d+)\)/g)]
      .map(([, name, row, col, frames]) => [name, { row: Number(row), col: Number(col), frames: Number(frames) }]));
    const client = Object.fromEntries(Object.entries(ACTION_STRIP).map(([name, { row, col, frames }]) => [name, { row, col, frames }]));
    expect(strips).toEqual(client);
  });

  test('people.py draws the king idle in the cells KING_IDLE plays', () => {
    const [, row, col, frames] = /KING_IDLE = \((\d+), (\d+), (\d+)\)/.exec(script) ?? [];
    expect({ row: Number(row), col: Number(col), frames: Number(frames) })
      .toEqual({ row: KING_IDLE.row, col: KING_IDLE.col, frames: KING_IDLE.frames });
    expect(KING_IDLE.fps).toBeGreaterThan(0);
  });

  test('people.py paints the color blocks in the client color order', () => {
    const block = script.slice(script.indexOf('HERO_COLORS = {'), script.indexOf('}', script.indexOf('HERO_COLORS = {')));
    expect([...block.matchAll(/'(\w+)': \[/g)].map((m) => m[1])).toEqual([...HERO_COLORS]);
  });
});

describe('every action has its strip', () => {
  test('each HeroAction plays a strip; the knight has one per side; the notice is pinned facing away', () => {
    const actions: HeroAction[] = ['hammer', 'saw', 'stir', 'cast', 'gaze', 'slash', 'write', 'pin'];
    for (const action of actions) {
      const keys = action === 'slash' ? ['slash-right', 'slash-left'] : [action];
      for (const key of keys) expect(Object.keys(ACTION_STRIP), key).toContain(key);
    }
    expect(ACTION_STRIP.pin.dir).toBe('up');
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
    id: 's', name: 's', heroColor: 'red', status: 'active', currentActivity: 'idle',
    lastEvent: 0, source: 'claude', ...over,
  } as AgentState);

  test('a session shows the face of its full-outfit block', () => {
    expect(avatarCrop(agent({}))).toMatchObject({ sheetW: 256, sheetH: 2048, x: 0, y: (8 + 2) * 128 + 8 });
    expect(avatarCrop(agent({ agentSetting: 'tester' })).url).toEndWith('/chars/alchemist.png');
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
