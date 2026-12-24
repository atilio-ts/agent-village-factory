import { describe, expect, test } from 'bun:test';
import { KING_SPOT, VILLAGE_GATE, getBuildingSlots, type BuildingId } from './building-layout';
import { findRoadPath } from './road-network';
import layout from './village-layout.json';

describe('building spots', () => {
  const ids = Object.keys(layout.buildings).filter((id) => id !== 'tavern') as BuildingId[];

  test('every building but the tavern has room for a crowd', () => {
    for (const id of ids) expect(getBuildingSlots(id).length).toBeGreaterThanOrEqual(8);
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
