import { beforeEach, describe, expect, test } from 'bun:test';
import type * as Phaser from 'phaser';
import { HeroSprite } from './HeroSprite';
import type { HeroLook } from '../data/roles';

/** Just enough of a Phaser object: every setter chains and play/stop drive anims.isPlaying. */
function fakeObject(): unknown {
  const obj: Record<string, unknown> = { anims: { isPlaying: false } };
  const chain = () => obj;
  for (const m of ['setOrigin', 'setData', 'setDepth', 'setVisible', 'setPosition', 'setFrame', 'setFlipX', 'setTexture',
    'setInteractive', 'disableInteractive', 'destroy', 'on', 'setStrokeStyle', 'setSize', 'setFillStyle']) obj[m] = chain;
  obj.play = () => { (obj.anims as { isPlaying: boolean }).isPlaying = true; return obj; };
  obj.stop = () => { (obj.anims as { isPlaying: boolean }).isPlaying = false; return obj; };
  return obj;
}

interface TweenConfig { delay?: number; onStart?: () => void; onComplete?: () => void }
const tweenConfigs: TweenConfig[] = [];

function addTween(config: TweenConfig): { stop: () => void } {
  tweenConfigs.push(config);
  return { stop: () => undefined };
}

function fakeScene(): Phaser.Scene {
  return {
    anims: { exists: () => true, create: () => undefined, generateFrameNumbers: () => [] },
    add: { sprite: fakeObject, image: fakeObject, ellipse: fakeObject, rectangle: fakeObject },
    time: { delayedCall: () => ({ remove: () => undefined }) },
    tweens: { add: addTween },
  } as unknown as Phaser.Scene;
}

const villager: HeroLook = { kind: 'person', role: 'peasant', color: 'blue', outfit: 'full' };
const smith: HeroLook = { kind: 'person', role: 'blacksmith', color: 'blue', outfit: 'trim' };

function hero(look: HeroLook, status: 'active' | 'idle', activity: 'thinking' | 'bash' | 'idle'): HeroSprite {
  const h = new HeroSprite(fakeScene(), 'a', look, 0, 0);
  h.setActivity(activity);
  h.setStatus(status);
  return h;
}

describe('HeroSprite.isBusy', () => {
  beforeEach(() => {
    tweenConfigs.length = 0;
  });

  test('a session thinking in place lets the loop sleep', () => {
    expect(hero(villager, 'active', 'thinking').isBusy).toBe(false);
  });

  test('a worker doing its trade keeps the loop awake', () => {
    expect(hero(smith, 'active', 'bash').isBusy).toBe(true);
  });

  test('an active skill aura keeps a still session awake', () => {
    const h = hero(villager, 'active', 'thinking');
    h.setActiveSkill('review');
    expect(h.isBusy).toBe(true);
  });

  test('a worker whose turn ended stops working while still active', () => {
    const h = hero(smith, 'active', 'bash');
    h.setBusy(false);
    expect(h.isBusy).toBe(false);
    h.setBusy(true);
    expect(h.isBusy).toBe(true);
  });

  test('an unknown busy flag leaves a worker working', () => {
    const h = hero(smith, 'active', 'bash');
    h.setBusy(undefined);
    expect(h.isBusy).toBe(true);
  });

  test('an idle hero is quiet', () => {
    expect(hero(smith, 'idle', 'idle').isBusy).toBe(false);
  });

  test('a recent error keeps the loop awake only while the hero is visible', () => {
    const h = hero(villager, 'idle', 'idle');
    h.setErrorTimestamp(Date.now());
    expect(h.isBusy).toBe(true);
    h.setInside(true, true);
    expect(h.isBusy).toBe(false);
  });

  test('walking keeps the loop awake', () => {
    const h = hero(villager, 'idle', 'idle');
    h.moveTo(200, 0, 'idle');
    expect(h.isBusy).toBe(true);
  });

  test('placing a hero on its spot skips the walk', () => {
    const h = hero(villager, 'idle', 'idle');
    h.moveTo(200, 0, 'idle');
    h.placeAt(40, 20);
    expect([h.x, h.y, h.isBusy]).toEqual([40, 20, false]);
  });

  test('a hero leaving the tavern stays hidden until its delayed walk starts', () => {
    const h = hero(villager, 'idle', 'idle');
    h.setInside(true, true);
    h.setInside(false);
    h.moveTo(200, 0, 'idle', 800);
    const walk = tweenConfigs[tweenConfigs.length - 1]!;
    expect([walk.delay, h.isHidden]).toEqual([800, true]);
    walk.onStart?.();
    expect(h.isHidden).toBe(false);
  });

  test('a hero called back in before its walk out starts stays hidden at the door', () => {
    const h = hero(villager, 'idle', 'idle');
    h.setInside(true, true);
    h.setInside(false);
    h.moveTo(200, 0, 'idle', 800);
    h.setInside(true);
    expect([h.x, h.isHidden, h.isBusy]).toEqual([0, true, false]);
  });

  test('a later reshuffle keeps the turn of a hero waiting to come out', () => {
    const h = hero(villager, 'idle', 'idle');
    h.setInside(true, true);
    h.setInside(false);
    h.moveTo(200, 0, 'idle', 800);
    h.moveTo(200, 0, 'idle');
    expect(tweenConfigs[tweenConfigs.length - 1]!.delay).toBeGreaterThan(700);
  });

  test('a leaver already on its spot still waits its turn', () => {
    const h = hero(villager, 'idle', 'idle');
    h.setInside(true, true);
    h.setInside(false);
    h.moveTo(0, 0, 'idle', 800);
    const wait = tweenConfigs[tweenConfigs.length - 1]!;
    expect([wait.delay, h.isHidden]).toEqual([800, true]);
    wait.onStart?.();
    wait.onComplete?.();
    expect([h.isHidden, h.isBusy]).toEqual([false, false]);
  });
});
