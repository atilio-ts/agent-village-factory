import type { HeroPreview, HeroSpriteConfig, PreloadEntry, ThemeManifest, UnitColor, UnitType } from './types';

/**
 * Tiny Swords CC0 (Update 010) — bundled redistributable theme.
 *
 * The pack ships one combined PNG per (unit, color) at 192-px frames,
 * laid out as `rows = animation, columns = frame`:
 *   - Warrior (6×8): row 0 idle, row 1 walk, rows 2-4 attack, 5-7 variants
 *   - Pawn    (6×6): row 0 idle, row 1 walk, rows 2-3 work/attack, 4-5 variants
 *   - Archer  (8×7): row 0 idle (cols 0-5), row 1 idle variant, rows 2-6 shoot
 *
 * The archer has NO dedicated walk cycle in this pack — we reuse idle
 * frames for the run animation. Warriors and pawns use row 1 for walk.
 *
 * Fallbacks for missing (unit, color) combos:
 *   Monk  → Warrior (same color)
 *   Black → Purple  (same unit)
 * Combined: (monk, black) → (warrior, purple).
 *
 * Filename quirk: upstream pack ships `Archer/Purple/Archer_Purlple.png`
 * (author typo). Preserved verbatim so future pack updates diff cleanly.
 */

// All CC0 units have dedicated sheets — no aliasing needed.
const resolveUnit = (unit: UnitType): UnitType => unit;

const resolveColor = (color: UnitColor): UnitColor =>
  color === 'black' ? 'purple' : color;

const GOBLIN_UNITS: readonly UnitType[] = ['tnt', 'torch'] as const;
const isGoblin = (u: UnitType): boolean => (GOBLIN_UNITS as readonly UnitType[]).includes(u);

/** Directory (and filename stem) for each goblin unit — note `TNT` is
 * all-caps in the upstream pack, so `cap()` can't derive it. */
const GOBLIN_DIR: Record<'tnt' | 'torch', string> = {
  tnt: 'TNT',
  torch: 'Torch',
};

/** Per-unit sheet shape and animation frame indices (0-based, row-major). */
type UnitSheetSpec = {
  sheetCols: number;
  sheetRows: number;
  idleFrames: number;
  runFrames: number;
  idleFrameIndices: number[];
  runFrameIndices: number[];
};

/** Per-unit sheet shape and animation frame indices.
 * Row counts verified against upstream PNG dimensions (frame = 192 px):
 *   warrior 1152×1536 → 6×8, pawn 1152×1152 → 6×6,
 *   archer 1536×1344 → 8×7, tnt 1344×576 → 7×3, torch 1344×960 → 7×5. */
const SHEET_SPEC: Record<UnitType, UnitSheetSpec> = {
  warrior: {
    sheetCols: 6,
    sheetRows: 8,
    idleFrames: 6,
    runFrames: 6,
    idleFrameIndices: [0, 1, 2, 3, 4, 5],
    runFrameIndices: [6, 7, 8, 9, 10, 11],
  },
  archer: {
    sheetCols: 8,
    sheetRows: 7,
    idleFrames: 6,
    // The CC0 archer sheet has row 0 and row 1 as idle variants (same
    // pose, subtle sway) and rows 2-4 as shoot animations with visible
    // arrows — using those for locomotion would make the archer fire
    // while walking. Row 1 at least has subtle frame variation; we reuse
    // it for run so the sprite moves without looking broken. If a later
    // pack revision ships a proper walk cycle, bump runFrameIndices.
    runFrames: 6,
    idleFrameIndices: [0, 1, 2, 3, 4, 5],
    runFrameIndices: [8, 9, 10, 11, 12, 13],
  },
  pawn: {
    sheetCols: 6,
    sheetRows: 6,
    idleFrames: 6,
    runFrames: 6,
    idleFrameIndices: [0, 1, 2, 3, 4, 5],
    runFrameIndices: [6, 7, 8, 9, 10, 11],
  },
  // Goblins — combined sheets at 192px. tnt and torch sheets are 7 cols
  // × N rows, but per Tiny Swords convention only the first 6 cols of
  // each row are populated (col 6 is padding). Using 7 frames would
  // leave a blank frame per cycle → visible flicker. Use 6.
  tnt: {
    sheetCols: 7,
    sheetRows: 3,
    idleFrames: 6,
    runFrames: 6,
    idleFrameIndices: [0, 1, 2, 3, 4, 5],
    runFrameIndices: [7, 8, 9, 10, 11, 12],
  },
  torch: {
    sheetCols: 7,
    sheetRows: 5,
    idleFrames: 6,
    runFrames: 6,
    idleFrameIndices: [0, 1, 2, 3, 4, 5],
    runFrameIndices: [7, 8, 9, 10, 11, 12],
  },
};

