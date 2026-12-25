import { HERO_COLORS, HERO_LABEL_COLOR } from '../../types/agent';
import type { PersonRole } from '../data/roles';
import {
  ACTION_COL, DIRECTION_ROW, FRAME_H, FRAME_W, PERSON_ROLES, ROWS_PER_COLOR, SHEET_COLS, WALK_FRAMES, colorBlockCount, type Direction,
} from './village16';

/** Optional paid pack, copied by hand into this public folder, which git ignores. */
export const LOCAL_DIR = 'assets/local/vectoraith';
export const MAPPING_FILE = 'village16.json';
/** Never hold the village back waiting for an optional file. */
const DETECT_TIMEOUT_MS = 2000;

export interface PackCell {
  sheet: string;
  col: number;
  row: number;
}

/** How the pack lays out its characters: cells of `framesPerDirection` columns by 4 direction rows. */
export interface PackMapping {
  framesPerDirection: number;
  directions: Record<Direction, number>;
  /** Pack frame shown for each of the 4 walk steps. */
  walk: number[];
  roles: Partial<Record<PersonRole, PackCell>>;
}

export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

const isInt = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
/** A plain file name in the pack folder: no paths, query strings or escapes. */
const SHEET_NAME = /^[\w.-]+\.png$/i;

/** Validate the hand-written mapping; anything unusable disables the pack instead of breaking the village. */
export function parseMapping(raw: unknown): PackMapping | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const m = raw as Record<string, unknown>;
  const frames = m.framesPerDirection;
  const dirs = m.directions as Record<string, unknown> | undefined;
  const walk = m.walk;
  if (!isInt(frames) || frames === 0 || typeof dirs !== 'object' || dirs === null) return null;
  const rows = (['down', 'right', 'up', 'left'] as const).map((d) => dirs[d]);
  if (!rows.every((r) => isInt(r) && r < 4) || new Set(rows).size !== 4) return null;
  if (!Array.isArray(walk) || walk.length !== WALK_FRAMES || !walk.every((f) => isInt(f) && f < frames)) return null;
  const roles: Partial<Record<PersonRole, PackCell>> = {};
  for (const [role, cell] of Object.entries((m.roles ?? {}) as Record<string, unknown>)) {
    const c = cell as Partial<PackCell> | null;
    if (role === 'knight' && 'peasant' in (m.roles as object)) continue;
    const key = role === 'knight' ? 'peasant' : role;
    if (!(PERSON_ROLES as readonly string[]).includes(key)) {
      console.warn(`village16.json: ignoring unknown role "${role}"`);
      continue;
    }
    if (c === null || typeof c !== 'object') continue;
    if (typeof c.sheet !== 'string' || !SHEET_NAME.test(c.sheet) || !isInt(c.col) || !isInt(c.row)) continue;
    roles[key as PersonRole] = { sheet: c.sheet, col: c.col, row: c.row };
  }
  if (Object.keys(roles).length === 0) return null;
  return { framesPerDirection: frames, directions: dirs as Record<Direction, number>, walk: walk as number[], roles };
}

let mapping: PackMapping | null = null;

/** Look for the pack before the game starts. A dev server answers index.html for missing files, so parse, don't trust the status. */
export async function detectLocalArt(): Promise<void> {
  try {
    const res = await fetch(`/${LOCAL_DIR}/${MAPPING_FILE}`, { signal: AbortSignal.timeout(DETECT_TIMEOUT_MS) });
    mapping = res.ok ? parseMapping(await res.json()) : null;
  } catch {
    mapping = null;
  }
}

export function localArt(): PackMapping | null {
  return mapping;
}

const avatarUrls = new Map<PersonRole, string>();
export function setAvatarUrl(role: PersonRole, url: string): void {
  avatarUrls.set(role, url);
}
export function avatarUrl(role: PersonRole): string | undefined {
  return avatarUrls.get(role);
}

function copyFrame(src: Pixels, sx: number, sy: number, dst: Pixels, dx: number, dy: number): void {
  for (let y = 0; y < FRAME_H; y++) {
    for (let x = 0; x < FRAME_W; x++) {
      if (sx + x >= src.width || sy + y >= src.height) continue;
      const s = ((sy + y) * src.width + sx + x) * 4;
      const d = ((dy + y) * dst.width + dx + x) * 4;
      for (let k = 0; k < 4; k++) dst.data[d + k] = src.data[s + k]!;
    }
  }
}

