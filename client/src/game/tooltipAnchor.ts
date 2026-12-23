/** Viewport point above a hero's head (and of its feet, to flip below), sent by the village scene. */
export interface TooltipAnchor {
  id: string;
  x: number;
  y: number;
  bottom: number;
}

export interface CanvasBox {
  left: number;
  top: number;
  /** CSS width of the canvas element. */
  width: number;
}

/**
 * World point to viewport CSS pixels. The camera view is in backing-store pixels,
 * which are CSS pixels times the device pixel ratio.
 */
export function worldToViewport(
  world: { x: number; y: number },
  view: { x: number; y: number },
  zoom: number,
  canvas: CanvasBox,
  backingWidth: number,
): { x: number; y: number } {
  const k = (zoom * canvas.width) / backingWidth;
  return { x: Math.round(canvas.left + (world.x - view.x) * k), y: Math.round(canvas.top + (world.y - view.y) * k) };
}
