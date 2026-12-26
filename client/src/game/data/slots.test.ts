import { describe, expect, test } from 'bun:test';
import { freeSpot, takeSpot } from './slots';

const knights = new Set(['k1', 'k2', 'k3']);
const isKnight = (id: string) => knights.has(id);

describe('takeSpot', () => {
  test('takes the first hole, so the others never shuffle along', () => {
    const slots = ['a', undefined, 'c'];
    takeSpot(slots, 'b', 0);
    expect(slots).toEqual(['a', 'b', 'c']);
    takeSpot(slots, 'd', 0);
    expect(slots).toEqual(['a', 'b', 'c', 'd']);
  });

  test('a hero already placed keeps its spot', () => {
    const slots = ['a', 'b'];
    takeSpot(slots, 'a', 0);
    expect(slots).toEqual(['a', 'b']);
  });

  test('spots before the first open one stay reserved', () => {
    const slots: Array<string | undefined> = ['k1'];
    takeSpot(slots, 'critter', 2);
    expect(slots).toEqual(['k1', undefined, 'critter']);
    takeSpot(slots, 'k2', 0);
    expect(slots).toEqual(['k1', 'k2', 'critter']);
  });
});

describe('freeSpot', () => {
  test('leaves a hole and trims the trailing ones', () => {
    const slots = ['a', 'b', 'c'];
    freeSpot(slots, 'b', 0, isKnight);
    expect(slots).toEqual(['a', undefined, 'c']);
    freeSpot(slots, 'c', 0, isKnight);
    expect(slots).toEqual(['a']);
  });

  test('a knight waiting in line takes the training spot just freed', () => {
    const slots = ['k1', 'k2', 'critter', 'k3'];
    freeSpot(slots, 'k1', 2, isKnight);
    expect(slots).toEqual(['k3', 'k2', 'critter']);
  });

  test('only knights move into a training spot', () => {
    const slots = ['k1', 'k2', 'critter'];
    freeSpot(slots, 'k2', 2, isKnight);
    expect(slots).toEqual(['k1', undefined, 'critter']);
  });

  test('freeing a street spot moves nobody', () => {
    const slots = ['k1', 'k2', 'k3', 'critter'];
    freeSpot(slots, 'k3', 2, isKnight);
    expect(slots).toEqual(['k1', 'k2', undefined, 'critter']);
  });
});
