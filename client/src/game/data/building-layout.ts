import type { AgentActivity } from '../../types/agent';
import type { Point } from './road-network';
import layout from './village-layout.json';

export type BuildingId = keyof typeof layout.buildings;

export const WORLD_WIDTH = layout.width;
export const WORLD_HEIGHT = layout.height;

/** South gate, where heroes first appear before walking into the village. */
export const VILLAGE_GATE: Point = layout.spawn;
export const KING_SPOT: Point = layout.king;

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
