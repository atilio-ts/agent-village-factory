import { HERO_COLORS } from '../../types/agent';
import type { Critter, HeroAction, PersonLook, PersonRole } from '../data/roles';

/** Sheet layout written by the art build script: 16×32 frames, 4 direction rows per color block (trims, then full outfits). */
export const BASE = 'assets/themes/village16';
export const FRAME_W = 16;
export const FRAME_H = 32;
export const SHEET_COLS = 14;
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
/** First of the two action frames, on the front-facing row. */
export const ACTION_COL: Record<HeroAction, number> = { read: 4, hammer: 6, saw: 8, scroll: 10, guard: 12 };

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
