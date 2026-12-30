import { describe, expect, test } from 'bun:test';
import type { AgentActivity } from '../../types/agent';
import { DONE_HIDE_THRESHOLD_MS, PROFESSION_BUILDING, actionFor, bodyFor, destinationFor, facesAway, hideAt, lookForAgent, lookKey } from './roles';

const session = { id: 's1', isSubagent: false, heroColor: 'teal' as const };
const agentSession = (agentSetting: string) => ({ ...session, agentSetting });
const sub = (subagentType: string | undefined, depth = 1) =>
  ({ id: 'agent-x', isSubagent: true, depth, subagentType, heroColor: 'red' as const });

describe('lookForAgent', () => {
  test('a session without an agent is a peasant in the full project color', () => {
    expect(lookForAgent(session)).toEqual({ kind: 'person', role: 'peasant', body: bodyFor('s1', 'peasant'), color: 'teal', outfit: 'full' });
  });

  test('a session started with --agent takes that profession', () => {
    expect(lookForAgent(agentSession('tester'))).toEqual({ kind: 'person', role: 'alchemist', body: bodyFor('s1', 'alchemist'), color: 'teal', outfit: 'full' });
    expect(lookForAgent(agentSession('reviewer'))).toMatchObject({ role: 'mage', outfit: 'full' });
    expect(lookForAgent(agentSession('coderabbit:code-reviewer'))).toMatchObject({ role: 'mage', outfit: 'full' });
  });

  test('a session never becomes a critter, whatever its agent', () => {
    expect(lookForAgent(agentSession(''))).toMatchObject({ kind: 'person', role: 'peasant' });
    expect(lookForAgent(agentSession('Explore'))).toMatchObject({ kind: 'person', role: 'peasant' });
    expect(lookForAgent(agentSession('constructor'))).toMatchObject({ kind: 'person', role: 'peasant' });
  });

  test('a depth-1 subagent with a known role is a worker with a trim of the color', () => {
    expect(lookForAgent(sub('tester'))).toEqual({ kind: 'person', role: 'alchemist', body: bodyFor('agent-x', 'alchemist'), color: 'red', outfit: 'trim' });
  });

  test('every agent type takes the profession of its table row', () => {
    const rows: Record<string, string[]> = {
      carpenter: ['implementer', 'cavecrew-builder'],
      blacksmith: ['build-fixer'],
      alchemist: ['tester', 'rpo-test-executor'],
      mage: ['reviewer', 'parity-reviewer', 'phase-validator', 'delivery-checker', 'code-reviewer', 'cavecrew-reviewer'],
      sage: ['system-expert'],
      knight: ['security-reviewer'],
      writer: ['scribe', 'email-writer', 'timekeeper'],
      baker: ['feature-implementer', 'primitive-porter'],
      merchant: ['contract-syncer'],
      gravedigger: ['legacy-analyst', 'incident-analyst'],
      farmer: ['docs-keeper'],
    };
    for (const [role, types] of Object.entries(rows)) {
      for (const type of types) expect(lookForAgent(sub(type)), type).toMatchObject({ kind: 'person', role });
    }
  });

  test('every generic agent type takes the critter of its table row', () => {
    const rows: Record<string, string[]> = {
      bird: ['Explore', 'web-fetch', 'cavecrew-investigator'],
      dog: ['general-purpose', 'claude'],
      owl: ['Plan', 'claude-code-guide'],
      cat: ['fork'],
      chicken: ['statusline-setup', ''],
    };
    for (const [critter, types] of Object.entries(rows)) {
      for (const type of types) expect(lookForAgent(sub(type)), type).toEqual({ kind: 'critter', critter });
    }
  });

  test('the plugin prefix is dropped before looking the type up', () => {
    expect(lookForAgent(sub('coderabbit:code-reviewer'))).toMatchObject({ kind: 'person', role: 'mage' });
    expect(lookForAgent(sub('caveman:cavecrew-builder'))).toMatchObject({ kind: 'person', role: 'carpenter' });
    expect(lookForAgent(sub('caveman:cavecrew-investigator'))).toEqual({ kind: 'critter', critter: 'bird' });
    expect(lookForAgent(sub('acme:unknown-agent'))).toMatchObject({ kind: 'person', role: 'peasant' });
    expect(lookForAgent(sub('acme:'))).toMatchObject({ kind: 'person', role: 'peasant' });
  });

  test('a depth-1 subagent with an unknown custom role is a peasant', () => {
    expect(lookForAgent(sub('my-custom-agent'))).toEqual({ kind: 'person', role: 'peasant', body: bodyFor('agent-x', 'peasant'), color: 'red', outfit: 'trim' });
  });

  test('generic and untyped subagents are critters', () => {
    expect(lookForAgent(sub('Explore'))).toEqual({ kind: 'critter', critter: 'bird' });
    expect(lookForAgent(sub('fork'))).toEqual({ kind: 'critter', critter: 'cat' });
    expect(lookForAgent(sub(undefined))).toEqual({ kind: 'critter', critter: 'chicken' });
  });

  test('agent types named like built-in object properties fall back to the defaults', () => {
    expect(lookForAgent(sub('constructor'))).toEqual({ kind: 'person', role: 'peasant', body: bodyFor('agent-x', 'peasant'), color: 'red', outfit: 'trim' });
    expect(lookForAgent(sub('toString', 2))).toEqual({ kind: 'critter', critter: 'chicken' });
  });

  test('anything from depth 2 down is a critter, even with a role', () => {
    expect(lookForAgent(sub('tester', 2))).toEqual({ kind: 'critter', critter: 'chicken' });
    expect(lookForAgent(sub('general-purpose', 3))).toEqual({ kind: 'critter', critter: 'dog' });
  });
});

