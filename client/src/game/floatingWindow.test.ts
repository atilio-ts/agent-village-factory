import { afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import type * as Phaser from 'phaser';
import { eventBridge } from './EventBridge';
import { enableFloatingWindow, framesFrom } from './floatingWindow';

function setup() {
  const sent: boolean[] = [];
  const times: number[] = [];
  const timer: Pick<Worker, 'postMessage' | 'onmessage'> = {
    postMessage: (run: boolean) => { sent.push(run); },
    onmessage: null,
  };
  let clock = 1000;
  const frames = framesFrom(timer, () => clock++);
  return {
    sent,
    times,
    frames,
    start: () => frames.start((time: number) => { times.push(time); }),
    tick: () => timer.onmessage?.call(timer as Worker, new MessageEvent('message')),
  };
}

test('steps once per tick with the page clock, however many times it is started', () => {
  const { sent, times, start, tick } = setup();
  start();
  start();
  tick();
  tick();
  expect(times).toEqual([1000, 1001]);
  expect(sent).toEqual([true]);
});

test('ignores a tick that was already on its way when it stopped, and starts again', () => {
  const { sent, times, frames, start, tick } = setup();
  start();
  frames.stop();
  tick();
  expect(times).toEqual([]);
  start();
  tick();
  expect(times).toEqual([1000]);
  expect(sent).toEqual([true, false, true]);
});

const realGlobals = (['document', 'Worker'] as const).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const toggle = () => eventBridge.emit('floating:toggle');
let disable = () => {};

/** A browser whose `play()` and `requestPictureInPicture()` wait for the test. */
function fakeBrowser(openingLimitMs?: number) {
  const state = { workers: 0, liveTracks: 0, requests: 0, captureFails: false };
  const waiting: Record<'play' | 'request', Array<() => void>> = { play: [], request: [] };
  const page: { pictureInPictureElement: EventTarget | null } = { pictureInPictureElement: null };
  const exit = async () => {
    const video = page.pictureInPictureElement;
    page.pictureInPictureElement = null;
    video?.dispatchEvent(new Event('leavepictureinpicture'));
  };
  class FakeVideo extends EventTarget {
    play() { return new Promise<void>((resolve) => { waiting.play.push(resolve); }); }
    requestPictureInPicture() {
      state.requests++;
      return new Promise<void>((resolve) => {
        waiting.request.push(() => {
          page.pictureInPictureElement = this;
          resolve();
        });
      });
    }
  }
  class FakeWorker {
    onmessage = null;
    constructor() { state.workers++; }
    postMessage() {}
    terminate() { state.workers--; }
  }
  Object.assign(globalThis, {
    document: Object.assign(page, { createElement: () => new FakeVideo(), exitPictureInPicture: exit }),
    Worker: FakeWorker,
  });

  const pageFrames = {};
  const loop = { raf: pageFrames, sleep() {}, wake() {}, resetDelta() {} };
  const captureStream = () => {
    if (state.captureFails) throw new Error('no capture');
    state.liveTracks++;
    return { getTracks: () => [{ stop: () => { state.liveTracks--; } }] };
  };
  disable = enableFloatingWindow({ loop, canvas: { captureStream } } as unknown as Phaser.Game, openingLimitMs);

  const finish = async (step: 'play' | 'request') => {
    for (const resolve of waiting[step].splice(0)) resolve();
    await settle();
  };
  const expectClosed = () => {
    expect(page.pictureInPictureElement).toBeNull();
    expect(state).toMatchObject({ workers: 0, liveTracks: 0 });
    expect(loop.raf).toBe(pageFrames);
  };
  return { state, page, exit, finish, expectClosed, open: async () => { toggle(); await finish('play'); await finish('request'); } };
}

beforeEach(() => { disable = () => {}; });
afterEach(() => {
  disable();
  mock.restore();
  for (const [name, descriptor] of realGlobals) {
    if (descriptor === undefined) Reflect.deleteProperty(globalThis, name);
    else Object.defineProperty(globalThis, name, descriptor);
  }
});

test('opens and closes, by the button or from the video itself', async () => {
  const { page, exit, expectClosed, open } = fakeBrowser();
  await open();
  expect(page.pictureInPictureElement).not.toBeNull();
  toggle();
  expectClosed();
  await open();
  await exit();
  expectClosed();
});

test('ignores presses while it opens', async () => {
  const { state, page, finish } = fakeBrowser();
  toggle();
  toggle();
  await finish('play');
  toggle();
  await finish('request');
  expect(page.pictureInPictureElement).not.toBeNull();
  expect(state).toMatchObject({ workers: 1, liveTracks: 1, requests: 1 });
});

test('leaves nothing behind when the game is torn down at any point', async () => {
  const whilePlaying = fakeBrowser();
  toggle();
  disable();
  await whilePlaying.finish('play');
  expect(whilePlaying.state.requests).toBe(0);
  whilePlaying.expectClosed();

  const whileRequesting = fakeBrowser();
  toggle();
  await whileRequesting.finish('play');
  disable();
  await whileRequesting.finish('request');
  whileRequesting.expectClosed();

  const whileOpen = fakeBrowser();
  await whileOpen.open();
  disable();
  whileOpen.expectClosed();
});

test('a failed capture starts no timer and the next press tries again', async () => {
  const warned = spyOn(console, 'warn').mockImplementation(() => {});
  const { state, page, expectClosed, open } = fakeBrowser();
  state.captureFails = true;
  toggle();
  await settle();
  expect(warned).toHaveBeenCalledTimes(1);
  expectClosed();
  state.captureFails = false;
  await open();
  expect(page.pictureInPictureElement).not.toBeNull();
});

test('gives up when the browser never answers, and the next press opens it', async () => {
  const warned = spyOn(console, 'warn').mockImplementation(() => {});
  const { page, finish, expectClosed, open } = fakeBrowser(5);
  toggle();
  await finish('play');
  await Bun.sleep(20);
  expect(warned).toHaveBeenCalledTimes(1);
  expectClosed();
  await finish('request');
  expectClosed();
  await open();
  expect(page.pictureInPictureElement).not.toBeNull();
});
