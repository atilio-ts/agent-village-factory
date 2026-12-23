export type ThemeId = 'tiny-swords-cc0';

export type UnitType = 'warrior' | 'archer' | 'pawn' | 'tnt' | 'torch';
export type UnitColor = 'blue' | 'yellow' | 'red' | 'black' | 'purple';

export interface PreloadEntry {
  key: string;
  path: string;
  frameWidth: number;
  frameHeight: number;
}

export interface HeroSpriteConfig {
  idleKey: string;
  runKey: string;
  /** Number of frames that the idle animation loops over. */
  idleFrames: number;
  /** Number of frames that the run animation loops over. */
  runFrames: number;
  /**
   * Explicit frame indices for the idle animation. When set, overrides the
   * contiguous 0..idleFrames-1 range. Used by sheets where frames of the
   * same animation are not contiguous (e.g. combined sheets where rows are
   * animations and columns are frames — we need to offset by sheetCols).
   */
  idleFrameIndices?: number[];
  /** Explicit frame indices for the run animation — see idleFrameIndices. */
  runFrameIndices?: number[];
  /** Set true for sprites that natively face left (we flipX by default). */
  facesLeft: boolean;
  /** Phaser tint (0xRRGGBB) applied via setTint on the sprite, or null. */
  tint: number | null;
}

/** Static preview of a hero's idle sheet — used by React UI (PartyBar). */
export interface HeroPreview {
  /** URL relative to the public root (leading slash). */
  url: string;
  /** Number of frames in one row of the idle sheet (for CSS background-size). */
  sheetColumns: number;
  /** Number of rows in the combined sheet (for CSS background-size). */
  sheetRows: number;
  /** Native frame dimensions in the sheet. */
  frameWidth: number;
  frameHeight: number;
}

export interface ThemeManifest {
  id: ThemeId;
  name: string;
  /** Base scale applied to hero sprites. */
  heroScale: number;
  getHeroPreload(): PreloadEntry[];
  getHeroConfig(color: UnitColor, unit: UnitType): HeroSpriteConfig;
  getHeroPreview(color: UnitColor, unit: UnitType): HeroPreview;
}
