import { isSubagentAgent, type AgentActivity, type AgentState, type HeroColor } from '../../types/agent';
import { getBuildingForActivity, type BuildingId } from './building-layout';

export type Profession =
  | 'carpenter' | 'blacksmith' | 'alchemist' | 'mage' | 'sage' | 'knight' | 'writer' | 'peasant'
  | 'baker' | 'merchant' | 'gravedigger' | 'farmer';
export type Critter = 'chicken' | 'bird' | 'dog' | 'owl' | 'cat';
export type HeroAction = 'hammer' | 'saw' | 'stir' | 'cast' | 'gaze' | 'slash' | 'write' | 'bake' | 'sell' | 'dig' | 'farm' | 'pin';

/** Sessions wear the whole outfit in the project color; workers only a trim. */
export type Outfit = 'full' | 'trim';
export type Body = 'man' | 'woman';
export interface PersonLook { kind: 'person'; role: Profession; body: Body; color: HeroColor; outfit: Outfit }
export type HeroLook = PersonLook | { kind: 'critter'; critter: Critter };

const PROFESSION_BY_TYPE: Record<string, Profession> = {
  'implementer': 'carpenter',
  'cavecrew-builder': 'carpenter',
  'feature-implementer': 'baker',
  'primitive-porter': 'baker',
  'contract-syncer': 'merchant',
  'build-fixer': 'blacksmith',
  'tester': 'alchemist',
  'rpo-test-executor': 'alchemist',
  'reviewer': 'mage',
  'parity-reviewer': 'mage',
  'phase-validator': 'mage',
  'delivery-checker': 'mage',
  'code-reviewer': 'mage',
  'cavecrew-reviewer': 'mage',
  'system-expert': 'sage',
  'legacy-analyst': 'gravedigger',
  'incident-analyst': 'gravedigger',
  'security-reviewer': 'knight',
  'scribe': 'writer',
  'email-writer': 'writer',
  'timekeeper': 'writer',
  'docs-keeper': 'farmer',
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
  baker: 'bakery',
  merchant: 'stall',
  gravedigger: 'cemetery',
  farmer: 'farm',
};

const PROFESSION_ACTION: Record<Profession, HeroAction | null> = {
  carpenter: 'saw',
  blacksmith: 'hammer',
  alchemist: 'stir',
  mage: 'cast',
  sage: 'gaze',
  knight: 'slash',
  writer: 'write',
  peasant: null,
  baker: 'bake',
  merchant: 'sell',
  gravedigger: 'dig',
  farmer: 'farm',
};

const hasOwn = (table: object, key: string): boolean => Object.prototype.hasOwnProperty.call(table, key);

/** Plugin agents come as `plugin:type`; the tables only know the type. */
const bareType = (type: string): string => type.slice(type.lastIndexOf(':') + 1) || type;

const professionFor = (type: string): Profession | undefined => {
  const bare = bareType(type);
  return hasOwn(PROFESSION_BY_TYPE, bare) ? PROFESSION_BY_TYPE[bare] : undefined;
};

/** Trades with a single sheet: the knight's closed helmet fits both. */
const SINGLE_BODY: readonly Profession[] = ['knight'];
export const bodiesOf = (role: Profession): readonly Body[] => (SINGLE_BODY.includes(role) ? ['man'] : ['man', 'woman']);

/** An even draw from the id, so a villager looks the same after a reload and in every panel. */
export function bodyFor(id: string, role: Profession): Body {
  const bodies = bodiesOf(role);
  const sum = [...id].reduce((total, char) => total + char.charCodeAt(0), 0);
  return bodies[sum % bodies.length]!;
}

const personLook = (id: string, role: Profession, color: HeroColor, outfit: Outfit): PersonLook =>
  ({ kind: 'person', role, body: bodyFor(id, role), color, outfit });

/** Villager by the session's agent, worker for a depth-1 subagent with its own role, critter otherwise. */
export function lookForAgent(
  agent: Pick<AgentState, 'id' | 'isSubagent' | 'depth' | 'subagentType' | 'heroColor' | 'agentSetting'>,
): HeroLook {
  if (!isSubagentAgent(agent)) {
    return personLook(agent.id, professionFor(agent.agentSetting ?? '') ?? 'peasant', agent.heroColor, 'full');
  }
  const type = bareType(agent.subagentType ?? '');
  const critter = hasOwn(CRITTER_BY_TYPE, type) ? CRITTER_BY_TYPE[type] : undefined;
  if ((agent.depth ?? 1) >= 2 || type === '' || critter !== undefined) {
    return { kind: 'critter', critter: critter ?? 'chicken' };
  }
  return personLook(agent.id, professionFor(type) ?? 'peasant', agent.heroColor, 'trim');
}

export interface Destination {
  building: BuildingId;
  /** Walk in and disappear at the door. */
  inside: boolean;
}

/** Workers stay at their trade; sessions walk by the tool in use. */
export const isWorker = (look: PersonLook): boolean => look.outfit === 'trim';

/** What a peasant session does at each building; the castle and the post office have none. */
const BUILDING_ACTION: Partial<Record<BuildingId, HeroAction>> = {
  workshop: 'saw',
  forge: 'hammer',
  lab: 'stir',
  library: 'write',
  tower: 'cast',
  board: 'pin',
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
  return look.kind === 'critter' ? `critter-${look.critter}` : `${look.role}-${look.body}-${look.color}-${look.outfit}`;
}

/** What a hero does in front of its building while it works; null stands still. */
export function actionFor(look: HeroLook, activity: AgentActivity): HeroAction | null {
  if (look.kind === 'critter') return null;
  if (isWorker(look)) return PROFESSION_ACTION[look.role];
  const action = BUILDING_ACTION[getBuildingForActivity(activity)] ?? null;
  // Only the peasant is drawn at every trade; the others bring their own to any workshop.
  return action === null || action === 'pin' || look.role === 'peasant' ? action : PROFESSION_ACTION[look.role];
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
