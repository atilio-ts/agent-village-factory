import { describe, expect, spyOn, test } from 'bun:test';
import { HERO_LABEL_COLOR } from '../../types/agent';
import { buildRoleSheet, detectLocalArt, localArt, parseMapping, type Pixels } from './localArt';
import { ACTION_STRIP, DIRECTION_ROW, FRAME_H, FRAME_W, SHEET_COLS, charFrame } from './village16';

const hexRgbOf = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

const valid = {
  framesPerDirection: 3,
  directions: { down: 0, left: 1, right: 2, up: 3 },
  walk: [0, 1, 2, 1],
  roles: { writer: { sheet: 'people.png', col: 1, row: 0 } },
};

describe('parseMapping', () => {
  test('accepts a complete mapping', () => {
    expect(parseMapping(valid)?.roles.writer).toEqual({ sheet: 'people.png', col: 1, row: 0 });
  });

  test('rejects bad walk frames, unknown roles and paths outside the folder', () => {
    expect(parseMapping({ ...valid, walk: [0, 1, 5, 1] })).toBeNull();
    expect(parseMapping({ ...valid, roles: { wizard: { sheet: 'a.png', col: 0, row: 0 } } })).toBeNull();
    expect(parseMapping({ ...valid, roles: { writer: { sheet: '../secret.png', col: 0, row: 0 } } })).toBeNull();
    expect(parseMapping('<!doctype html>')).toBeNull();
  });

  test('warns about ignored roles and keeps the known ones', () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    const cell = { sheet: 'people.png', col: 0, row: 0 };
    const m = parseMapping({ ...valid, roles: { ...valid.roles, knight: cell, wizard: cell } });
    expect(m?.roles.knight).toEqual(cell);
    expect(warn.mock.calls.flat().join(' ')).toContain('wizard');
    expect(warn.mock.calls.flat().join(' ')).not.toContain('knight');
    warn.mockRestore();
  });

  test('rejects directions outside 0..3 or repeated', () => {
    expect(parseMapping({ ...valid, directions: { down: 0, left: 1, right: 2, up: 5 } })).toBeNull();
    expect(parseMapping({ ...valid, directions: { down: 0, left: 0, right: 2, up: 3 } })).toBeNull();
  });

  test('only plain png names are accepted as sheets', () => {
    for (const sheet of ['a\\b.png', 'a%2e%2e.png', 'a.png?x', 'a b.png', 'a.gif']) {
      expect(parseMapping({ ...valid, roles: { writer: { sheet, col: 0, row: 0 } } })).toBeNull();
    }
  });
});

describe('detectLocalArt', () => {
  const realFetch = globalThis.fetch;
  const answer = (body: string, status = 200) => {
    globalThis.fetch = (async () => new Response(body, { status })) as unknown as typeof fetch;
  };

  test('an index.html fallback or a 404 means no pack', async () => {
    answer('<!doctype html><html></html>');
    await detectLocalArt();
    expect(localArt()).toBeNull();
    answer('missing', 404);
    await detectLocalArt();
    expect(localArt()).toBeNull();
    globalThis.fetch = realFetch;
  });

  test('a valid mapping turns the pack on', async () => {
    answer(JSON.stringify(valid));
    await detectLocalArt();
    expect(localArt()?.roles.writer?.sheet).toBe('people.png');
    answer('<!doctype html>');
    await detectLocalArt();
    globalThis.fetch = realFetch;
  });
});

