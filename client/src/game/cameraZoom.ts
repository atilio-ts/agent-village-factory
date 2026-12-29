interface Size { readonly width: number; readonly height: number }

interface ZoomCamera {
  readonly zoom: number;
  readonly width: number;
  readonly height: number;
  scrollX: number;
  scrollY: number;
  setZoom(zoom: number): unknown;
}

/** Zooms keeping the world point under the screen point (sx, sy) in place. `getWorldPoint` is stale until the next render. */
export function zoomAroundPointer(cam: ZoomCamera, sx: number, sy: number, newZoom: number): void {
  const shift = 1 / cam.zoom - 1 / newZoom;
  cam.setZoom(newZoom);
  cam.scrollX += (sx - cam.width / 2) * shift;
  cam.scrollY += (sy - cam.height / 2) * shift;
}

/** To keep the drawing sharp the zoom may leave this much woods around the view, or cut this little off its edges. */
const MAX_WOODS = 0.08;
const MAX_CUT = 0.01;

/** Zoom that shows the whole view; near a whole multiple of `native`, where the art lands on screen pixels, it is that one. */
export function fitZoom(viewport: Size, view: Size, native: number): number {
  const fit = Math.min(viewport.width / view.width, viewport.height / view.height);
  const sharp = Math.max(1, Math.round(fit / native)) * native;
  return fit >= sharp * (1 - MAX_CUT) && fit <= sharp * (1 + MAX_WOODS) ? sharp : fit;
}

/** A window this much taller than wide would show the village as a strip between empty bands. */
const TALL_WINDOW = 0.6;

/** Zoom a window opens at: the whole village, or in a tall phone screen the woods filling its height, to pan from there. */
export function startZoom(viewport: Size, view: Size, world: Size, native: number): number {
  const fit = fitZoom(viewport, view, native);
  return viewport.width / viewport.height < TALL_WINDOW ? Math.max(fit, viewport.height / world.height) : fit;
}