describe('destinationFor', () => {
  const villager = lookForAgent(session);
  const alchemistSession = lookForAgent(agentSession('tester'));
  const alchemist = lookForAgent(sub('tester'));
  const bird = lookForAgent(sub('Explore'));

  test('idle and finished agents go into the tavern', () => {
    for (const status of ['idle', 'completed'] as const) {
      expect(destinationFor({ status, currentActivity: 'bash' }, alchemist, undefined)).toEqual({ building: 'tavern', inside: true });
    }
  });

  test('a waiting agent stands in the plaza', () => {
    expect(destinationFor({ status: 'waiting', currentActivity: 'idle' }, villager, undefined)).toEqual({ building: 'plaza', inside: false });
  });

  test('an active session with a pending permission stands in the plaza', () => {
    const permission = { since: 1, message: 'use Bash' };
    expect(destinationFor({ status: 'active', currentActivity: 'bash', permission }, villager, undefined)).toEqual({ building: 'plaza', inside: false });
  });

  test('working agents go to their tool, trade or parent', () => {
    expect(destinationFor({ status: 'active', currentActivity: 'reading' }, villager, undefined).building).toBe('library');
    expect(destinationFor({ status: 'active', currentActivity: 'idle' }, villager, undefined).building).toBe('castle');
    expect(destinationFor({ status: 'active', currentActivity: 'reading' }, alchemistSession, undefined).building).toBe('library');
    expect(destinationFor({ status: 'active', currentActivity: 'thinking' }, alchemistSession, undefined).building).toBe('castle');
    expect(destinationFor({ status: 'active', currentActivity: 'reading' }, alchemist, undefined).building).toBe('lab');
    expect(destinationFor({ status: 'active', currentActivity: 'reading' }, bird, 'workshop').building).toBe('workshop');
    expect(destinationFor({ status: 'active', currentActivity: 'reading' }, bird, undefined).building).toBe('library');
  });

  test('a working critter does not follow its parent into the tavern', () => {
    expect(destinationFor({ status: 'active', currentActivity: 'bash' }, bird, 'tavern')).toEqual({ building: 'forge', inside: false });
  });

  test('a waiting critter stands in the plaza, wherever its parent is', () => {
    expect(destinationFor({ status: 'waiting', currentActivity: 'idle' }, bird, 'forge')).toEqual({ building: 'plaza', inside: false });
  });

  test('each activity has its building', () => {
    const at = (currentActivity: AgentActivity) => destinationFor({ status: 'active', currentActivity }, villager, undefined).building;
    expect(at('git')).toBe('library');
    expect(at('debugging')).toBe('forge');
    expect(at('testing')).toBe('lab');
    expect(at('delegating')).toBe('board');
    expect(at('external')).toBe('post');
  });

  test('each profession works at the building of its trade', () => {
    expect(PROFESSION_BUILDING).toEqual({
      carpenter: 'workshop', blacksmith: 'forge', alchemist: 'lab', mage: 'tower', sage: 'tower',
      knight: 'barracks', writer: 'library', peasant: 'castle',
      baker: 'bakery', merchant: 'stall', gravedigger: 'cemetery', farmer: 'farm',
    });
  });
});

