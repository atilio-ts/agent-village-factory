import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import type * as Phaser from 'phaser';
import { HERO_COLORS } from '../../types/agent';
import {
  ACTION_CELLS, ACTION_STEPS, BLOCK_COLS, PROFESSIONS, SHEET_COLS, STRIP_FRAMES, WALK_CELL, charFrame, charSheetPath, critterFrame, landsOnPixels, personFrame, personScale, rowsPerColor, snapToPixels, type Cell,
} from './village16';
import { avatarCrop } from '../../components/HeroAvatar';
import { actionFor, bodiesOf } from '../data/roles';
import type { AgentActivity, AgentState, HeroColor } from '../../types/agent';

describe('charFrame', () => {
  const trim = (color: HeroColor) => ({ role: 'writer', color, outfit: 'trim' }) as const;

  test('walks the color blocks of a sheet', () => {
    expect(charFrame(trim('blue'), WALK_CELL.down)).toBe(0);
    expect(charFrame(trim('yellow'), WALK_CELL.right, 1)).toBe(3 * SHEET_COLS + 5);
    expect(charFrame(trim('green'), [2, 4], 3)).toBe((7 * 3 + 2) * SHEET_COLS + 7);
  });

  test('full-outfit blocks stand to the right of the trim blocks', () => {
    expect(charFrame({ ...trim('blue'), outfit: 'full' }, [0, 0])).toBe(BLOCK_COLS);
  });

  test('a role with more trades has taller blocks', () => {
    expect([rowsPerColor('writer'), rowsPerColor('knight'), rowsPerColor('peasant')]).toEqual([3, 4, 5]);
    expect(charFrame({ role: 'peasant', color: 'yellow', outfit: 'trim' }, [0, 0])).toBe(5 * SHEET_COLS);
  });
});

describe('sheet cells', () => {
  test('no two strips of a role share a cell and all fit the sheet', () => {
    for (const role of PROFESSIONS) {
      const cells = [...Object.values(WALK_CELL), ...Object.values(ACTION_CELLS[role])];
      expect(new Set(cells.map(String)).size, role).toBe(cells.length);
      for (const [, col] of cells) expect([0, BLOCK_COLS - STRIP_FRAMES], role).toContain(col);
    }
  });

  test('every sheet has the size the client cuts and fits the textures of a phone', () => {
    for (const role of PROFESSIONS) {
      const { width, height } = personFrame(role);
      for (const body of bodiesOf(role)) {
        const png = readFileSync(new URL(`../../../public/${charSheetPath({ role, body })}`, import.meta.url));
        const size = [png.readUInt32BE(16), png.readUInt32BE(20)];
        expect(size, `${role} ${body}`).toEqual([SHEET_COLS * width, HERO_COLORS.length * rowsPerColor(role) * height]);
        expect(Math.max(...size), `${role} ${body}`).toBeLessThanOrEqual(4096);
      }
    }
  });

  test('a custom playing order shows every frame of its strip and no other', () => {
    for (const steps of Object.values(ACTION_STEPS)) expect([...new Set(steps)].sort()).toEqual([...Array(STRIP_FRAMES).keys()]);
  });

  test('every role has a strip for whatever it may do', () => {
    const activities: AgentActivity[] = ['thinking', 'editing', 'bash', 'reading', 'debugging', 'testing', 'delegating', 'external', 'git', 'idle'];
    for (const role of PROFESSIONS) {
      for (const outfit of ['full', 'trim'] as const) {
        for (const activity of activities) {
          const action = actionFor({ kind: 'person', role, body: 'man', color: 'blue', outfit }, activity);
          if (action === null) continue;
          const strips = action === 'slash' ? ['slash-right', 'slash-left'] : [action];
          for (const strip of strips) expect(Object.keys(ACTION_CELLS[role]), `${role} ${activity}`).toContain(strip);
        }
      }
    }
  });
});

