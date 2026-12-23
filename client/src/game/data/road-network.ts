import layout from './village-layout.json';

export interface Point {
  x: number;
  y: number;
}

/** Legs longer than this get subdivided so heroes walk in small steps instead of one long glide. */
const SUBDIVIDE_ABOVE = 40;
/** Target spacing between interpolated waypoints along a long leg. */
const SUBDIVIDE_STEP = 25;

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

function bfs(startIdx: number, endIdx: number): number[] {
  if (startIdx === endIdx) return [startIdx];
  const visited = new Set<number>([startIdx]);
  const queue: number[][] = [[startIdx]];
  while (queue.length > 0) {
    const path = queue.shift()!;
    const current = path[path.length - 1]!;
    for (const neighbor of activeAdjacency.get(current) ?? []) {
      if (neighbor === endIdx) return [...path, neighbor];
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push([...path, neighbor]);
      }
    }
  }
  return [startIdx, endIdx];
}

export function findRoadPath(from: Point, to: Point): Point[] {
  const waypointPath = bfs(nearestWaypoint(from), nearestWaypoint(to));
  const coarse: Point[] = [from];
  for (const idx of waypointPath) {
    const wp = activeWaypoints[idx]!;
    if (dist(coarse[coarse.length - 1]!, wp) > 10) coarse.push(wp);
  }
  if (dist(coarse[coarse.length - 1]!, to) > 10) coarse.push(to);

  const out: Point[] = [coarse[0]!];
  for (let i = 1; i < coarse.length; i++) {
    out.push(...interpolateSegment(coarse[i - 1]!, coarse[i]!));
  }
  return out;
}