describe('actionFor', () => {
  test('a session with a trade brings it to any workshop, like workers; only peasants do every trade', () => {
    expect(actionFor(lookForAgent(agentSession('tester')), 'editing')).toBe('stir');
    expect(actionFor(lookForAgent(agentSession('tester')), 'delegating')).toBe('pin');
    expect(actionFor(lookForAgent(agentSession('tester')), 'thinking')).toBeNull();
    expect(actionFor(lookForAgent(sub('build-fixer')), 'reading')).toBe('hammer');
    expect(actionFor(lookForAgent(sub('Explore')), 'reading')).toBeNull();
  });

  test('each building has its own work action', () => {
    const villager = lookForAgent(session);
    expect(actionFor(villager, 'editing')).toBe('saw');
    expect(actionFor(villager, 'bash')).toBe('hammer');
    expect(actionFor(villager, 'debugging')).toBe('hammer');
    expect(actionFor(villager, 'testing')).toBe('stir');
    expect(actionFor(villager, 'reading')).toBe('write');
    expect(actionFor(villager, 'git')).toBe('write');
    expect(actionFor(villager, 'delegating')).toBe('pin');
  });

  test('each trade works with its own animation', () => {
    expect(actionFor(lookForAgent(sub('tester')), 'thinking')).toBe('stir');
    expect(actionFor(lookForAgent(sub('reviewer')), 'thinking')).toBe('cast');
    expect(actionFor(lookForAgent(sub('system-expert')), 'thinking')).toBe('gaze');
    expect(actionFor(lookForAgent(sub('feature-implementer')), 'thinking')).toBe('bake');
    expect(actionFor(lookForAgent(sub('contract-syncer')), 'thinking')).toBe('sell');
    expect(actionFor(lookForAgent(sub('legacy-analyst')), 'thinking')).toBe('dig');
    expect(actionFor(lookForAgent(sub('docs-keeper')), 'thinking')).toBe('farm');
    expect(actionFor(lookForAgent(sub('security-reviewer')), 'thinking')).toBe('slash');
    expect(actionFor(lookForAgent(sub('scribe')), 'thinking')).toBe('write');
    expect(actionFor(lookForAgent(sub('implementer')), 'thinking')).toBe('saw');
    expect(actionFor(lookForAgent(sub('my-custom-agent')), 'thinking')).toBeNull();
  });

  test('at the castle and the post office a session stands still', () => {
    for (const activity of ['thinking', 'idle', 'external'] as const) {
      expect(actionFor(lookForAgent(session), activity), activity).toBeNull();
    }
  });
});

describe('facesAway', () => {
  test('a session at the castle or the board turns its back to the viewer', () => {
    expect(facesAway(lookForAgent(session), 'thinking')).toBe(true);
    expect(facesAway(lookForAgent(session), 'idle')).toBe(true);
    expect(facesAway(lookForAgent(session), 'delegating')).toBe(true);
  });

  test('anywhere else, and for workers and critters, it faces the viewer', () => {
    expect(facesAway(lookForAgent(session), 'external')).toBe(false);
    expect(facesAway(lookForAgent(session), 'reading')).toBe(false);
    expect(facesAway(lookForAgent(sub('build-fixer')), 'thinking')).toBe(false);
  });

  test('a critter never turns its back, even at the castle or the board', () => {
    for (const activity of ['thinking', 'delegating'] as const) expect(facesAway(lookForAgent(sub('Explore')), activity)).toBe(false);
  });

  test('a peasant worker stays at the castle with its back turned', () => {
    expect(facesAway(lookForAgent(sub('my-custom-agent')), 'bash')).toBe(true);
  });
});

describe('hideAt', () => {
  const base = { lastEvent: 1_000 };

  test('a completed agent is hidden a while after it completed, not after its last event', () => {
    expect(hideAt({ ...base, status: 'completed', completedAt: 9_000 })).toBe(9_000 + DONE_HIDE_THRESHOLD_MS);
  });

  test('a completed agent without completedAt falls back to its last event', () => {
    expect(hideAt({ ...base, status: 'completed' })).toBe(1_000 + DONE_HIDE_THRESHOLD_MS);
  });

  test('idle, waiting and active agents are never hidden by time', () => {
    for (const status of ['idle', 'waiting', 'active'] as const) expect(hideAt({ ...base, status })).toBeNull();
  });
});

describe('bodyFor', () => {
  const ids = Array.from({ length: 1000 }, (_, i) => `agent-${(i * 2654435761 % 2 ** 32).toString(16)}`);

  test('half the villagers are women', () => {
    const women = ids.filter((id) => bodyFor(id, 'peasant') === 'woman').length;
    expect(women).toBeGreaterThan(450);
    expect(women).toBeLessThan(550);
  });

  test('the draw comes from the id alone', () => {
    expect([bodyFor('a1', 'mage'), bodyFor('a2', 'mage')]).toEqual(['man', 'woman']);
    for (const id of ids.slice(0, 20)) {
      expect(bodyFor(id, 'writer')).toBe(bodyFor(id, 'mage'));
      expect(lookForAgent({ ...session, id })).toMatchObject({ body: bodyFor(id, 'peasant') });
    }
  });

  test('knights share one sheet, so they have a single body', () => {
    expect(new Set(ids.map((id) => bodyFor(id, 'knight')))).toEqual(new Set(['man']));
  });

  test('a man and a woman of the same trade and color never share animations', () => {
    const look = { kind: 'person', role: 'mage', color: 'blue', outfit: 'full' } as const;
    expect(lookKey({ ...look, body: 'man' })).not.toBe(lookKey({ ...look, body: 'woman' }));
  });
});
