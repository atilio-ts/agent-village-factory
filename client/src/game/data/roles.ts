import { isSubagentAgent, type AgentActivity, type AgentState, type HeroColor } from '../../types/agent';
import { getBuildingForActivity, type BuildingId } from './building-layout';

export type Profession = 'carpenter' | 'blacksmith' | 'scribe' | 'guard' | 'herald' | 'peasant';
export type PersonRole = 'king' | 'knight' | Profession;
export type Critter = 'chicken' | 'bird' | 'dog' | 'owl' | 'cat';
export type HeroAction = 'read' | 'hammer' | 'saw' | 'scroll' | 'guard';

export type HeroLook =
  | { kind: 'person'; role: PersonRole; color: HeroColor }
  | { kind: 'critter'; critter: Critter };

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

/** Knight for a session, worker for a depth-1 subagent with its own role, critter otherwise. */
export function lookForAgent(agent: Pick<AgentState, 'id' | 'isSubagent' | 'depth' | 'subagentType' | 'heroColor'>): HeroLook {
  if (!isSubagentAgent(agent)) return { kind: 'person', role: 'knight', color: agent.heroColor };
  const type = agent.subagentType ?? '';
  const critter = hasOwn(CRITTER_BY_TYPE, type) ? CRITTER_BY_TYPE[type] : undefined;
  if ((agent.depth ?? 1) >= 2 || type === '' || critter !== undefined) {
    return { kind: 'critter', critter: critter ?? 'chicken' };
  }
  const role = hasOwn(PROFESSION_BY_TYPE, type) ? PROFESSION_BY_TYPE[type] : undefined;
  return { kind: 'person', role: role ?? 'peasant', color: agent.heroColor };
}

export interface Destination {
  building: BuildingId;
  /** Walk in and disappear at the door. */
  inside: boolean;
}

/** Idle and finished agents rest in the tavern, waiting ones stand in the plaza, the rest go to work. */
export function destinationFor(
  agent: Pick<AgentState, 'status' | 'currentActivity'>,
  look: HeroLook,
  parentBuilding: BuildingId | undefined,
): Destination {
  if (agent.status === 'idle' || agent.status === 'completed' || agent.status === 'error') {
    return { building: 'tavern', inside: true };
  }
  if (agent.status === 'waiting') return { building: 'plaza', inside: false };
  if (look.kind === 'critter') {
    // A critter still at work does not follow its parent into the tavern.
    const follow = parentBuilding !== undefined && parentBuilding !== 'tavern' ? parentBuilding : undefined;
    return { building: follow ?? getBuildingForActivity(agent.currentActivity), inside: false };
  }
  if (look.role === 'knight' || look.role === 'king') return { building: getBuildingForActivity(agent.currentActivity), inside: false };
  return { building: PROFESSION_BUILDING[look.role], inside: false };
}

export function lookKey(look: HeroLook): string {
  return look.kind === 'critter' ? `critter-${look.critter}` : `${look.role}-${look.color}`;
}

/** What a hero does in front of its building while it works; null stands still. */
export function actionFor(look: HeroLook, activity: AgentActivity): HeroAction | null {
  if (look.kind === 'critter') return null;
  if (look.role === 'knight' || look.role === 'king') return ACTIVITY_ACTION[activity];
  return PROFESSION_ACTION[look.role];
}
