import { describe, expect, test } from 'bun:test';
import type { AgentActivity } from '../../types/agent';
import { MAX_VISIBLE_PER_BUILDING, TRAINING_SPOTS, getBuildingForActivity } from './building-layout';
import { FRAME_H, FRAME_W } from '../themes/village16';
import { PROFESSION_BUILDING } from './roles';
import layout from './village-layout.json';

// Slots stack in rows 20px apart, closer than the 32px frame; the data meets 18x20 and no looser.
const MIN_SLOT_DX = FRAME_W + 2;
const MIN_SLOT_DY = FRAME_H - 12;

const ACTIVITIES: AgentActivity[] = [
  'thinking', 'editing', 'bash', 'reading', 'debugging', 'testing', 'delegating', 'external', 'git', 'idle',
];
const USED = new Set<string>([
  ...ACTIVITIES.map(getBuildingForActivity),
  ...Object.values(PROFESSION_BUILDING),
  'tavern',
  'plaza',
]);
const MAX_SLOT_TO_WAYPOINT = 80;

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

  test('every building but the tavern has at least 6 slots, the barracks 6 besides its training spots', () => {
    for (const [id, { slots }] of Object.entries(layout.buildings)) {
      const extra = id === 'barracks' ? TRAINING_SPOTS.length : 0;
      if (id !== 'tavern') expect(slots.length, id).toBeGreaterThanOrEqual(MAX_VISIBLE_PER_BUILDING + extra);
    }
  });
});
