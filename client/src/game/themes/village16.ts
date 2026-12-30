import type * as Phaser from 'phaser';
import { HERO_COLORS } from '../../types/agent';
import type { Body, Critter, HeroAction, PersonLook, Profession } from '../data/roles';

/** Written by tools/art/build_theme.py. Every sprite is cut on the pixel grid of its sheet and drawn at SPRITE_SCALE. */
export const BASE = 'assets/themes/village16';
/** One stored pixel is one screen pixel at this camera zoom. */
export const NATIVE_ZOOM = 1.416;
export const SPRITE_SCALE = 1 / NATIVE_ZOOM;

/** At a whole scale the drawing lands on whole screen pixels, or the filter would blur it; at any other scale rounding bends it. */
export function landsOnPixels(zoom: number, spriteScale = SPRITE_SCALE): boolean {
  const scale = zoom * spriteScale;
  return Math.round(scale) > 0 && Math.abs(scale - Math.round(scale)) < 0.002;
}
export function snapToPixels<T extends Phaser.GameObjects.GameObject>(object: T, spriteScale = SPRITE_SCALE): T {
  object.willRoundVertices = (camera) => landsOnPixels(camera.zoom, spriteScale);
  return object;
}
/** Columns of one color block; the full outfits stand to the right of the trims, or the tallest sheets would pass the 4096 px many phones allow. */
export const BLOCK_COLS = 8;
export const SHEET_COLS = BLOCK_COLS * 2;

interface FrameSize { width: number; height: number }
export const CRITTER_FRAME: FrameSize = { width: 56, height: 48 };
/** These trades were drawn with larger pixels, so they take more room per stored pixel to stand as tall as the rest. */
const LARGE_PIXELS: readonly Profession[] = ['baker', 'merchant', 'gravedigger', 'farmer'];
export const pixelSize = (role: Profession): number => (LARGE_PIXELS.includes(role) ? 1.5 : 1);
export const personScale = (role: Profession): number => pixelSize(role) * SPRITE_SCALE;
/** Knights need room for the thrust and the raised sword. */
export const personFrame = (role: Profession): FrameSize => {
  if (role === 'knight') return { width: 80, height: 88 };
  return LARGE_PIXELS.includes(role) ? { width: 42, height: 52 } : { width: 64, height: 80 };
};
/** Top of the head, hat included, in sheet pixels above the feet. */
export const PERSON_HEIGHT: Record<Profession, Record<Body, number>> = {
  carpenter: { man: 63, woman: 66 },
  blacksmith: { man: 67, woman: 66 },
  alchemist: { man: 65, woman: 61 },
  mage: { man: 75, woman: 75 },
  sage: { man: 67, woman: 67 },
  knight: { man: 73, woman: 73 },
  writer: { man: 69, woman: 68 },
  peasant: { man: 65, woman: 65 },
  baker: { man: 45, woman: 44 },
  merchant: { man: 44, woman: 44 },
  gravedigger: { man: 43, woman: 44 },
  farmer: { man: 44, woman: 44 },
};
export const CRITTER_HEIGHT = 46;

export const PROFESSIONS: readonly Profession[] = [
  'carpenter', 'blacksmith', 'alchemist', 'mage', 'sage', 'knight', 'writer', 'peasant',
  'baker', 'merchant', 'gravedigger', 'farmer',
];
/** Order of critters.png: one row per direction, in the order of DIRECTIONS, for each critter. */
export const CRITTERS: readonly Critter[] = ['chicken', 'bird', 'dog', 'owl', 'cat'];

