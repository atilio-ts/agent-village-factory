import * as Phaser from 'phaser';

// Text canvas resolution: floor of 4 for DPR 1, ×2.5 leaves headroom for a couple of browser zoom steps.
function computeTextRes(): number {
  return Math.max(4, Math.ceil(window.devicePixelRatio * 2.5));
}

let currentTextRes = computeTextRes();

// Every crisp Text, so a DPR change can re-render them instead of leaving them blurry.
const crispTexts = new Set<Phaser.GameObjects.Text>();

/**
 * Text that stays readable under `pixelArt: true`: every `updateText()` re-uploads the
 * canvas and resets the filter to NEAREST, so LINEAR is re-applied after each upload.
 */
export function addCrispText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string | string[],
  style: Phaser.Types.GameObjects.Text.TextStyle,
): Phaser.GameObjects.Text {
  const t = scene.add.text(x, y, text, { resolution: currentTextRes, ...style });
  const reapplyFilter = () => t.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
  reapplyFilter();
  const original = t.updateText.bind(t);
  t.updateText = () => {
    const r = original();
    reapplyFilter();
    return r;
  };
  crispTexts.add(t);
  t.once(Phaser.GameObjects.Events.DESTROY, () => crispTexts.delete(t));
  return t;
}

/**
 * Re-render every registered crisp Text at the current DPR. Phaser's Text
 * caches its backing canvas at the resolution it was created with, so we
 * have to set the new resolution on each style and force an updateText().
 */
function refreshAllCrispText(): void {
  const next = computeTextRes();
  if (next === currentTextRes) return;
  currentTextRes = next;
  for (const t of crispTexts) {
    t.style.resolution = next;
    t.updateText();
  }
}

// Watch for DPR changes (cmd+ / cmd-, moving window between Retina and
// non-Retina displays). matchMedia is the only reliable signal — a plain
// `resize` listener also fires on DPR change but also on every viewport
// resize, which would re-render every label far too often.
function watchDpr(): void {
  const mql = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
  const onChange = () => {
    refreshAllCrispText();
    watchDpr();
  };
  mql.addEventListener('change', onChange, { once: true });
}

if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  watchDpr();
}
