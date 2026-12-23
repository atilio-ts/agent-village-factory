import { afterEach, describe, test, expect } from 'bun:test';
import { findRoadPath, setRoadNetwork } from './road-network';
import layout from './village-layout.json';

afterEach(() => {
  setRoadNetwork(layout.waypoints, layout.edges as [number, number][]);
});

describe('findRoadPath', () => {
  test('rejects an edge to a missing waypoint', () => {
    expect(() => setRoadNetwork([{ x: 0, y: 0 }], [[0, 1]])).toThrow();
  });

  test('long straight leg produces many interpolated output points', () => {
    setRoadNetwork([{ x: 0, y: 0 }, { x: 500, y: 0 }], [[0, 1]]);
    expect(findRoadPath({ x: 0, y: 0 }, { x: 500, y: 0 }).length).toBeGreaterThanOrEqual(15);
  });

  test('short leg produces minimal output points', () => {
    setRoadNetwork([{ x: 0, y: 0 }, { x: 20, y: 0 }], [[0, 1]]);
    expect(findRoadPath({ x: 0, y: 0 }, { x: 20, y: 0 }).length).toBeLessThanOrEqual(3);
  });

  test('walks along the graph instead of cutting corners', () => {
    setRoadNetwork([{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 200 }], [[0, 1], [1, 2]]);
    const path = findRoadPath({ x: 0, y: 0 }, { x: 200, y: 200 });
    expect(path).toContainEqual({ x: 200, y: 0 });
    for (const p of path) expect(p.x === 200 || p.y === 0).toBe(true);
  });

  test('every building door of the village is reachable from the spawn', () => {
    for (const { door } of Object.values(layout.buildings)) {
      const path = findRoadPath(layout.spawn, door);
      expect(path[path.length - 1]).toEqual(door);
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1]!;
        const b = path[i]!;
        expect(a.x === b.x || a.y === b.y).toBe(true);
      }
    }
  });
});
