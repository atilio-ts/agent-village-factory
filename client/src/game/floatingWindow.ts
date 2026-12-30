import type * as Phaser from 'phaser';
import { eventBridge } from './EventBridge';

const VIDEO_FPS = 30;
const OPENING_LIMIT_MS = 5000;
/** Timers in a worker keep their pace while the page is hidden; the page's own drop to one a second. */
const TIMER_SOURCE = `
  let timer;
  onmessage = ({ data: run }) => {
    clearInterval(timer);
    if (run) timer = setInterval(() => postMessage(null), 1000 / 60);
  };
`;

type Frames = Pick<Phaser.DOM.RequestAnimationFrame, 'start' | 'stop' | 'destroy'>;
type Timer = Pick<Worker, 'postMessage' | 'onmessage'>;

/** Frames paced by `timer`, since a hidden page gets none. */
export function framesFrom(timer: Timer, now: () => number = () => performance.now()): Frames {
  let step: FrameRequestCallback | null = null;
  timer.onmessage = () => step?.(now());
  const stop = () => {
    step = null;
    timer.postMessage(false);
  };
  return {
    start(callback: FrameRequestCallback) {
      if (step !== null) return;
      step = callback;
      timer.postMessage(true);
    },
    stop,
    destroy: stop,
  };
}

function warn(error: unknown): void {
  console.warn('[floatingWindow] could not open or close the floating window', error);
}

function createTimer(): Worker {
  const url = URL.createObjectURL(new Blob([TIMER_SOURCE], { type: 'text/javascript' }));
  const timer = new Worker(url);
  URL.revokeObjectURL(url);
  return timer;
}

/** Let 'floating:toggle' show the canvas as a picture-in-picture video, which has no window frame. */
export function enableFloatingWindow(game: Phaser.Game, openingLimitMs = OPENING_LIMIT_MS): () => void {
  const pageFrames = game.loop.raf;
  let close: (() => void) | null = null;
  let opening = false;

  const useFrames = (frames: Frames) => {
    game.loop.sleep();
    Object.assign(game.loop, { raf: frames });
    game.loop.resetDelta();
    game.loop.wake();
  };

  const open = async () => {
    const stream = game.canvas.captureStream(VIDEO_FPS);
    const video = document.createElement('video');
    const timer = createTimer();
    const closeThis = () => {
      if (close !== closeThis) return;
      close = null;
      useFrames(pageFrames);
      timer.terminate();
      for (const track of stream.getTracks()) track.stop();
      if (document.pictureInPictureElement === video) document.exitPictureInPicture().catch(warn);
    };
    close = closeThis;
    video.addEventListener('leavepictureinpicture', closeThis);
    video.muted = true;
    video.srcObject = stream;
    // Waking the loop also draws the frame the video needs to start.
    useFrames(framesFrom(timer));
    const show = async () => {
      await video.play();
      // It may be closed during either wait, by a teardown or the time limit.
      if (close !== closeThis) return;
      await video.requestPictureInPicture();
      if (close !== closeThis && document.pictureInPictureElement === video) await document.exitPictureInPicture();
    };
    let limit: ReturnType<typeof setTimeout> | undefined;
    const tooLong = new Promise<never>((_resolve, reject) => {
      limit = setTimeout(() => reject(new Error('the browser took too long')), openingLimitMs);
    });
    try {
      await Promise.race([show(), tooLong]);
    } catch (error) {
      closeThis();
      throw error;
    } finally {
      clearTimeout(limit);
    }
  };

  const toggle = () => {
    if (opening) return;
    if (close !== null) {
      close();
      return;
    }
    opening = true;
    open().catch(warn).finally(() => { opening = false; });
  };
  eventBridge.on('floating:toggle', toggle);

  return () => {
    eventBridge.off('floating:toggle', toggle);
    close?.();
  };
}
