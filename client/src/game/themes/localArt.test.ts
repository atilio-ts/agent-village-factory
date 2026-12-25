import { describe, expect, spyOn, test } from 'bun:test';
import { HERO_LABEL_COLOR } from '../../types/agent';
import { buildRoleSheet, detectLocalArt, localArt, parseMapping, type Pixels } from './localArt';
import { FRAME_H, FRAME_W, SHEET_COLS, charFrame } from './village16';

const hexRgbOf = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

const valid = {
  framesPerDirection: 3,
  directions: { down: 0, left: 1, right: 2, up: 3 },
  walk: [0, 1, 2, 1],
  roles: { scribe: { sheet: 'people.png', col: 1, row: 0 } },
};

describe('parseMapping', () => {
  test('accepts a complete mapping', () => {
    expect(parseMapping(valid)?.roles.scribe).toEqual({ sheet: 'people.png', col: 1, row: 0 });
  });

  test('rejects bad walk frames, unknown roles and paths outside the folder', () => {
    expect(parseMapping({ ...valid, walk: [0, 1, 5, 1] })).toBeNull();
    expect(parseMapping({ ...valid, roles: { wizard: { sheet: 'a.png', col: 0, row: 0 } } })).toBeNull();
    expect(parseMapping({ ...valid, roles: { scribe: { sheet: '../secret.png', col: 0, row: 0 } } })).toBeNull();
    expect(parseMapping('<!doctype html>')).toBeNull();
  });

  test('warns about ignored roles and maps the removed knight to peasant', () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    const cell = { sheet: 'people.png', col: 0, row: 0 };
    const m = parseMapping({ ...valid, roles: { ...valid.roles, knight: cell, wizard: cell } });
    expect(m?.roles.peasant).toEqual(cell);
    expect(warn.mock.calls.flat().join(' ')).toContain('wizard');
    expect(warn.mock.calls.flat().join(' ')).not.toContain('knight');
    warn.mockRestore();
  });

  test('an explicit peasant wins over knight in either key order', () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    const knight = { sheet: 'old.png', col: 1, row: 1 };
    const peasant = { sheet: 'new.png', col: 2, row: 2 };
    expect(parseMapping({ ...valid, roles: { knight, peasant } })?.roles.peasant).toEqual(peasant);
    expect(parseMapping({ ...valid, roles: { peasant, knight } })?.roles.peasant).toEqual(peasant);
    warn.mockRestore();
  });

  test('rejects directions outside 0..3 or repeated', () => {
    expect(parseMapping({ ...valid, directions: { down: 0, left: 1, right: 2, up: 5 } })).toBeNull();
    expect(parseMapping({ ...valid, directions: { down: 0, left: 0, right: 2, up: 3 } })).toBeNull();
  });

  test('only plain png names are accepted as sheets', () => {
    for (const sheet of ['a\\b.png', 'a%2e%2e.png', 'a.png?x', 'a b.png', 'a.gif']) {
      expect(parseMapping({ ...valid, roles: { scribe: { sheet, col: 0, row: 0 } } })).toBeNull();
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
    expect(localArt()?.roles.scribe?.sheet).toBe('people.png');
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
  const sheet = buildRoleSheet('scribe', pack, mapping.roles.scribe!, mapping, base);
  const frameOrigin = (index: number) => ({ x: (index % SHEET_COLS) * FRAME_W, y: Math.floor(index / SHEET_COLS) * FRAME_H });

  test('walk frames come from the mapped cell and direction', () => {
    const o = frameOrigin(charFrame({ role: 'scribe', color: 'blue', outfit: 'trim' }, 2, 1));
    // cell col 1 → pack frames 3..5; walk step 1 → pack frame 1 → column 4; up → pack row 3.
    expect(px(sheet, o.x + 8, o.y + 10)).toEqual([4 * 10 + 3, 0, 0, 255]);
  });

  test('a cell outside the pack image is refused instead of copied as garbage', () => {
    expect(() => buildRoleSheet('scribe', blank(48, 128), mapping.roles.scribe!, mapping, base)).toThrow();
  });

  test('professions get the trim and the full-outfit blocks', () => {
    expect(sheet.height).toBe(16 * 4 * FRAME_H);
    const o = frameOrigin(charFrame({ role: 'scribe', color: 'red', outfit: 'full' }, 0, 0));
    expect(px(sheet, o.x + 7, o.y + 29)).toEqual([...hexRgbOf(HERO_LABEL_COLOR.red), 255]);
  });

  test('the king gets a single color block', () => {
    expect(buildRoleSheet('king', pack, { sheet: 'people.png', col: 0, row: 0 }, mapping, base).height).toBe(4 * FRAME_H);
  });

  test('action frames keep the bundled prop and every block gets its feet mark', () => {
    const o = frameOrigin(charFrame({ role: 'scribe', color: 'red', outfit: 'full' }, 0, 4));
    expect(px(sheet, o.x + 2, o.y + 20)).toEqual([0, 0, 255, 255]);
    expect(px(sheet, o.x + 7, o.y + 29)[3]).toBe(255);
  });
});
