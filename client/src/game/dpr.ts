import * as Phaser from 'phaser';

/**
 * Phaser 4 sizes the canvas in CSS pixels and ignores the DPR, so Retina looks grainy. The game runs in
 * `Scale.NONE` with the backing store at `cssSize * renderScale` and `scale.zoom = 1 / renderScale`.
 */

/** Backing-store multiplier: the device pixel ratio, clamped to [1, 3] to
 * keep VRAM bounded on high-density mobile screens. */
export function getRenderScale(): number {
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  return Math.min(Math.max(dpr, 1), 3);
}

/** The render scale a live game is currently using (the inverse of the
 * ScaleManager zoom we set in PhaserGame). 1 when no zoom is applied. */
export function sceneRenderScale(scene: Phaser.Scene): number {
  const zoom = scene.game.scale.zoom;
  return zoom > 0 ? 1 / zoom : 1;
}

/** Resize the game so the backing store matches physical pixels for the
 * container's current CSS size. Safe to call repeatedly. */
export function applyDprSize(game: Phaser.Game, container: HTMLElement): void {
  const scale = getRenderScale();
  const width = container.clientWidth;
  const height = container.clientHeight;
  if (width <= 0 || height <= 0) return;

  if (game.scale.zoom !== 1 / scale) {
    game.scale.setZoom(1 / scale);
  }
  game.scale.resize(Math.floor(width * scale), Math.floor(height * scale));
}
