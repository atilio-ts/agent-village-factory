import { expect, test } from 'bun:test';
import { watchFullscreenIdle } from './useFullscreenIdle';

const IDLE_MS = 10;
const pause = () => Bun.sleep(IDLE_MS * 4);

function setup(fullscreen: boolean) {
  const target = Object.assign(new EventTarget(), {
    fullscreenElement: fullscreen ? ({} as Element) : null,
  });
  let idle = false;
  const stop = watchFullscreenIdle(target, (value) => { idle = value; }, IDLE_MS);
  return { target, stop, isIdle: () => idle };
}

test('hides after a pause in full screen and shows again on movement', async () => {
  const { target, stop, isIdle } = setup(true);
  target.dispatchEvent(new Event('fullscreenchange'));
  expect(isIdle()).toBe(false);
  await pause();
  expect(isIdle()).toBe(true);
  target.dispatchEvent(new Event('pointermove'));
  expect(isIdle()).toBe(false);
  stop();
});

test('never hides outside full screen', async () => {
  const { target, stop, isIdle } = setup(false);
  target.dispatchEvent(new Event('pointermove'));
  await pause();
  expect(isIdle()).toBe(false);
  stop();
});

test('leaving full screen shows the interface and cancels the timer', async () => {
  const { target, stop, isIdle } = setup(true);
  target.dispatchEvent(new Event('fullscreenchange'));
  await pause();
  target.fullscreenElement = null;
  target.dispatchEvent(new Event('fullscreenchange'));
  expect(isIdle()).toBe(false);
  await pause();
  expect(isIdle()).toBe(false);
  stop();
});
