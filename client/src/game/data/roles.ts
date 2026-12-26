import { isSubagentAgent, type AgentActivity, type AgentState, type HeroColor } from '../../types/agent';
import { getBuildingForActivity, type BuildingId } from './building-layout';

export type Profession = 'carpenter' | 'blacksmith' | 'scribe' | 'guard' | 'herald' | 'peasant';
export type PersonRole = 'king' | Profession;
export type Critter = 'chicken' | 'bird' | 'dog' | 'owl' | 'cat';
export type HeroAction = 'read' | 'hammer' | 'saw' | 'scroll' | 'guard';

/** Sessions wear the whole outfit in the project color; workers only a trim. */
export type Outfit = 'full' | 'trim';
export interface PersonLook { kind: 'person'; role: PersonRole; color: HeroColor; outfit: Outfit }
export type HeroLook = PersonLook | { kind: 'critter'; critter: Critter };

export const KING_LOOK: PersonLook = { kind: 'person', role: 'king', color: 'purple', outfit: 'trim' };

const PROFESSION_BY_TYPE: Record<string, Profession> = {
  'implementer': 'carpenter',
  'feature-implementer': 'carpenter',
  'build-fixer': 'carpenter',
  'tester': 'blacksmith',
  'reviewer': 'scribe',
  'parity-reviewer': 'scribe',
  'phase-validator': 'scribe',
  'legacy-analyst': 'scribe',
  'system-expert': 'scribe',
  'security-reviewer': 'guard',
  'incident-analyst': 'guard',
  'scribe': 'herald',
  'docs-keeper': 'herald',
  'email-writer': 'herald',
  'timekeeper': 'herald',
};

/** Built-in agents with no role of their own: they show up as critters. */
const CRITTER_BY_TYPE: Record<string, Critter> = {
  'Explore': 'bird',
  'general-purpose': 'dog',
  'Plan': 'owl',
  'claude-code-guide': 'owl',
  'statusline-setup': 'chicken',
  'fork': 'cat',
};

export const PROFESSION_BUILDING: Record<Profession, BuildingId> = {
  carpenter: 'workshop',
  blacksmith: 'forge',
  scribe: 'library',
  guard: 'tower',
  herald: 'stall',
  peasant: 'castle',
};

const PROFESSION_ACTION: Record<Profession, HeroAction | null> = {
  carpenter: 'saw',
  blacksmith: 'hammer',
  scribe: 'read',
  guard: 'guard',
  herald: 'scroll',
  peasant: null,
};

const ACTIVITY_ACTION: Record<AgentActivity, HeroAction | null> = {
  reading: 'read',
  bash: 'hammer',
  editing: 'saw',
  git: 'scroll',
  reviewing: 'guard',
  debugging: 'guard',
  thinking: null,
  idle: null,
};

const hasOwn = (table: object, key: string): boolean => Object.prototype.hasOwnProperty.call(table, key);

const professionFor = (type: string): Profession | undefined =>
  hasOwn(PROFESSION_BY_TYPE, type) ? PROFESSION_BY_TYPE[type] : undefined;

/** Villager by the session's agent, worker for a depth-1 subagent with its own role, critter otherwise. */
export function lookForAgent(
  agent: Pick<AgentState, 'id' | 'isSubagent' | 'depth' | 'subagentType' | 'heroColor' | 'agentSetting'>,
): HeroLook {
  if (!isSubagentAgent(agent)) {
    return { kind: 'person', role: professionFor(agent.agentSetting ?? '') ?? 'peasant', color: agent.heroColor, outfit: 'full' };
  }
  const type = agent.subagentType ?? '';
  const critter = hasOwn(CRITTER_BY_TYPE, type) ? CRITTER_BY_TYPE[type] : undefined;
  if ((agent.depth ?? 1) >= 2 || type === '' || critter !== undefined) {
    return { kind: 'critter', critter: critter ?? 'chicken' };
  }
  return { kind: 'person', role: professionFor(type) ?? 'peasant', color: agent.heroColor, outfit: 'trim' };
}

export interface Destination {
  building: BuildingId;
  /** Walk in and disappear at the door. */
  inside: boolean;
}

/** Workers stay at their trade; sessions and the king walk by the tool in use. */
export const isWorker = (look: PersonLook): look is PersonLook & { role: Profession } =>
  look.outfit === 'trim' && look.role !== 'king';

/** Idle and finished agents rest in the tavern, those that need the user stand in the plaza, the rest go to work. */
export function destinationFor(
  agent: Pick<AgentState, 'status' | 'currentActivity' | 'permission'>,
  look: HeroLook,
  parentBuilding: BuildingId | undefined,
): Destination {
  if (agent.status === 'idle' || agent.status === 'completed') {
    return { building: 'tavern', inside: true };
  }
  if (agent.status === 'waiting' || agent.permission !== undefined) return { building: 'plaza', inside: false };
  if (look.kind === 'critter') {
    // A critter still at work does not follow its parent into the tavern.
    const follow = parentBuilding !== undefined && parentBuilding !== 'tavern' ? parentBuilding : undefined;
    return { building: follow ?? getBuildingForActivity(agent.currentActivity), inside: false };
  }
  if (isWorker(look)) return { building: PROFESSION_BUILDING[look.role], inside: false };
  return { building: getBuildingForActivity(agent.currentActivity), inside: false };
}

export function lookKey(look: HeroLook): string {
  return look.kind === 'critter' ? `critter-${look.critter}` : `${look.role}-${look.color}-${look.outfit}`;
}

/** What a hero does in front of its building while it works; null stands still. */
export function actionFor(look: HeroLook, activity: AgentActivity): HeroAction | null {
  if (look.kind === 'critter') return null;
  return isWorker(look) ? PROFESSION_ACTION[look.role] : ACTIVITY_ACTION[activity];
}

/** Finished agents stay around this long, enough to watch them walk into the tavern. */
export const DONE_HIDE_THRESHOLD_MS = 5 * 60 * 1000;

/** When the scene drops an agent; only completed ones go, and never before they had time to walk away. */
export function hideAt(agent: Pick<AgentState, 'status' | 'lastEvent' | 'completedAt'>): number | null {
  return agent.status === 'completed' ? (agent.completedAt ?? agent.lastEvent) + DONE_HIDE_THRESHOLD_MS : null;
}
