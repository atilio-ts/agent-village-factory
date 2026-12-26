import { isSubagentAgent, type AgentActivity, type AgentState, type HeroColor } from '../../types/agent';
import { getBuildingForActivity, type BuildingId } from './building-layout';

export type Profession = 'carpenter' | 'blacksmith' | 'alchemist' | 'mage' | 'sage' | 'knight' | 'writer' | 'peasant';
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
  'primitive-porter': 'carpenter',
  'contract-syncer': 'carpenter',
  'cavecrew-builder': 'carpenter',
  'build-fixer': 'blacksmith',
  'tester': 'alchemist',
  'rpo-test-executor': 'alchemist',
  'reviewer': 'mage',
  'parity-reviewer': 'mage',
  'phase-validator': 'mage',
  'delivery-checker': 'mage',
  'code-reviewer': 'mage',
  'cavecrew-reviewer': 'mage',
  'legacy-analyst': 'sage',
  'system-expert': 'sage',
  'security-reviewer': 'knight',
  'incident-analyst': 'knight',
  'scribe': 'writer',
  'email-writer': 'writer',
  'docs-keeper': 'writer',
  'timekeeper': 'writer',
};

/** Built-in agents with no role of their own: they show up as critters. */
const CRITTER_BY_TYPE: Record<string, Critter> = {
  'Explore': 'bird',
  'web-fetch': 'bird',
  'cavecrew-investigator': 'bird',
  'general-purpose': 'dog',
  'claude': 'dog',
  'Plan': 'owl',
  'claude-code-guide': 'owl',
  'statusline-setup': 'chicken',
  'fork': 'cat',
};

export const PROFESSION_BUILDING: Record<Profession, BuildingId> = {
  carpenter: 'workshop',
  blacksmith: 'forge',
  alchemist: 'lab',
  mage: 'tower',
  sage: 'tower',
  knight: 'barracks',
  writer: 'library',
  peasant: 'castle',
};

const PROFESSION_ACTION: Record<Profession, HeroAction | null> = {
  carpenter: 'saw',
  blacksmith: 'hammer',
  // Stand-ins until each trade gets its own animation.
  alchemist: 'read',
  mage: 'guard',
  sage: 'read',
  knight: 'guard',
  writer: 'read',
  peasant: null,
};

const hasOwn = (table: object, key: string): boolean => Object.prototype.hasOwnProperty.call(table, key);

/** Plugin agents come as `plugin:type`; the tables only know the type. */
const bareType = (type: string): string => type.slice(type.lastIndexOf(':') + 1) || type;

const professionFor = (type: string): Profession | undefined => {
  const bare = bareType(type);
  return hasOwn(PROFESSION_BY_TYPE, bare) ? PROFESSION_BY_TYPE[bare] : undefined;
};

/** Villager by the session's agent, worker for a depth-1 subagent with its own role, critter otherwise. */
export function lookForAgent(
  agent: Pick<AgentState, 'id' | 'isSubagent' | 'depth' | 'subagentType' | 'heroColor' | 'agentSetting'>,
): HeroLook {
  if (!isSubagentAgent(agent)) {
    return { kind: 'person', role: professionFor(agent.agentSetting ?? '') ?? 'peasant', color: agent.heroColor, outfit: 'full' };
  }
  const type = bareType(agent.subagentType ?? '');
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

/** The trade practised at each building; a session working there does that trade's action. */
const BUILDING_TRADE: Partial<Record<BuildingId, Profession>> = {
  workshop: 'carpenter',
  forge: 'blacksmith',
  lab: 'alchemist',
  library: 'writer',
  tower: 'mage',
  barracks: 'knight',
};

/** Where a working hero stands: workers at their trade, everyone else by the tool in use. */
const workBuilding = (look: PersonLook, activity: AgentActivity): BuildingId =>
  isWorker(look) ? PROFESSION_BUILDING[look.role] : getBuildingForActivity(activity);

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
  return { building: workBuilding(look, agent.currentActivity), inside: false };
}

export function lookKey(look: HeroLook): string {
  return look.kind === 'critter' ? `critter-${look.critter}` : `${look.role}-${look.color}-${look.outfit}`;
}

/** What a hero does in front of its building while it works; null stands still. */
export function actionFor(look: HeroLook, activity: AgentActivity): HeroAction | null {
  if (look.kind === 'critter') return null;
  if (isWorker(look)) return PROFESSION_ACTION[look.role];
  const trade = BUILDING_TRADE[getBuildingForActivity(activity)];
  return trade === undefined ? null : PROFESSION_ACTION[trade];
}

/** At the castle and the notice board a working hero stands with its back to the viewer. */
export function facesAway(look: HeroLook, activity: AgentActivity): boolean {
  if (look.kind === 'critter') return false;
  const building = workBuilding(look, activity);
  return building === 'castle' || building === 'board';
}

/** Finished agents stay around this long, enough to watch them walk into the tavern. */
export const DONE_HIDE_THRESHOLD_MS = 5 * 60 * 1000;

/** When the scene drops an agent; only completed ones go, and never before they had time to walk away. */
export function hideAt(agent: Pick<AgentState, 'status' | 'lastEvent' | 'completedAt'>): number | null {
  return agent.status === 'completed' ? (agent.completedAt ?? agent.lastEvent) + DONE_HIDE_THRESHOLD_MS : null;
}
