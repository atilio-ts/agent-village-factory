import { describe, expect, test } from 'bun:test';
import { KING_SPOT, MAX_VISIBLE_PER_BUILDING, SCARECROWS, TRAINING_SPOTS, VILLAGE_GATE, getBuildingDoor, getBuildingSlots, trainingAt, type BuildingId } from './building-layout';
import { findRoadPath } from './road-network';
import layout from './village-layout.json';

describe('building spots', () => {
  const ids = Object.keys(layout.buildings).filter((id) => id !== 'tavern') as BuildingId[];

  test('every building but the tavern has room for a crowd', () => {
    for (const id of ids) expect(getBuildingSlots(id).length).toBeGreaterThanOrEqual(MAX_VISIBLE_PER_BUILDING);
  });

  test('spots never overlap each other or the king', () => {
    for (const id of ids) {
      const spots = getBuildingSlots(id);
      for (const [i, a] of spots.entries()) {
        expect(Math.abs(a.x - KING_SPOT.x) + Math.abs(a.y - KING_SPOT.y)).toBeGreaterThanOrEqual(18);
        for (const b of spots.slice(i + 1)) expect(Math.abs(a.x - b.x) >= 18 || Math.abs(a.y - b.y) >= 20).toBe(true);
      }
    }
  });

  test('every spot is reached by the road from the gate', () => {
    for (const id of ids) {
      for (const spot of getBuildingSlots(id)) {
        const path = findRoadPath(VILLAGE_GATE, spot);
        expect(path[path.length - 1]).toEqual(spot);
      }
    }
  });
});

describe('training ground', () => {
  test('the barracks spots start with every training spot, scarecrow by scarecrow', () => {
    const slots = getBuildingSlots('barracks');
    expect(SCARECROWS.length).toBeGreaterThanOrEqual(2);
    expect(slots.slice(0, TRAINING_SPOTS.length)).toEqual([...TRAINING_SPOTS]);
    SCARECROWS.forEach((scarecrow, i) => {
      for (const spot of scarecrow.spots) {
        expect(trainingAt(spot)).toEqual({ scarecrow: i, face: spot.x === scarecrow.x ? 'up' : spot.x < scarecrow.x ? 'right' : 'left' });
      }
    });
  });

  test('the other spots are plain standing places', () => {
    const slots = getBuildingSlots('barracks');
    for (const spot of slots.slice(TRAINING_SPOTS.length)) expect(trainingAt(spot)).toBeNull();
    expect(trainingAt(getBuildingSlots('forge')[0]!)).toBeNull();
  });

  test('a knight reaches its training spot from the barracks without going round by the gate', () => {
    for (const spot of TRAINING_SPOTS) {
      const path = findRoadPath(getBuildingSlots('barracks')[TRAINING_SPOTS.length]!, spot);
      expect(path.some((p) => p.x === VILLAGE_GATE.x && p.y === VILLAGE_GATE.y)).toBe(false);
    }
  });

  test('no knight walks through a scarecrow on its way to the outer spots', () => {
    for (const scarecrow of SCARECROWS) {
      for (const spot of scarecrow.spots) {
        const path = findRoadPath(getBuildingDoor('barracks'), spot);
        const crosses = path.some((p) => Math.abs(p.x - scarecrow.x) < 8 && Math.abs(p.y - scarecrow.y) < 3);
        expect(crosses, `${spot.x},${spot.y}`).toBe(false);
      }
    }
  });
});