/** Every strip has this many frames. */
export const STRIP_FRAMES = 4;
/** The walk frame with both feet on the ground, used to stand still. */
export const STAND_FRAME = 1;
export type Cell = readonly [row: number, col: number];
export type Direction = 'down' | 'right' | 'up' | 'left';
export const DIRECTIONS: readonly Direction[] = ['down', 'right', 'up', 'left'];
export const WALK_CELL: Record<Direction, Cell> = { down: [0, 0], right: [0, 4], up: [1, 0], left: [1, 4] };
/** The knight strikes the scarecrow from either side. */
export type ActionAnim = Exclude<HeroAction, 'slash'> | 'slash-right' | 'slash-left';
export const ACTION_FPS: Record<ActionAnim, number> = {
  hammer: 6, saw: 6, stir: 6, cast: 4, gaze: 4, write: 4, bake: 4, sell: 4, dig: 4, farm: 4, pin: 3, 'slash-right': 6, 'slash-left': 6,
};
/** Strips that do not play straight through: the spoon goes back and forth, then it is lifted and held for a moment. */
export const ACTION_STEPS: Partial<Record<ActionAnim, readonly number[]>> = { stir: [0, 1, 2, 1, 0, 1, 2, 3, 3, 3, 1] };
/** Where each role's work animations sit in a color block. Keep in step with ACTION_CELLS in tools/art/characters.py. */
export const ACTION_CELLS: Record<Profession, Partial<Record<ActionAnim, Cell>>> = {
  carpenter: { saw: [2, 0], pin: [2, 4] },
  blacksmith: { hammer: [2, 0], pin: [2, 4] },
  alchemist: { stir: [2, 0], pin: [2, 4] },
  mage: { cast: [2, 0], pin: [2, 4] },
  sage: { gaze: [2, 0], pin: [2, 4] },
  knight: { 'slash-right': [2, 0], pin: [2, 4], 'slash-left': [3, 0] },
  writer: { write: [2, 0], pin: [2, 4] },
  peasant: { saw: [2, 0], pin: [2, 4], hammer: [3, 0], stir: [3, 4], write: [4, 0], cast: [4, 4] },
  baker: { bake: [2, 0], pin: [2, 4] },
  merchant: { sell: [2, 0], pin: [2, 4] },
  gravedigger: { dig: [2, 0], pin: [2, 4] },
  farmer: { farm: [2, 0], pin: [2, 4] },
};

type Person = Pick<PersonLook, 'role' | 'body'>;
const sheetName = ({ role, body }: Person): string => (body === 'woman' ? `${role}-woman` : role);
export const charTextureKey = (person: Person): string => `char-${sheetName(person)}`;
export const charSheetPath = (person: Person): string => `${BASE}/chars/${sheetName(person)}.png`;

export const rowsPerColor = (role: Profession): number =>
  Math.max(...Object.values(ACTION_CELLS[role]).map(([row]) => row)) + 1;

/** First cell of a color block: one block per color going down, in HERO_COLORS order. */
export function colorBlock(look: Pick<PersonLook, 'role' | 'color' | 'outfit'>): Cell {
  return [HERO_COLORS.indexOf(look.color) * rowsPerColor(look.role), look.outfit === 'full' ? BLOCK_COLS : 0];
}

export function charFrame(look: Pick<PersonLook, 'role' | 'color' | 'outfit'>, [row, col]: Cell, step = 0): number {
  const [blockRow, blockCol] = colorBlock(look);
  return (blockRow + row) * SHEET_COLS + blockCol + col + step;
}

export function critterFrame(critter: Critter, dir: Direction = 'down', step = 0): number {
  return (CRITTERS.indexOf(critter) * DIRECTIONS.length + DIRECTIONS.indexOf(dir)) * STRIP_FRAMES + step;
}

export const STATIC_IMAGES = {
  village: `${BASE}/village.png`,
  quest: `${BASE}/quest.png`,
  error: `${BASE}/error.png`,
  permission: `${BASE}/permission.png`,
  anvil: `${BASE}/anvil.png`,
} as const;
export const AURA = { key: 'aura', path: `${BASE}/aura.png`, frameWidth: 68, frameHeight: 80, frames: 2 } as const;
export const CRITTER_SHEET = { key: 'critters', path: `${BASE}/critters.png` } as const;
/** The king standing with his scepter; it freezes while the loop sleeps. */
export const KING_SHEET = { key: 'king', path: `${BASE}/king.png`, frameWidth: 64, frameHeight: 80, frames: 4, fps: 2 } as const;
/** A dove with a letter flying right, one per external call. */
export const DOVE_SHEET = { key: 'dove', path: `${BASE}/dove.png`, frameWidth: 56, frameHeight: 48, frames: 4 } as const;
/** Still, still, struck, springing back: played in step with the knight's slash. */
export const SCARECROW_SHEET = { key: 'scarecrow', path: `${BASE}/scarecrow.png`, frameWidth: 64, frameHeight: 80, frames: 4 } as const;
