#!/usr/bin/env bun
/**
 * Static verification that every asset path the village16 theme references
 * actually exists under client/public/, and that character sheets have the expected size. Run in CI or
 * pre-commit to catch renames / missing files before a user sees the boot
 * error screen.
 *
 * Usage:
 *   bun run check:assets
 *
 * Exit codes:
 *   0 — all expected assets present
 *   1 — one or more missing or with the wrong size
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  AURA, CRITTERS, CRITTER_FRAME, CRITTER_SHEET, DIRECTIONS, DOVE_SHEET, KING_SHEET, PROFESSIONS, SCARECROW_SHEET, SHEET_COLS, STATIC_IMAGES, STRIP_FRAMES,
  charSheetPath, personFrame, rowsPerColor,
} from '../client/src/game/themes/village16';
import { FRONT_PIECES } from '../client/src/game/data/building-layout';
import { bodiesOf } from '../client/src/game/data/roles';
import { HERO_COLORS } from '../client/src/types/agent';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = resolve(__dirname, '..', 'client', 'public');

interface Expected {
  path: string;    // public-root-relative
  source: string;  // for error output
  size?: { width: number; height: number };
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Width and height from the IHDR chunk of a PNG file, or null when the file is not a readable PNG. */
function pngSize(file: string): { width: number; height: number } | null {
  const bytes = readFileSync(file);
  if (bytes.length < 24 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function collectExpected(): Expected[] {
  const out: Expected[] = [];
  for (const [key, path] of Object.entries(STATIC_IMAGES)) out.push({ path, source: `image:${key}` });
  for (const { id, path } of FRONT_PIECES) out.push({ path, source: `front:${id}` });
  for (const role of PROFESSIONS) {
    const frame = personFrame(role);
    const size = { width: SHEET_COLS * frame.width, height: HERO_COLORS.length * rowsPerColor(role) * frame.height };
    for (const body of bodiesOf(role)) out.push({ path: charSheetPath({ role, body }), source: `char:${role}:${body}`, size });
  }
  out.push({
    path: CRITTER_SHEET.path,
    source: 'critters',
    size: { width: CRITTER_FRAME.width * STRIP_FRAMES, height: CRITTER_FRAME.height * CRITTERS.length * DIRECTIONS.length },
  });
  for (const sheet of [AURA, DOVE_SHEET, KING_SHEET, SCARECROW_SHEET]) {
    out.push({ path: sheet.path, source: sheet.key, size: { width: sheet.frameWidth * sheet.frames, height: sheet.frameHeight } });
  }
  return out;
}

function main(): number {
  const expected = collectExpected();

  const seen = new Set<string>();
  const missing: Expected[] = [];
  const wrongSize: string[] = [];
  let checked = 0;

  for (const e of expected) {
    if (seen.has(e.path)) continue;
    seen.add(e.path);
    checked++;
    const full = join(PUBLIC_DIR, e.path);
    if (!existsSync(full)) {
      missing.push(e);
      continue;
    }
    if (e.size === undefined) continue;
    const got = pngSize(full);
    if (got === null) {
      wrongSize.push(`  [${e.source}] ${e.path}: not a valid PNG`);
      continue;
    }
    if (got.width !== e.size.width || got.height !== e.size.height) {
      wrongSize.push(`  [${e.source}] ${e.path}: ${got.width}×${got.height}, expected ${e.size.width}×${e.size.height}`);
    }
  }

  if (wrongSize.length > 0) {
    console.error(`FAIL — ${wrongSize.length} sheet${wrongSize.length === 1 ? '' : 's'} with the wrong size:\n`);
    for (const line of wrongSize) console.error(line);
    console.error('\nRegenerate with tools/art/build_theme.py.');
    if (missing.length === 0) return 1;
  }

  if (missing.length === 0) {
    console.log(`ok — ${checked} asset path${checked === 1 ? '' : 's'} verified under client/public/`);
    return 0;
  }

  console.error(`FAIL — ${missing.length} of ${checked} expected assets missing:\n`);
  for (const m of missing) {
    console.error(`  [${m.source}] ${m.path}`);
  }
  console.error('\nRestore with:  git checkout -- client/public/assets/themes/');
  return 1;
}

process.exit(main());