const COLORS: UnitColor[] = ['blue', 'yellow', 'red', 'black', 'purple'];
const UNITS: UnitType[] = ['warrior', 'archer', 'pawn', 'tnt', 'torch'];

const cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1);

function filePath(color: UnitColor, unit: UnitType): string {
  const ru = resolveUnit(unit);
  const rc = resolveColor(color);
  if (isGoblin(ru)) {
    // Goblins live under Factions/Goblins/Troops — no typo quirks. `TNT`
    // is all-caps in the pack (both directory and filename), so we look
    // the directory name up in GOBLIN_DIR rather than derive via cap().
    const unitDir = GOBLIN_DIR[ru as 'tnt' | 'torch'];
    const colorDir = cap(rc);
    return `assets/themes/tiny-swords-cc0/Factions/Goblins/Troops/${unitDir}/${colorDir}/${unitDir}_${colorDir}.png`;
  }
  const unitCap = cap(ru);
  const colorDirCap = cap(rc);
  // Upstream typo: Archer_Purlple.png (not "Purple"). The *directory* name
  // is still "Purple" though — only the file's suffix is misspelled.
  const fileColorCap = ru === 'archer' && rc === 'purple' ? 'Purlple' : colorDirCap;
  return `assets/themes/tiny-swords-cc0/Factions/Knights/Troops/${unitCap}/${colorDirCap}/${unitCap}_${fileColorCap}.png`;
}

const idleKey = (color: UnitColor, unit: UnitType): string =>
  `cc0-${resolveColor(color)}-${resolveUnit(unit)}-idle`;
const runKey = (color: UnitColor, unit: UnitType): string =>
  `cc0-${resolveColor(color)}-${resolveUnit(unit)}-run`;

export const tinySwordsCc0Theme: ThemeManifest = {
  id: 'tiny-swords-cc0',
  name: 'Tiny Swords (CC0)',
  // 192 px frames shrunk to the 16 px village until the role sprites replace them.
  heroScale: 0.2,

  getHeroPreload(): PreloadEntry[] {
    const entries: PreloadEntry[] = [];
    // De-dupe on RESOLVED (color, unit) so fallbacks don't re-register the
    // same texture twice. Each unique sheet still registers under both an
    // idle and a run key because HeroSprite builds anim keys as
    // `${textureKey}-anim` and needs them distinct.
    const seen = new Set<string>();
    for (const color of COLORS) {
      for (const unit of UNITS) {
        const dedupe = `${resolveColor(color)}-${resolveUnit(unit)}`;
        if (seen.has(dedupe)) continue;
        seen.add(dedupe);
        const path = filePath(color, unit);
        entries.push({ key: idleKey(color, unit), path, frameWidth: 192, frameHeight: 192 });
        entries.push({ key: runKey(color, unit),  path, frameWidth: 192, frameHeight: 192 });
      }
    }
    return entries;
  },

  getHeroConfig(color: UnitColor, unit: UnitType): HeroSpriteConfig {
    const spec = SHEET_SPEC[resolveUnit(unit)];
    return {
      idleKey: idleKey(color, unit),
      runKey: runKey(color, unit),
      idleFrames: spec.idleFrames,
      runFrames: spec.runFrames,
      idleFrameIndices: spec.idleFrameIndices,
      runFrameIndices: spec.runFrameIndices,
      facesLeft: false,
      tint: null,
    };
  },

  getHeroPreview(color: UnitColor, unit: UnitType): HeroPreview {
    const spec = SHEET_SPEC[resolveUnit(unit)];
    return {
      url: `/${filePath(color, unit)}`,
      sheetColumns: spec.sheetCols,
      sheetRows: spec.sheetRows,
      frameWidth: 192,
      frameHeight: 192,
    };
  },
};
