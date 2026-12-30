import { useEffect, useRef } from 'react';
import * as Phaser from 'phaser';
import { gameConfig } from './config';
import { applyDprSize, getRenderScale } from './dpr';
import { enableFloatingWindow } from './floatingWindow';
import { setStartupStatus } from './startupLoader';

/** Create the game inside the container; the returned function tears it down. */
function startGame(container: HTMLDivElement): () => void {
  const renderScale = getRenderScale();

  const game = new Phaser.Game({
    ...gameConfig,
    parent: container,
    scale: {
      ...gameConfig.scale,
      // Backing store at physical pixels, CSS at logical pixels (zoom).
      // The container is laid out by the time this effect runs, so its
      // client size is the real viewport.
      width: Math.max(1, Math.floor(container.clientWidth * renderScale)),
      height: Math.max(1, Math.floor(container.clientHeight * renderScale)),
      zoom: 1 / renderScale,
    },
  });

  // Scale.NONE means Phaser no longer tracks the parent — resize manually.
  const resizeObserver = new ResizeObserver(() => applyDprSize(game, container));
  resizeObserver.observe(container);

  // ResizeObserver misses DPR-only changes (window dragged between a
  // Retina and a non-Retina display without the CSS size changing), so
  // also watch the media query — same technique as text.ts.
  let dprQuery: MediaQueryList | null = null;
  const onDprChange = () => {
    applyDprSize(game, container);
    watchDpr();
  };
  const watchDpr = () => {
    dprQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    dprQuery.addEventListener('change', onDprChange, { once: true });
  };
  watchDpr();

  const disableFloatingWindow = enableFloatingWindow(game);

  return () => {
    disableFloatingWindow();
    resizeObserver.disconnect();
    dprQuery?.removeEventListener('change', onDprChange);
    game.destroy(true);
    game.loop.wake(); // destroy runs on the next step, which a sleeping loop never takes
  };
}

export function PhaserGame() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (container === null) return;
    let cancelled = false;
    let teardown: (() => void) | null = null;
    // The UI font must be loaded before BootScene draws text on the canvas.
    document.fonts.load("12px 'Press Start 2P'")
      .catch((error: unknown) => {
        console.warn('[PhaserGame] UI font failed to load, using the fallback', error);
      })
      .then(() => {
        if (!cancelled) teardown = startGame(container);
      })
      .catch((error: unknown) => {
        console.error('[PhaserGame] could not start the village', error);
        setStartupStatus('Unable to start the village. Please reload the page.');
      });
    return () => {
      cancelled = true;
      teardown?.();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      style={{
        width: '100%',
        height: '100%',
        position: 'absolute',
        top: 0,
        left: 0,
        touchAction: 'none',
      }}
    />
  );
}