function blank(width: number, height: number): Pixels {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

function setPx(p: Pixels, x: number, y: number, rgba: number[]): void {
  p.data.set(rgba, (y * p.width + x) * 4);
}

function px(p: Pixels, x: number, y: number): number[] {
  return [...p.data.slice((y * p.width + x) * 4, (y * p.width + x) * 4 + 4)];
}

describe('buildRoleSheet', () => {
  // Pack with 2 character cells side by side; each frame is marked by its own red value.
  const pack = blank(2 * 3 * FRAME_W, 4 * FRAME_H);
  for (let f = 0; f < 6; f++) for (let d = 0; d < 4; d++) setPx(pack, f * FRAME_W + 8, d * FRAME_H + 10, [f * 10 + d, 0, 0, 255]);
  // Bundled sheet whose read frame (col 4) holds one prop pixel the plain frame lacks.
  const base = blank(SHEET_COLS * FRAME_W, 4 * FRAME_H * 8);
  setPx(base, 4 * FRAME_W + 2, 20, [0, 0, 255, 255]);
  const mapping = parseMapping(valid)!;
  const sheet = buildRoleSheet('writer', pack, mapping.roles.writer!, mapping, base);
  const frameOrigin = (index: number) => ({ x: (index % SHEET_COLS) * FRAME_W, y: Math.floor(index / SHEET_COLS) * FRAME_H });

  test('walk frames come from the mapped cell and direction', () => {
    const o = frameOrigin(charFrame({ role: 'writer', color: 'blue', outfit: 'trim' }, 2, 1));
    // cell col 1 → pack frames 3..5; walk step 1 → pack frame 1 → column 4; up → pack row 3.
    expect(px(sheet, o.x + 8, o.y + 10)).toEqual([4 * 10 + 3, 0, 0, 255]);
  });

  test('a cell outside the pack image is refused instead of copied as garbage', () => {
    expect(() => buildRoleSheet('writer', blank(48, 128), mapping.roles.writer!, mapping, base)).toThrow();
  });

  test('professions get the trim and the full-outfit blocks', () => {
    expect(sheet.height).toBe(16 * 4 * FRAME_H);
    const o = frameOrigin(charFrame({ role: 'writer', color: 'red', outfit: 'full' }, 0, 0));
    expect(px(sheet, o.x + 7, o.y + 29)).toEqual([...hexRgbOf(HERO_LABEL_COLOR.red), 255]);
  });

  test('the king gets a single color block', () => {
    expect(buildRoleSheet('king', pack, { sheet: 'people.png', col: 0, row: 0 }, mapping, base).height).toBe(4 * FRAME_H);
  });

  test('action frames keep the bundled prop and every block gets its feet mark', () => {
    const o = frameOrigin(charFrame({ role: 'writer', color: 'red', outfit: 'full' }, 0, 4));
    expect(px(sheet, o.x + 2, o.y + 20)).toEqual([0, 0, 255, 255]);
    expect(px(sheet, o.x + 7, o.y + 29)[3]).toBe(255);
  });

  test('a strip facing away takes the pack frame and the plain frame of that direction', () => {
    const pinBase = blank(SHEET_COLS * FRAME_W, 4 * FRAME_H * 8);
    setPx(pinBase, ACTION_STRIP.pin.col * FRAME_W + 3, ACTION_STRIP.pin.row * FRAME_H + 5, [0, 200, 0, 255]);
    // Same pixel on the plain back frame: not a prop, so it must not be copied.
    setPx(pinBase, ACTION_STRIP.pin.col * FRAME_W + 4, ACTION_STRIP.pin.row * FRAME_H + 5, [9, 9, 9, 255]);
    setPx(pinBase, 4, DIRECTION_ROW.up * FRAME_H + 5, [9, 9, 9, 255]);
    const out = buildRoleSheet('writer', pack, mapping.roles.writer!, mapping, pinBase);
    const o = frameOrigin(charFrame({ role: 'writer', color: 'blue', outfit: 'trim' }, ACTION_STRIP.pin.row, ACTION_STRIP.pin.col));
    expect(px(out, o.x + 3, o.y + 5)).toEqual([0, 200, 0, 255]);
    expect(px(out, o.x + 4, o.y + 5)[3]).toBe(0);
    expect(px(out, o.x + 8, o.y + 10)[0]! % 10).toBe(mapping.directions.up);
  });
});