/** Bundled action frames are the plain frame plus a drawn prop, so their difference is the prop alone. */
function overlayProp(base: Pixels, withPropX: number, plainX: number, dst: Pixels, dx: number, dy: number): void {
  for (let y = 0; y < FRAME_H; y++) {
    for (let x = 0; x < FRAME_W; x++) {
      const a = (y * base.width + withPropX + x) * 4;
      const b = (y * base.width + plainX + x) * 4;
      let differs = false;
      for (let k = 0; k < 4; k++) if (base.data[a + k] !== base.data[b + k]) differs = true;
      if (!differs || base.data[a + 3] === 0) continue;
      const d = ((dy + y) * dst.width + dx + x) * 4;
      for (let k = 0; k < 4; k++) dst.data[d + k] = base.data[a + k]!;
    }
  }
}

function hexRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** The pack has no project colors, so each block gets a small colored mark at the feet. */
function paintFeetMark(dst: Pixels, dx: number, dy: number, rgb: [number, number, number]): void {
  for (const [y, x0, x1] of [[28, 5, 10], [29, 4, 11], [30, 5, 10]] as const) {
    for (let x = x0; x <= x1; x++) {
      const d = ((dy + y) * dst.width + dx + x) * 4;
      if (dst.data[d + 3]! > 200) continue;
      dst.data.set([rgb[0], rgb[1], rgb[2], 255], d);
    }
  }
}

/**
 * Re-lay one pack character into the village16 sheet layout: walk rows per direction,
 * action frames from the front-facing walk with the props of the bundled sheet on top.
 */
export function buildRoleSheet(role: PersonRole, pack: Pixels, cell: PackCell, m: PackMapping, base: Pixels): Pixels {
  if ((cell.col + 1) * m.framesPerDirection * FRAME_W > pack.width || (cell.row + 1) * 4 * FRAME_H > pack.height) {
    throw new Error(`${role}: cell ${cell.col},${cell.row} is outside ${cell.sheet} (${pack.width}×${pack.height})`);
  }
  if (base.width !== SHEET_COLS * FRAME_W || base.height < ROWS_PER_COLOR * FRAME_H) {
    throw new Error(`${role}: bundled sheet has an unexpected size`);
  }
  // Trim and full-outfit blocks look the same here: the pack only gets a feet mark per color.
  const colors = role === 'king'
    ? [HERO_LABEL_COLOR.purple]
    : Array.from({ length: colorBlockCount(role) }, (_, i) => HERO_LABEL_COLOR[HERO_COLORS[i % HERO_COLORS.length]!]);
  const out: Pixels = {
    width: SHEET_COLS * FRAME_W,
    height: colors.length * ROWS_PER_COLOR * FRAME_H,
    data: new Uint8ClampedArray(SHEET_COLS * FRAME_W * colors.length * ROWS_PER_COLOR * FRAME_H * 4),
  };
  const packFrame = (dir: Direction, frame: number) => ({
    x: (cell.col * m.framesPerDirection + frame) * FRAME_W,
    y: (cell.row * 4 + m.directions[dir]) * FRAME_H,
  });
  colors.forEach((hex, block) => {
    const oy = block * ROWS_PER_COLOR * FRAME_H;
    const rgb = hexRgb(hex);
    for (const [dir, row] of Object.entries(DIRECTION_ROW) as [Direction, number][]) {
      m.walk.forEach((frame, col) => {
        const src = packFrame(dir, frame);
        copyFrame(pack, src.x, src.y, out, col * FRAME_W, oy + row * FRAME_H);
        paintFeetMark(out, col * FRAME_W, oy + row * FRAME_H, rgb);
      });
    }
    for (const first of Object.values(ACTION_COL)) {
      for (let k = 0; k < 2; k++) {
        const src = packFrame('down', m.walk[k * 2]!);
        const dx = (first + k) * FRAME_W;
        copyFrame(pack, src.x, src.y, out, dx, oy);
        overlayProp(base, dx, 0, out, dx, oy);
        paintFeetMark(out, dx, oy, rgb);
      }
    }
  });
  return out;
}
