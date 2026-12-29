import { describe, expect, test } from 'bun:test';
import type * as Phaser from 'phaser';
import { Scarecrow } from './Scarecrow';

function fakeScene(): { scene: Phaser.Scene; frames: number[] } {
  const frames: number[] = [];
  const sprite: Record<string, unknown> = { anims: { isPlaying: false } };
  const chain = () => sprite;
  for (const m of ['setOrigin', 'setScale', 'setDepth', 'destroy']) sprite[m] = chain;
  sprite.play = () => { (sprite.anims as { isPlaying: boolean }).isPlaying = true; return sprite; };
  sprite.stop = () => { (sprite.anims as { isPlaying: boolean }).isPlaying = false; return sprite; };
  sprite.setFrame = (f: number) => { frames.push(f); return sprite; };
  const scene = {
    anims: { exists: () => true, create: () => undefined, generateFrameNumbers: () => [] },
    add: { sprite: () => sprite },
  } as unknown as Phaser.Scene;
  return { scene, frames };
}

describe('Scarecrow', () => {
  test('stands still until a knight strikes it', () => {
    const { scene } = fakeScene();
    expect(new Scarecrow(scene, 0, 0).isShaking).toBe(false);
  });

  test('shakes while any knight strikes and rests once the last one stops', () => {
    const { scene, frames } = fakeScene();
    const s = new Scarecrow(scene, 0, 0);
    s.hit('a', true);
    s.hit('b', true);
    expect(s.isShaking).toBe(true);
    s.hit('a', false);
    expect(s.isShaking).toBe(true);
    s.hit('b', false);
    expect(s.isShaking).toBe(false);
    expect(frames.at(-1)).toBe(0);
  });

  test('a knight that stops twice does not stop another one', () => {
    const { scene } = fakeScene();
    const s = new Scarecrow(scene, 0, 0);
    s.hit('a', true);
    s.hit('b', false);
    expect(s.isShaking).toBe(true);
  });
});
