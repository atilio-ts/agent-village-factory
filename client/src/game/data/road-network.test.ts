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

  test('two spots on one street never walk out to a waypoint past them and back', () => {
    setRoadNetwork([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }], [[0, 1], [1, 2]]);
    const path = findRoadPath({ x: 150, y: 8 }, { x: 120, y: 8 });
    for (const p of path) expect(p.x >= 120 && p.x <= 150).toBe(true);
  });

  test('enters a spot straight from the street beside it, not across its neighbours', () => {
    setRoadNetwork([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }], [[0, 1], [1, 2]]);
    const path = findRoadPath({ x: 0, y: 0 }, { x: 140, y: 18 });
    expect(path[path.length - 2]).toEqual({ x: 140, y: 0 });
    expect(path[path.length - 1]).toEqual({ x: 140, y: 18 });
  });

  test('two spots beside one stretch of street go down to it and never past either spot', () => {
    setRoadNetwork([{ x: 0, y: 0 }, { x: 400, y: 0 }], [[0, 1]]);
    const path = findRoadPath({ x: 250, y: 18 }, { x: 350, y: 18 });
    expect(path[1]).toEqual({ x: 250, y: 0 });
    expect(path[path.length - 2]).toEqual({ x: 350, y: 0 });
    for (const p of path) expect(p.x >= 250 && p.x <= 350).toBe(true);
  });

  test('a walker on a street leaves along it, not diagonally to a waypoint of another street', () => {
    setRoadNetwork(
      [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 100, y: 30 }, { x: 100, y: 200 }],
      [[0, 1], [0, 2], [2, 3]],
    );
    const path = findRoadPath({ x: 150, y: 0 }, { x: 100, y: 200 });
    for (const p of path) expect(p.y === 0 || p.x === 100 || p.y === 30 * (p.x / 100)).toBe(true);
    expect(path).toContainEqual({ x: 0, y: 0 });
  });

  test('no walk between spots or doors strays from the roads or crosses the king', () => {
    const points = [layout.spawn, ...Object.values(layout.buildings).flatMap((b) => [b.door, ...b.slots])];
    const edges = layout.edges as [number, number][];
    const onRoad = (p: { x: number; y: number }) => edges.some(([a, b]) => {
      const pa = layout.waypoints[a]!;
      const pb = layout.waypoints[b]!;
      const x = Math.max(Math.min(pa.x, pb.x), Math.min(Math.max(pa.x, pb.x), p.x));
      const y = Math.max(Math.min(pa.y, pb.y), Math.min(Math.max(pa.y, pb.y), p.y));
      return Math.abs(p.x - x) + Math.abs(p.y - y) <= 60;
    });
    for (const from of points) {
      for (const to of points) {
        for (const p of findRoadPath(from, to)) {
          expect(onRoad(p), `${from.x},${from.y} to ${to.x},${to.y} at ${p.x},${p.y}`).toBe(true);
          expect(Math.abs(p.x - layout.king.x) < 16 && Math.abs(p.y - layout.king.y) < 10).toBe(false);
        }
      }
    }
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
