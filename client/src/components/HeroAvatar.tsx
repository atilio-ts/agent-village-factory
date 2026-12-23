import { useEffect, useRef, type CSSProperties } from 'react';
import { lookForAgent } from '../game/data/roles';
import { avatarUrl } from '../game/themes/localArt';
import {
  CRITTERS, CRITTER_SHEET, CRITTER_SIZE, FRAME_H, FRAME_W, ROWS_PER_COLOR, SHEET_COLS, charSheetPath, colorBlock,
} from '../game/themes/village16';
import { HERO_COLORS, type AgentState } from '../types/agent';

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
/** The face of a 16×32 frame starts this many pixels down. */
const FACE_TOP = 8;

/** A square crop (sheet size and crop origin, in sheet pixels) showing the agent's face. */
export function avatarCrop(agent: AgentState): { url: string; sheetW: number; sheetH: number; x: number; y: number } {
  const look = lookForAgent(agent);
  if (look.kind === 'critter') {
    return {
      url: `/${CRITTER_SHEET.path}`,
      sheetW: CRITTER_SIZE * 2,
      sheetH: CRITTER_SIZE * CRITTERS.length,
      x: 0,
      y: CRITTERS.indexOf(look.critter) * CRITTER_SIZE,
    };
  }
  const blocks = look.role === 'king' ? 1 : HERO_COLORS.length;
  return {
    url: avatarUrl(look.role) ?? `/${charSheetPath(look.role)}`,
    sheetW: SHEET_COLS * FRAME_W,
    sheetH: blocks * ROWS_PER_COLOR * FRAME_H,
    x: 0,
    y: colorBlock(look.role, look.color) * ROWS_PER_COLOR * FRAME_H + FACE_TOP,
  };
}

export function HeroAvatar({ agent, size = DEFAULT_SIZE, className, title }: HeroAvatarProps) {
  const crop = avatarCrop(agent);
  const cell = FRAME_W;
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
