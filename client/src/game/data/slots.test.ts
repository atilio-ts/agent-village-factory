import { describe, expect, test } from 'bun:test';
import { freeSpot, promoteWaiting, shownSpots, spotPlacement, takeSpot, waitsInside } from './slots';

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

describe('promoteWaiting', () => {
  test('the first hero waiting out of sight takes a visible hole', () => {
    const slots = ['a', undefined, 'c', 'd', 'e'];
    promoteWaiting(slots, 0, 3);
    expect(slots).toEqual(['a', 'd', 'c', undefined, 'e']);
  });

  test('holes before the first open spot stay for knights', () => {
    const slots = [undefined, 'a', 'b'];
    promoteWaiting(slots, 1, 2);
    expect(slots).toEqual([undefined, 'a', 'b']);
  });

  test('trims the trailing holes it leaves', () => {
    const slots = [undefined, 'a', 'b'];
    promoteWaiting(slots, 0, 2);
    expect(slots).toEqual(['b', 'a']);
  });
});

describe('shownSpots and waitsInside', () => {
  test('reserved spots come on top of the visible ones, up to the spots there are', () => {
    expect(shownSpots(0, 12, 6)).toBe(6);
    expect(shownSpots(6, 12, 6)).toBe(12);
    expect(shownSpots(4, 8, 6)).toBe(8);
  });

  test('only heroes past the shown spots wait inside', () => {
    const slots = ['a', undefined, 'c'];
    expect(waitsInside(slots, 'a', 2)).toBe(false);
    expect(waitsInside(slots, 'c', 2)).toBe(true);
    expect(waitsInside(slots, 'gone', 2)).toBe(false);
  });

  test('a knight freed from training moves before anyone is promoted past him', () => {
    const slots = ['k1', 'k2', 'a', 'b', 'k3'];
    freeSpot(slots, 'k1', 2, isKnight);
    promoteWaiting(slots, 2, 4);
    expect(slots).toEqual(['k3', 'k2', 'a', 'b']);
  });
});

describe('spotPlacement', () => {
  test('a hero past the shown spots goes inside, and one already hidden stays out of sight', () => {
    expect(spotPlacement(6, 6, false)).toEqual({ inside: true, staysHidden: false, comesOut: false });
    expect(spotPlacement(6, 6, true)).toEqual({ inside: true, staysHidden: true, comesOut: false });
  });

  test('a hidden hero given a shown spot comes out; a visible one just walks', () => {
    expect(spotPlacement(2, 6, true)).toEqual({ inside: false, staysHidden: false, comesOut: true });
    expect(spotPlacement(2, 6, false)).toEqual({ inside: false, staysHidden: false, comesOut: false });
  });
});
