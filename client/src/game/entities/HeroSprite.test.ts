import { describe, expect, test } from 'bun:test';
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

function fakeScene(): Phaser.Scene {
  return {
    anims: { exists: () => true, create: () => undefined, generateFrameNumbers: () => [] },
    add: { sprite: fakeObject, image: fakeObject, ellipse: fakeObject, rectangle: fakeObject },
    time: { delayedCall: () => ({ remove: () => undefined }) },
    tweens: { add: () => ({ stop: () => undefined }) },
  } as unknown as Phaser.Scene;
}

const knight: HeroLook = { kind: 'person', role: 'knight', color: 'blue' };
const smith: HeroLook = { kind: 'person', role: 'blacksmith', color: 'blue' };

function hero(look: HeroLook, status: 'active' | 'idle', activity: 'thinking' | 'bash' | 'idle'): HeroSprite {
  const h = new HeroSprite(fakeScene(), 'a', look, 0, 0);
  h.setActivity(activity);
  h.setStatus(status);
  return h;
}

describe('HeroSprite.isBusy', () => {
  test('a knight thinking in place lets the loop sleep', () => {
    expect(hero(knight, 'active', 'thinking').isBusy).toBe(false);
  });

  test('a worker doing its trade keeps the loop awake', () => {
    expect(hero(smith, 'active', 'bash').isBusy).toBe(true);
  });

  test('an active skill aura keeps a still knight awake', () => {
    const h = hero(knight, 'active', 'thinking');
    h.setActiveSkill('review');
    expect(h.isBusy).toBe(true);
  });

  test('an idle hero is quiet', () => {
    expect(hero(smith, 'idle', 'idle').isBusy).toBe(false);
  });

  test('a recent error keeps the loop awake only while the hero is visible', () => {
    const h = hero(knight, 'idle', 'idle');
    h.setErrorTimestamp(Date.now());
    expect(h.isBusy).toBe(true);
    h.setInside(true, true);
    expect(h.isBusy).toBe(false);
  });

  test('walking keeps the loop awake', () => {
    const h = hero(knight, 'idle', 'idle');
    h.moveTo(200, 0, 'idle');
    expect(h.isBusy).toBe(true);
  });

  test('placing a hero on its spot skips the walk', () => {
    const h = hero(knight, 'idle', 'idle');
    h.moveTo(200, 0, 'idle');
    h.placeAt(40, 20);
    expect([h.x, h.y, h.isBusy]).toEqual([40, 20, false]);
  });
});
