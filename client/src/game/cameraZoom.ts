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
