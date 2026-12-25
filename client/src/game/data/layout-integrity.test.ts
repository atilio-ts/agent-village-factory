import { describe, expect, test } from 'bun:test';
import type { AgentActivity } from '../../types/agent';
import { getBuildingForActivity } from './building-layout';
import { PROFESSION_BUILDING } from './roles';
import layout from './village-layout.json';

const ACTIVITIES: AgentActivity[] = ['thinking', 'editing', 'bash', 'reading', 'debugging', 'reviewing', 'git', 'idle'];
const USED = new Set<string>([
  ...ACTIVITIES.map(getBuildingForActivity),
  ...Object.values(PROFESSION_BUILDING),
  'tavern',
  'plaza',
]);
const MAX_SLOT_TO_WAYPOINT = 140;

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

  test('every door is a waypoint', () => {
    for (const [id, { door }] of Object.entries(layout.buildings)) {
      expect(layout.waypoints.some((w) => w.x === door.x && w.y === door.y), id).toBe(true);
    }
  });

  test('the filler houses are on the road graph', () => {
    const ids = layout.waypoints.map((w) => (w as { id?: string }).id);
    expect(ids).toContain('house_nw');
    expect(ids).toContain('house_ne');
  });

  test('every slot is close to a waypoint', () => {
    for (const [id, { slots }] of Object.entries(layout.buildings)) {
      for (const s of slots) {
        const d = Math.min(...layout.waypoints.map((w) => Math.abs(w.x - s.x) + Math.abs(w.y - s.y)));
        expect(d, `${id} ${s.x},${s.y}`).toBeLessThanOrEqual(MAX_SLOT_TO_WAYPOINT);
      }
    }
  });

  test('every building but the tavern has at least 8 slots', () => {
    for (const [id, { slots }] of Object.entries(layout.buildings)) {
      if (id !== 'tavern') expect(slots.length, id).toBeGreaterThanOrEqual(8);
    }
  });
});