describe('art script tables', () => {
  const script = readFileSync(new URL('../../../../tools/art/characters.py', import.meta.url), 'utf8');
  const cells = (text: string): Record<string, Cell> =>
    Object.fromEntries([...text.matchAll(/'([\w-]+)': \((\d+), (\d+)\)/g)].map(([, name, row, col]) => [name, [Number(row), Number(col)]]));

  test('characters.py draws every strip in the cells the client plays', () => {
    expect(cells(/WALK_CELLS = \{(.*)\}/.exec(script)![1]!)).toEqual(WALK_CELL as Record<string, Cell>);
    const block = /ACTION_CELLS = \{\n([\s\S]*?)\n\}/.exec(script)![1]!;
    const drawn = Object.fromEntries([...block.matchAll(/^    '(\w+)': \{(.*)\},$/gm)].map(([, role, body]) => [role, cells(body!)]));
    expect(drawn).toEqual(ACTION_CELLS as Record<string, Record<string, Cell>>);
  });

  test('characters.py paints the color blocks in the client color order', () => {
    const block = /RAMP = \{([\s\S]*?)\}\n/.exec(script)![1]!;
    expect([...block.matchAll(/'(\w+)': \[/g)].map((m) => m[1])).toEqual([...HERO_COLORS]);
  });
});

describe('landsOnPixels', () => {
  test('only where a stored pixel fills whole screen pixels', () => {
    expect([1.416, 2.832].map((zoom) => landsOnPixels(zoom))).toEqual([true, true]);
    expect([0.4, 1.127, 1.5, 2].map((zoom) => landsOnPixels(zoom))).toEqual([false, false, false, false]);
  });

  test('the trades drawn with larger pixels need twice the zoom', () => {
    expect([1.416, 2.832].map((zoom) => landsOnPixels(zoom, personScale('baker')))).toEqual([false, true]);
  });

  test('a snapped sprite rounds its corners only at those zooms', () => {
    const sprite = snapToPixels({} as Phaser.GameObjects.GameObject);
    const rounds = (zoom: number) => sprite.willRoundVertices({ zoom } as Phaser.Cameras.Scene2D.Camera, false);
    expect([rounds(1.416), rounds(1.127)]).toEqual([true, false]);
  });
});

describe('critterFrame', () => {
  test('four steps per row and one row per direction', () => {
    expect(critterFrame('chicken')).toBe(0);
    expect(critterFrame('chicken', 'left', 3)).toBe(15);
    expect(critterFrame('cat', 'right', 1)).toBe((4 * 4 + 1) * STRIP_FRAMES + 1);
  });
});

describe('avatarCrop', () => {
  const agent = (over: Partial<AgentState>): AgentState => ({
    id: 's', name: 's', heroColor: 'red', status: 'active', currentActivity: 'idle',
    lastEvent: 0, source: 'claude', ...over,
  } as AgentState);

  test('a session shows the face of its full-outfit block', () => {
    expect(avatarCrop(agent({}))).toMatchObject({ sheetW: 1024, sheetH: 8 * 400, x: 512 + 12, y: 2 * 400 + 13 });
    expect(avatarCrop(agent({ agentSetting: 'tester' })).url).toEndWith('/chars/alchemist-woman.png');
    expect(avatarCrop(agent({ id: 't', agentSetting: 'tester' })).url).toEndWith('/chars/alchemist.png');
  });

  test('a worker shows the face of its trim block', () => {
    expect(avatarCrop(agent({ id: 'agent-1', isSubagent: true, depth: 1, subagentType: 'reviewer' })))
      .toMatchObject({ sheetH: 8 * 240, y: 2 * 240 + 13 });
  });

  test('a trade drawn with larger pixels shows as much of the face', () => {
    expect(avatarCrop(agent({ id: 'agent-1', isSubagent: true, depth: 1, subagentType: 'contract-syncer' })))
      .toMatchObject({ cell: 27, sheetW: 672, sheetH: 8 * 156, x: 7, y: 2 * 156 + 7 });
  });

  test('a critter shows its front view', () => {
    expect(avatarCrop(agent({ id: 'agent-1', isSubagent: true, depth: 1, subagentType: 'Explore' })))
      .toMatchObject({ cell: 48, sheetW: 224, sheetH: 960, x: 4, y: 192 });
  });
});
