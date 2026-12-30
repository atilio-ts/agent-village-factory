import { expect, test } from 'bun:test';
import { framesFrom } from './floatingWindow';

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
