import { lookForAgent } from '../game/data/roles';
import {
  CRITTERS, CRITTER_FRAME, CRITTER_SHEET, DIRECTIONS, SHEET_COLS, STRIP_FRAMES, charSheetPath, colorBlock, personFrame, pixelSize, rowsPerColor,
} from '../game/themes/village16';
import { HERO_COLORS, type AgentState } from '../types/agent';

interface HeroAvatarProps {
  agent: AgentState;
  /** Side in CSS pixels. */
  size: number;
}

/** Side of the square with the face, and how far above the feet it starts, in sheet pixels of the common size. */
const FACE = 40;
const FACE_ABOVE_FEET = 67;

/** A square crop (its side, the sheet size and the crop origin, in sheet pixels) showing the agent's face. */
export function avatarCrop(agent: AgentState): { url: string; cell: number; sheetW: number; sheetH: number; x: number; y: number } {
  const look = lookForAgent(agent);
  if (look.kind === 'critter') {
    return {
      url: `/${CRITTER_SHEET.path}`,
      cell: CRITTER_FRAME.height,
      sheetW: CRITTER_FRAME.width * STRIP_FRAMES,
      sheetH: CRITTER_FRAME.height * CRITTERS.length * DIRECTIONS.length,
      x: (CRITTER_FRAME.width - CRITTER_FRAME.height) / 2,
      y: CRITTERS.indexOf(look.critter) * DIRECTIONS.length * CRITTER_FRAME.height,
    };
  }
  const { width, height } = personFrame(look.role);
  const face = Math.round(FACE / pixelSize(look.role));
  const [row, col] = colorBlock(look);
  return {
    url: `/${charSheetPath(look)}`,
    cell: face,
    sheetW: SHEET_COLS * width,
    sheetH: HERO_COLORS.length * rowsPerColor(look.role) * height,
    x: col * width + Math.floor((width - face) / 2),
    y: row * height + height - Math.round(FACE_ABOVE_FEET / pixelSize(look.role)),
  };
}

export function HeroAvatar({ agent, size }: HeroAvatarProps) {
  const crop = avatarCrop(agent);
  const { cell } = crop;
  const pct = (offset: number, sheet: number) => (sheet === cell ? 0 : (offset / (sheet - cell)) * 100);
  return (
    <div
      title={agent.subagentType ?? agent.name}
      role="img"
      aria-label={agent.name}
      style={{
        backgroundImage: `url('${crop.url}')`,
        backgroundSize: `${(crop.sheetW / cell) * 100}% ${(crop.sheetH / cell) * 100}%`,
        backgroundPosition: `${pct(crop.x, crop.sheetW)}% ${pct(crop.y, crop.sheetH)}%`,
        backgroundRepeat: 'no-repeat',
        imageRendering: 'pixelated',
        flexShrink: 0,
        width: size,
        height: size,
      }}
    />
  );
}
