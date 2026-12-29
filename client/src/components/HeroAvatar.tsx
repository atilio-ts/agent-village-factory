import { useEffect, useRef, type CSSProperties } from 'react';
import { lookForAgent } from '../game/data/roles';
import {
  COLOR_BLOCKS, CRITTERS, CRITTER_FRAME, CRITTER_SHEET, DIRECTIONS, SHEET_COLS, STRIP_FRAMES, charSheetPath, colorBlock, personFrame, rowsPerColor,
} from '../game/themes/village16';
import type { AgentState } from '../types/agent';

interface HeroAvatarProps {
  agent: AgentState;
  /**
   * Numeric pixel size, or 'inherit' to let the parent container drive
   * width/height via CSS. With 'inherit' the parent MUST have an explicit
   * width AND height, otherwise the avatar renders 0×0 (warned in dev).
   */
  size?: number | 'inherit';
  className?: string;
  title?: string;
}

const DEFAULT_SIZE = 24;
/** Side of the square with the face, and how far above the feet it starts, in sheet pixels. */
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
  const blockH = rowsPerColor(look.role) * height;
  return {
    url: `/${charSheetPath(look.role)}`,
    cell: FACE,
    sheetW: SHEET_COLS * width,
    sheetH: COLOR_BLOCKS * blockH,
    x: (width - FACE) / 2,
    y: colorBlock(look) * blockH + height - FACE_ABOVE_FEET,
  };
}

export function HeroAvatar({ agent, size = DEFAULT_SIZE, className, title }: HeroAvatarProps) {
  const crop = avatarCrop(agent);
  const { cell } = crop;
  const inherit = size === 'inherit';
  const sizeStyle: CSSProperties = inherit ? { width: '100%', height: '100%' } : { width: size, height: size };

  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!inherit) return;
    if (import.meta.env.MODE === 'production') return;
    const el = ref.current;
    if (el === null) return;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      console.warn(
        '[HeroAvatar] size="inherit" requires the parent to have explicit width and height — got 0×0.',
        el.parentElement,
      );
    }
  }, [inherit]);

  const pct = (offset: number, sheet: number) => (sheet === cell ? 0 : (offset / (sheet - cell)) * 100);
  return (
    <div
      ref={ref}
      className={className}
      title={title ?? agent.subagentType ?? agent.name}
      role="img"
      aria-label={agent.name}
      style={{
        backgroundImage: `url('${crop.url}')`,
        backgroundSize: `${(crop.sheetW / cell) * 100}% ${(crop.sheetH / cell) * 100}%`,
        backgroundPosition: `${pct(crop.x, crop.sheetW)}% ${pct(crop.y, crop.sheetH)}%`,
        backgroundRepeat: 'no-repeat',
        imageRendering: 'pixelated',
        flexShrink: 0,
        ...sizeStyle,
      }}
    />
  );
}
