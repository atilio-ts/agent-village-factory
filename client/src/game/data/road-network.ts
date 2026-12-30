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
/** A waypoint this close to the point being left or reached is the same place. */
const SAME_PLACE = 4;
/** Points this close across a street are on the same lane. */
const LANE_WIDTH = 12;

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
let activeEdges: [number, number][] = [];

/** Replace the walkable graph; the village layout is loaded by default. */
export function setRoadNetwork(waypoints: Point[], edges: [number, number][]): void {
  if (waypoints.length === 0) throw new Error('Road network needs at least one waypoint');
  for (const [a, b] of edges) {
    if (!(a in waypoints) || !(b in waypoints)) throw new Error(`Road edge ${a}-${b} points to a missing waypoint`);
  }
  activeWaypoints = waypoints;
  activeAdjacency = buildAdjacency(waypoints, edges);
  activeEdges = edges;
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

/** Drops a waypoint that lies past both neighbours along one lane, so nobody overshoots it and walks back. */
function trimOvershoots(pts: Point[]): Point[] {
  const out = [...pts];
  for (let i = 1; i < out.length - 1;) {
    const [a, b, c] = [out[i - 1]!, out[i]!, out[i + 1]!];
    const along = (k: 'x' | 'y') => (b[k] - a[k]) * (b[k] - c[k]) > 0;
    const lane = (k: 'x' | 'y') => Math.max(a[k], b[k], c[k]) - Math.min(a[k], b[k], c[k]) <= LANE_WIDTH;
    if ((lane('y') && along('x')) || (lane('x') && along('y'))) {
      out.splice(i, 1);
      i = Math.max(1, i - 1);
    } else i++;
  }
  return out;
}

function dist(a: Point, b: Point): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/** Closest point on any road, and the two waypoints that road runs between. */
function nearestOnRoad(p: Point): { at: Point; a: number; b: number } {
  let best = { at: activeWaypoints[0]!, a: 0, b: 0 };
  let bestDist = Infinity;
  for (const [a, b] of activeEdges) {
    const pa = activeWaypoints[a]!;
    const pb = activeWaypoints[b]!;
    const dx = pb.x - pa.x;
    const dy = pb.y - pa.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - pa.x) * dx + (p.y - pa.y) * dy) / len2));
    const at = { x: pa.x + t * dx, y: pa.y + t * dy };
    const d = dist(p, at);
    if (d < bestDist) { best = { at, a, b }; bestDist = d; }
  }
  return best;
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
  // Leave and arrive by the road beside each spot, stepping straight across, so nobody cuts over the neighbours.
  const leave = nearestOnRoad(from);
  const arrive = nearestOnRoad(to);
  let onRoad: Point[] = [];
  let shortest = Infinity;
  for (const a of [leave.a, leave.b]) {
    for (const b of [arrive.a, arrive.b]) {
      const pts = [leave.at, ...shortestPath(a, b).map((idx) => activeWaypoints[idx]!), arrive.at];
      const length = pts.slice(1).reduce((sum, p, i) => sum + dist(pts[i]!, p), 0);
      if (length < shortest) { onRoad = pts; shortest = length; }
    }
  }
  const coarse: Point[] = [from];
  for (const wp of onRoad) {
    if (dist(coarse[coarse.length - 1]!, wp) > SAME_PLACE) coarse.push(wp);
  }
  // The walk ends on the exact spot, even when a waypoint is a few pixels from it.
  const last = coarse.length - 1;
  if (last > 0 && dist(coarse[last]!, to) <= SAME_PLACE) coarse[last] = to;
  else coarse.push(to);

  const route = trimOvershoots(coarse);
  const out: Point[] = [route[0]!];
  for (let i = 1; i < route.length; i++) {
    out.push(...interpolateSegment(route[i - 1]!, route[i]!));
  }
  return out;
}
