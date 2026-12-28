import layout from './village-layout.json';

export interface Point {
  x: number;
  y: number;
}

/** Legs longer than this get subdivided so heroes walk in small steps instead of one long glide. */
const SUBDIVIDE_ABOVE = 40;
/** Target spacing between interpolated waypoints along a long leg. */
const SUBDIVIDE_STEP = 25;
/** Farther apart than this, two points sharing a nearest waypoint still go by the road, so nobody cuts through a building. */
const SHORTCUT_MAX = 80;

function buildAdjacency(waypoints: Point[], edges: [number, number][]): Map<number, number[]> {
  const adj: Map<number, number[]> = new Map();
  for (let i = 0; i < waypoints.length; i++) adj.set(i, []);
  for (const [a, b] of edges) {
    adj.get(a)?.push(b);
    adj.get(b)?.push(a);
  }
  return adj;
}

let activeWaypoints: Point[] = [];
let activeAdjacency: Map<number, number[]> = new Map();

/** Replace the walkable graph; the village layout is loaded by default. */
export function setRoadNetwork(waypoints: Point[], edges: [number, number][]): void {
  if (waypoints.length === 0) throw new Error('Road network needs at least one waypoint');
  for (const [a, b] of edges) {
    if (!(a in waypoints) || !(b in waypoints)) throw new Error(`Road edge ${a}-${b} points to a missing waypoint`);
  }
  activeWaypoints = waypoints;
  activeAdjacency = buildAdjacency(waypoints, edges);
}

setRoadNetwork(layout.waypoints, layout.edges as [number, number][]);

function interpolateSegment(a: Point, b: Point): Point[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len <= SUBDIVIDE_ABOVE) return [{ x: b.x, y: b.y }];
  const steps = Math.max(2, Math.round(len / SUBDIVIDE_STEP));
  const out: Point[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    out.push({ x: a.x + t * dx, y: a.y + t * dy });
  }
  return out;
}

function dist(a: Point, b: Point): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function nearestWaypoint(p: Point): number {
  let best = 0;
  let bestDist = dist(p, activeWaypoints[0]!);
  for (let i = 1; i < activeWaypoints.length; i++) {
    const d = dist(p, activeWaypoints[i]!);
    if (d < bestDist) { best = i; bestDist = d; }
  }
  return best;
}

// shortcut: O(n²) Dijkstra without a heap, fine for a village of ~100 waypoints; add a heap if graphs grow to thousands.
function shortestPath(startIdx: number, endIdx: number): number[] {
  if (startIdx === endIdx) return [startIdx];
  const n = activeWaypoints.length;
  const best = new Array<number>(n).fill(Infinity);
  const prev = new Array<number>(n).fill(-1);
  const done = new Array<boolean>(n).fill(false);
  best[startIdx] = 0;
  for (;;) {
    let current = -1;
    for (let i = 0; i < n; i++) {
      if (!done[i] && best[i]! < Infinity && (current < 0 || best[i]! < best[current]!)) current = i;
    }
    if (current < 0) return [startIdx, endIdx];
    if (current === endIdx) break;
    done[current] = true;
    for (const neighbor of activeAdjacency.get(current) ?? []) {
      const d = best[current]! + dist(activeWaypoints[current]!, activeWaypoints[neighbor]!);
      if (d < best[neighbor]!) { best[neighbor] = d; prev[neighbor] = current; }
    }
  }
  const path = [endIdx];
  while (path[0] !== startIdx) path.unshift(prev[path[0]!]!);
  return path;
}

export function findRoadPath(from: Point, to: Point): Point[] {
  const start = nearestWaypoint(from);
  const end = nearestWaypoint(to);
  // Two nearby spots around the same waypoint (slots in front of one building): step straight across.
  if (start === end && dist(from, to) <= SHORTCUT_MAX) return [from, ...interpolateSegment(from, to)];
  const coarse: Point[] = [from];
  for (const idx of shortestPath(start, end)) {
    const wp = activeWaypoints[idx]!;
    if (dist(coarse[coarse.length - 1]!, wp) > 10) coarse.push(wp);
  }
  // A waypoint next to the target stands in for it on the way, but the walk ends on the exact spot.
  const last = coarse.length - 1;
  if (last > 0 && dist(coarse[last]!, to) <= 10) coarse[last] = to;
  else coarse.push(to);

  const out: Point[] = [coarse[0]!];
  for (let i = 1; i < coarse.length; i++) {
    out.push(...interpolateSegment(coarse[i - 1]!, coarse[i]!));
  }
  return out;
}
