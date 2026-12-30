import { beforeEach, describe, expect, test } from 'bun:test';
import type * as Phaser from 'phaser';
import { HeroSprite } from './HeroSprite';
import type { HeroLook } from '../data/roles';

/** Just enough of a Phaser object: every setter chains and play/stop drive anims.isPlaying. */
function fakeObject(): unknown {
  const obj: Record<string, unknown> = { anims: { isPlaying: false } };
  const chain = () => obj;
  for (const m of ['setOrigin', 'setScale', 'setData', 'setDepth', 'setVisible', 'setPosition', 'setFrame', 'setTexture',
    'setInteractive', 'disableInteractive', 'destroy', 'on', 'setStrokeStyle', 'setSize', 'setFillStyle']) obj[m] = chain;
  obj.play = (key: string) => { obj.played = key; (obj.anims as { isPlaying: boolean }).isPlaying = true; return obj; };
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

const villager: HeroLook = { kind: 'person', role: 'peasant', body: 'man', color: 'blue', outfit: 'full' };
const smith: HeroLook = { kind: 'person', role: 'blacksmith', body: 'woman', color: 'blue', outfit: 'trim' };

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

  test('a critter plays the row of the way it walks', () => {
    const h = hero({ kind: 'critter', critter: 'dog' }, 'idle', 'idle');
    const sprite = (h as unknown as { sprite: { played?: string } }).sprite;
    for (const [x, y, dir] of [[20, 0, 'right'], [-20, 0, 'left'], [0, 20, 'down'], [0, -20, 'up']] as const) {
      h.placeAt(0, 0);
      h.moveTo(x, y, 'idle');
      expect(sprite.played).toEndWith(`-walk-${dir}`);
    }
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

describe('HeroSprite training', () => {
  const knight: HeroLook = { kind: 'person', role: 'knight', body: 'man', color: 'blue', outfit: 'trim' };
  const fakeScarecrow = () => {
    const hitters = new Set<string>();
    return { hit: (id: string, on: boolean) => { if (on) hitters.add(id); else hitters.delete(id); }, hitters };
  };
  const knightAt = (training: { scarecrow: ReturnType<typeof fakeScarecrow>; face: 'right' | 'left' } | null) => {
    const h = new HeroSprite(fakeScene(), 'k', knight, 0, 0);
    h.setTraining(training as unknown as Parameters<HeroSprite['setTraining']>[0]);
    h.setActivity('thinking');
    h.setStatus('active');
    return h;
  };

  test('a knight on a training spot strikes its scarecrow', () => {
    const scarecrow = fakeScarecrow();
    const h = knightAt({ scarecrow, face: 'right' });
    expect(h.isBusy).toBe(true);
    expect(scarecrow.hitters.has('k')).toBe(true);
  });

  test('a knight with no free scarecrow waits standing', () => {
    expect(knightAt(null).isBusy).toBe(false);
  });

  test('the scarecrow rests when its knight stops, walks away or leaves', () => {
    const scarecrow = fakeScarecrow();
    const h = knightAt({ scarecrow, face: 'left' });
    h.setStatus('idle');
    expect(scarecrow.hitters.size).toBe(0);
    h.setStatus('active');
    expect(scarecrow.hitters.size).toBe(1);
    h.moveTo(100, 0, 'thinking');
    expect(scarecrow.hitters.size).toBe(0);
    h.placeAt(0, 0);
    expect(scarecrow.hitters.size).toBe(1);
    h.setTraining(null);
    expect(scarecrow.hitters.size).toBe(0);
    h.setTraining({ scarecrow, face: 'left' } as unknown as Parameters<HeroSprite['setTraining']>[0]);
    h.placeAt(0, 0);
    h.destroy();
    expect(scarecrow.hitters.size).toBe(0);
  });
});
