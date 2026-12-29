import { HERO_COLORS } from '../../types/agent';
import type { Critter, HeroAction, PersonLook, Profession } from '../data/roles';

/** Written by tools/art/build_theme.py. Every sprite is stored at double density and drawn at SPRITE_SCALE. */
export const BASE = 'assets/themes/village16';
export const SPRITE_SCALE = 0.5;
export const SHEET_COLS = 8;

interface FrameSize { width: number; height: number }
export const CRITTER_FRAME: FrameSize = { width: 56, height: 48 };
/** Knights need room for the thrust and the raised sword. */
export const personFrame = (role: Profession): FrameSize =>
  role === 'knight' ? { width: 96, height: 112 } : { width: 80, height: 96 };

export const PROFESSIONS: readonly Profession[] = [
  'carpenter', 'blacksmith', 'alchemist', 'mage', 'sage', 'knight', 'writer', 'peasant',
];
/** Row order of critters.png. */
export const CRITTERS: readonly Critter[] = ['chicken', 'bird', 'dog', 'owl', 'cat'];

/** Every strip has this many frames. */
export const STRIP_FRAMES = 4;
/** The walk frame with both feet on the ground, used to stand still. */
export const STAND_FRAME = 1;
export type Cell = readonly [row: number, col: number];
export type Direction = 'down' | 'right' | 'up' | 'left';
export const WALK_CELL: Record<Direction, Cell> = { down: [0, 0], right: [0, 4], up: [1, 0], left: [1, 4] };
/** The knight strikes the scarecrow from either side or from the front, with its back to the viewer. */
export type ActionAnim = Exclude<HeroAction, 'slash'> | 'slash-right' | 'slash-left' | 'slash-up';
export const ACTION_FPS: Record<ActionAnim, number> = {
  hammer: 6, saw: 6, stir: 6, cast: 4, gaze: 4, write: 4, pin: 3, 'slash-right': 6, 'slash-left': 6, 'slash-up': 6,
};
/** Where each role's work animations sit in a color block. Keep in step with ACTION_CELLS in tools/art/characters.py. */
export const ACTION_CELLS: Record<Profession, Partial<Record<ActionAnim, Cell>>> = {
  carpenter: { saw: [2, 0], pin: [2, 4] },
  blacksmith: { hammer: [2, 0], pin: [2, 4] },
  alchemist: { stir: [2, 0], pin: [2, 4] },
  mage: { cast: [2, 0], pin: [2, 4] },
  sage: { gaze: [2, 0], pin: [2, 4] },
  knight: { 'slash-right': [2, 0], pin: [2, 4], 'slash-left': [3, 0], 'slash-up': [3, 4] },
  writer: { write: [2, 0], pin: [2, 4] },
  peasant: { saw: [2, 0], pin: [2, 4], hammer: [3, 0], stir: [3, 4], write: [4, 0], cast: [4, 4] },
};

export const charTextureKey = (role: Profession): string => `char-${role}`;
export const charSheetPath = (role: Profession): string => `${BASE}/chars/${role}.png`;

export const rowsPerColor = (role: Profession): number =>
  Math.max(...Object.values(ACTION_CELLS[role]).map(([row]) => row)) + 1;

/** Trims first, then the full outfits, each in HERO_COLORS order. */
export const COLOR_BLOCKS = HERO_COLORS.length * 2;
export function colorBlock(look: Pick<PersonLook, 'color' | 'outfit'>): number {
  return HERO_COLORS.indexOf(look.color) + (look.outfit === 'full' ? HERO_COLORS.length : 0);
}

export function charFrame(look: Pick<PersonLook, 'role' | 'color' | 'outfit'>, [row, col]: Cell, step = 0): number {
  return (colorBlock(look) * rowsPerColor(look.role) + row) * SHEET_COLS + col + step;
}

export function critterFrame(critter: Critter, step = 0): number {
  return CRITTERS.indexOf(critter) * STRIP_FRAMES + step;
}

export const STATIC_IMAGES = {
  village: `${BASE}/village.png`,
  quest: `${BASE}/quest.png`,
  error: `${BASE}/error.png`,
  permission: `${BASE}/permission.png`,
  anvil: `${BASE}/anvil.png`,
} as const;
export const AURA = { key: 'aura', path: `${BASE}/aura.png`, frameWidth: 96, frameHeight: 112, frames: 2 } as const;
export const CRITTER_SHEET = { key: 'critters', path: `${BASE}/critters.png` } as const;
/** The king standing with his scepter; it freezes while the loop sleeps. */
export const KING_SHEET = { key: 'king', path: `${BASE}/king.png`, frameWidth: 80, frameHeight: 96, frames: 4, fps: 2 } as const;
/** A dove with a letter flying right, one per external call. */
export const DOVE_SHEET = { key: 'dove', path: `${BASE}/dove.png`, frameWidth: 64, frameHeight: 64, frames: 4 } as const;
/** Still, still, struck, springing back: played in step with the knight's slash. */
export const SCARECROW_SHEET = { key: 'scarecrow', path: `${BASE}/scarecrow.png`, frameWidth: 80, frameHeight: 96, frames: 4 } as const;
