import type { AgentActivity } from '../../types/agent';
import type { Point } from './road-network';
import layout from './village-layout.json';

export type BuildingId = keyof typeof layout.buildings;

export const WORLD_WIDTH = layout.width;
export const WORLD_HEIGHT = layout.height;

/** South gate, where heroes first appear before walking into the village. */
export const VILLAGE_GATE: Point = layout.spawn;
export const KING_SPOT: Point = layout.king;

/** Training dummies by the barracks, each with any number of knight spots around it. */
export const SCARECROWS: ReadonlyArray<{ x: number; y: number; spots: Point[] }> = layout.scarecrows;

/** Every knight spot, scarecrow by scarecrow; the barracks spots start with these. */
export const TRAINING_SPOTS: ReadonlyArray<Point> = SCARECROWS.flatMap((s) => s.spots);

/** Most heroes standing at one building; the rest wait inside. Knights on the training ground do not count. */
export const MAX_VISIBLE_PER_BUILDING = 6;

export interface Training { scarecrow: number; face: 'right' | 'left' | 'up' }

/** The scarecrow a knight standing on this spot trains on, facing it; null for any other spot. */
export function trainingAt(spot: Point): Training | null {
  for (const [i, s] of SCARECROWS.entries()) {
    if (s.spots.some((p) => p.x === spot.x && p.y === spot.y)) {
      return { scarecrow: i, face: spot.x === s.x ? 'up' : spot.x < s.x ? 'right' : 'left' };
    }
  }
  return null;
}

export function getBuildingDoor(id: BuildingId): Point {
  return layout.buildings[id].door;
}

/** Free spots in front of the door, nearest first; the tavern has none since heroes go inside. */
export function getBuildingSlots(id: BuildingId): Point[] {
  return layout.buildings[id].slots;
}

const BUILDING_FOR_ACTIVITY: Record<AgentActivity, BuildingId> = {
  thinking: 'castle',
  editing: 'workshop',
  bash: 'forge',
  reading: 'library',
  debugging: 'forge',
  testing: 'lab',
  delegating: 'board',
  external: 'post',
  git: 'library',
  // Status, not activity, sends agents to the tavern; an active session between tools waits at the castle.
  idle: 'castle',
};

export function getBuildingForActivity(activity: AgentActivity): BuildingId {
  return BUILDING_FOR_ACTIVITY[activity];
}
