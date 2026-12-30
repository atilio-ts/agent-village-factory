import { describe, expect, test } from 'bun:test';
import type { AgentActivity } from '../../types/agent';
import { NATIVE_ZOOM } from '../themes/village16';
import { MAP_DENSITY, TRAINING_SPOTS, VIEW, getBuildingForActivity } from './building-layout';
import { PROFESSION_BUILDING } from './roles';
import layout from './village-layout.json';

// A hero is about 30px wide and 45px tall; a smith needs room for the anvil too.
const MIN_SLOT_DX = 30;
const MIN_SLOT_DY = 45;
const MIN_FORGE_DX = 48;
/** Spots at each building; the plaza has more and the barracks adds the training ground. */
const SPOTS_PER_BUILDING = 3;
const PLAZA_SPOTS = 6;

const ACTIVITIES: AgentActivity[] = [
  'thinking', 'editing', 'bash', 'reading', 'debugging', 'testing', 'delegating', 'external', 'git', 'idle',
];
const USED = new Set<string>([
  ...ACTIVITIES.map(getBuildingForActivity),
  ...Object.values(PROFESSION_BUILDING),
  'tavern',
  'plaza',
]);
/** The outer castle spot is 72px along the street and 16px off the lane. */
const MAX_SLOT_TO_WAYPOINT = 90;
/** The smiths set the minimum: any lower and their anvils leave the street. */
const MIN_SLOT_TO_ROAD = 10;

function ownWaypoint(buildingId: string) {
  const id = buildingId === 'plaza' ? 'plaza_s' : buildingId;
  const w = layout.waypoints.find((p) => (p as { id?: string }).id === id);
  if (!w) throw new Error(`no waypoint for ${buildingId}`);
  return w;
}

/** Distance from a knight spot to the nearest waypoint of the training ground. */
function toTrainingGround(s: { x: number; y: number }): number {
  const ways = layout.waypoints.filter((w) => (w as { id?: string }).id?.startsWith('training'));
  if (ways.length === 0) throw new Error('no training waypoint');
  return Math.min(...ways.map((w) => Math.abs(w.x - s.x) + Math.abs(w.y - s.y)));
}

function reachable(): Set<number> {
  const adj = new Map<number, number[]>();
  for (const [a, b] of layout.edges as [number, number][]) {
    adj.set(a, [...(adj.get(a) ?? []), b]);
    adj.set(b, [...(adj.get(b) ?? []), a]);
  }
  const seen = new Set<number>([0]);
  const stack = [0];
  while (stack.length > 0) {
    for (const n of adj.get(stack.pop()!) ?? []) {
      if (!seen.has(n)) { seen.add(n); stack.push(n); }
    }
  }
  return seen;
}

describe('village layout', () => {
  test('the road graph is connected', () => {
    expect(reachable().size).toBe(layout.waypoints.length);
  });

  test('every building the client uses is in the layout', () => {
    for (const id of USED) expect(Object.keys(layout.buildings)).toContain(id);
  });

  test('every door is the waypoint of its building', () => {
    for (const [id, { door }] of Object.entries(layout.buildings)) {
      const w = ownWaypoint(id);
      expect({ x: w.x, y: w.y }, id).toEqual(door);
    }
  });

  test('the market stall is filler on the road graph, with no spots of its own', () => {
    const ids = layout.waypoints.map((w) => (w as { id?: string }).id);
    expect(ids).toContain('stall');
    expect(Object.keys(layout.buildings)).not.toContain('stall');
  });

  test('every slot is close to the waypoint of its building', () => {
    for (const [id, { slots }] of Object.entries(layout.buildings)) {
      for (const s of slots) {
        const training = TRAINING_SPOTS.some((t) => t.x === s.x && t.y === s.y);
        const d = training ? toTrainingGround(s) : Math.abs(ownWaypoint(id).x - s.x) + Math.abs(ownWaypoint(id).y - s.y);
        expect(d, `${id} ${s.x},${s.y}`).toBeLessThanOrEqual(MAX_SLOT_TO_WAYPOINT);
      }
    }
  });

  test('no two slots overlap, even within a building', () => {
    const every = Object.entries(layout.buildings).flatMap(([id, { slots }]) => slots.map((s) => ({ id, ...s })));
    for (const [i, a] of every.entries()) {
      for (const b of every.slice(i + 1)) {
        const overlap = Math.abs(a.x - b.x) < MIN_SLOT_DX && Math.abs(a.y - b.y) < MIN_SLOT_DY;
        expect(overlap, `${a.id} ${a.x},${a.y} vs ${b.id} ${b.x},${b.y}`).toBe(false);
      }
    }
  });

  test('every building but the tavern has its spots, the barracks also those of the training ground', () => {
    for (const [id, { slots }] of Object.entries(layout.buildings)) {
      const extra = id === 'barracks' ? TRAINING_SPOTS.length : 0;
      const expected = id === 'tavern' ? 0 : id === 'plaza' ? PLAZA_SPOTS : SPOTS_PER_BUILDING + extra;
      expect(slots.length, id).toBe(expected);
    }
    expect(TRAINING_SPOTS.length).toBe(4);
  });

  test('no road runs over a spot, so walkers pass beside those standing there', () => {
    for (const [id, { slots }] of Object.entries(layout.buildings)) {
      for (const s of slots) {
        for (const [a, b] of layout.edges as [number, number][]) {
          const pa = layout.waypoints[a]!;
          const pb = layout.waypoints[b]!;
          const dx = s.x - Math.max(Math.min(pa.x, pb.x), Math.min(Math.max(pa.x, pb.x), s.x));
          const dy = s.y - Math.max(Math.min(pa.y, pb.y), Math.min(Math.max(pa.y, pb.y), s.y));
          expect(Math.hypot(dx, dy), `${id} ${s.x},${s.y} on road ${a}-${b}`).toBeGreaterThanOrEqual(MIN_SLOT_TO_ROAD);
        }
      }
    }
  });

  test('smiths stand in one row with room for the anvils', () => {
    const slots = [...layout.buildings.forge.slots].sort((a, b) => a.x - b.x);
    for (const [i, b] of slots.slice(1).entries()) {
      expect(b.y).toBe(slots[i]!.y);
      expect(b.x - slots[i]!.x).toBeGreaterThanOrEqual(MIN_FORGE_DX);
    }
  });

  test('every spot is inside the part of the map the camera frames', () => {
    for (const s of [layout.king, ...layout.scarecrows, ...Object.values(layout.buildings).flatMap((b) => b.slots)]) {
      expect(s.x > VIEW.x && s.x < VIEW.x + VIEW.width && s.y > VIEW.y && s.y < VIEW.y + VIEW.height, `${s.x},${s.y}`).toBe(true);
    }
  });

  test('the map is stored at the density of the characters', () => {
    expect(MAP_DENSITY).toBe(NATIVE_ZOOM);
  });
});
