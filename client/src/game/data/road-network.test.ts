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

  test('takes the shortest route, not the one with fewest stops', () => {
    // 0 -> 3 directly is one long leg; 0 -> 1 -> 2 -> 3 is shorter overall.
    setRoadNetwork(
      [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }, { x: 300, y: 0 }, { x: 150, y: 400 }],
      [[0, 4], [4, 3], [0, 1], [1, 2], [2, 3]],
    );
    const path = findRoadPath({ x: 0, y: 0 }, { x: 300, y: 0 });
    for (const p of path) expect(p.y).toBe(0);
  });

  test('ends on the exact target even when a waypoint is a few pixels away', () => {
    setRoadNetwork([{ x: 0, y: 0 }, { x: 200, y: 0 }], [[0, 1]]);
    const path = findRoadPath({ x: 0, y: 0 }, { x: 191, y: 0 });
    expect(path[path.length - 1]).toEqual({ x: 191, y: 0 });
  });

  test('moves between spots around the same waypoint without leaving for the road', () => {
    setRoadNetwork([{ x: 0, y: 0 }, { x: 200, y: 0 }], [[0, 1]]);
    expect(findRoadPath({ x: 191, y: 14 }, { x: 209, y: 14 })).toEqual([{ x: 191, y: 14 }, { x: 209, y: 14 }]);
    expect(findRoadPath({ x: 191, y: 14 }, { x: 191, y: 14 })).toEqual([{ x: 191, y: 14 }, { x: 191, y: 14 }]);
  });

  test('far points sharing a waypoint still go by the road', () => {
    setRoadNetwork([{ x: 0, y: 0 }, { x: 400, y: 0 }], [[0, 1]]);
    expect(findRoadPath({ x: -60, y: 60 }, { x: 60, y: 60 })).toContainEqual({ x: 0, y: 0 });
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
