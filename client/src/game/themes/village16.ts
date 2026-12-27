import { HERO_COLORS } from '../../types/agent';
import type { Critter, HeroAction, PersonLook, PersonRole } from '../data/roles';

/** Sheet layout written by the art build script: 16×32 frames, 4 direction rows per color block (trims, then full outfits). */
export const BASE = 'assets/themes/village16';
export const FRAME_W = 16;
export const FRAME_H = 32;
export const SHEET_COLS = 16;
export const ROWS_PER_COLOR = 4;
export const CRITTER_SIZE = 16;

export const PERSON_ROLES: readonly PersonRole[] = [
  'king', 'carpenter', 'blacksmith', 'alchemist', 'mage', 'sage', 'knight', 'writer', 'peasant',
];
/** Row order of critters.png. */
export const CRITTERS: readonly Critter[] = ['chicken', 'bird', 'dog', 'owl', 'cat'];

export type Direction = 'down' | 'right' | 'up' | 'left';
export const DIRECTION_ROW: Record<Direction, number> = { down: 0, right: 1, up: 2, left: 3 };
export const WALK_FRAMES = 4;
/** The knight trains facing the scarecrow, from either side. */
export type ActionAnim = Exclude<HeroAction, 'slash'> | 'slash-right' | 'slash-left';
/** Where each work animation sits in a color block (beside the walk) and which way the body faces in it. */
export interface ActionStrip { row: number; col: number; frames: number; fps: number; dir: Direction }
/** Written by tools/art/people.py (STRIPS): keep both tables in step. */
export const ACTION_STRIP: Record<ActionAnim, ActionStrip> = {
  hammer: { row: 0, col: 4, frames: 4, fps: 6, dir: 'down' },
  saw: { row: 0, col: 8, frames: 4, fps: 6, dir: 'down' },
  stir: { row: 0, col: 12, frames: 4, fps: 6, dir: 'down' },
  cast: { row: 1, col: 4, frames: 4, fps: 4, dir: 'down' },
  gaze: { row: 1, col: 8, frames: 4, fps: 4, dir: 'down' },
  write: { row: 2, col: 4, frames: 4, fps: 4, dir: 'down' },
  pin: { row: 2, col: 8, frames: 4, fps: 3, dir: 'up' },
  'slash-right': { row: 3, col: 4, frames: 4, fps: 6, dir: 'right' },
  'slash-left': { row: 3, col: 8, frames: 4, fps: 6, dir: 'left' },
};
/** The king's idle with his scepter, only in the king sheet (people.py KING_IDLE); it freezes while the loop sleeps. */
export const KING_IDLE = { row: 3, col: 12, frames: 4, fps: 2 } as const;

export const charTextureKey = (role: PersonRole): string => `char-${role}`;
export const charSheetPath = (role: PersonRole): string => `${BASE}/chars/${role}.png`;

/** The king sheet has a single color block. */
export const colorBlockCount = (role: PersonRole): number => (role === 'king' ? 1 : HERO_COLORS.length * 2);

export function colorBlock(look: Pick<PersonLook, 'role' | 'color' | 'outfit'>): number {
  if (look.role === 'king') return 0;
  return HERO_COLORS.indexOf(look.color) + (look.outfit === 'full' ? HERO_COLORS.length : 0);
}

export function charFrame(look: Pick<PersonLook, 'role' | 'color' | 'outfit'>, row: number, col: number): number {
  return (colorBlock(look) * ROWS_PER_COLOR + row) * SHEET_COLS + col;
}

export function critterFrame(critter: Critter, step: 0 | 1): number {
  return CRITTERS.indexOf(critter) * 2 + step;
}

export const STATIC_IMAGES = {
  village: `${BASE}/village.png`,
  quest: `${BASE}/quest.png`,
  error: `${BASE}/error.png`,
  permission: `${BASE}/permission.png`,
  anvil: `${BASE}/anvil.png`,
} as const;
export const AURA = { key: 'aura', path: `${BASE}/aura.png`, frameWidth: 24, frameHeight: 32 } as const;
export const CRITTER_SHEET = { key: 'critters', path: `${BASE}/critters.png` } as const;
/** A dove with a letter flying right, one per external call. */
export const DOVE_SHEET = { key: 'dove', path: `${BASE}/dove.png`, frameWidth: 16, frameHeight: 16, frames: 4 } as const;
/** Still, still, struck, springing back: played in step with the knight's slash. */
export const SCARECROW_SHEET = { key: 'scarecrow', path: `${BASE}/scarecrow.png`, frameWidth: 16, frameHeight: 21, frames: 4 } as const;
