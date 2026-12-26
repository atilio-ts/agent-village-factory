import { describe, expect, test } from 'bun:test';
import { DONE_HIDE_THRESHOLD_MS, KING_LOOK, actionFor, destinationFor, hideAt, lookForAgent } from './roles';

const session = { id: 's1', isSubagent: false, heroColor: 'teal' as const };
const agentSession = (agentSetting: string) => ({ ...session, agentSetting });
const sub = (subagentType: string | undefined, depth = 1) =>
  ({ id: 'agent-x', isSubagent: true, depth, subagentType, heroColor: 'red' as const });

describe('lookForAgent', () => {
  test('a session without an agent is a peasant in the full project color', () => {
    expect(lookForAgent(session)).toEqual({ kind: 'person', role: 'peasant', color: 'teal', outfit: 'full' });
  });

  test('a session started with --agent takes that profession', () => {
    expect(lookForAgent(agentSession('tester'))).toEqual({ kind: 'person', role: 'blacksmith', color: 'teal', outfit: 'full' });
    expect(lookForAgent(agentSession('reviewer'))).toMatchObject({ role: 'scribe', outfit: 'full' });
  });

  test('a session never becomes a critter, whatever its agent', () => {
    expect(lookForAgent(agentSession(''))).toMatchObject({ kind: 'person', role: 'peasant' });
    expect(lookForAgent(agentSession('Explore'))).toMatchObject({ kind: 'person', role: 'peasant' });
    expect(lookForAgent(agentSession('constructor'))).toMatchObject({ kind: 'person', role: 'peasant' });
  });

  test('a depth-1 subagent with a known role is a worker with a trim of the color', () => {
    expect(lookForAgent(sub('tester'))).toEqual({ kind: 'person', role: 'blacksmith', color: 'red', outfit: 'trim' });
  });

  test('a depth-1 subagent with an unknown custom role is a peasant', () => {
    expect(lookForAgent(sub('rpo-test-executor'))).toEqual({ kind: 'person', role: 'peasant', color: 'red', outfit: 'trim' });
  });

  test('generic and untyped subagents are critters', () => {
    expect(lookForAgent(sub('Explore'))).toEqual({ kind: 'critter', critter: 'bird' });
    expect(lookForAgent(sub('fork'))).toEqual({ kind: 'critter', critter: 'cat' });
    expect(lookForAgent(sub(undefined))).toEqual({ kind: 'critter', critter: 'chicken' });
  });

  test('agent types named like built-in object properties fall back to the defaults', () => {
    expect(lookForAgent(sub('constructor'))).toEqual({ kind: 'person', role: 'peasant', color: 'red', outfit: 'trim' });
    expect(lookForAgent(sub('toString', 2))).toEqual({ kind: 'critter', critter: 'chicken' });
  });

  test('anything from depth 2 down is a critter, even with a role', () => {
    expect(lookForAgent(sub('tester', 2))).toEqual({ kind: 'critter', critter: 'chicken' });
    expect(lookForAgent(sub('general-purpose', 3))).toEqual({ kind: 'critter', critter: 'dog' });
  });
});

describe('destinationFor', () => {
  const villager = lookForAgent(session);
  const smithSession = lookForAgent(agentSession('tester'));
  const smith = lookForAgent(sub('tester'));
  const bird = lookForAgent(sub('Explore'));

  test('idle and finished agents go into the tavern', () => {
    for (const status of ['idle', 'completed'] as const) {
      expect(destinationFor({ status, currentActivity: 'bash' }, smith, undefined)).toEqual({ building: 'tavern', inside: true });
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
    expect(destinationFor({ status: 'active', currentActivity: 'reading' }, smithSession, undefined).building).toBe('library');
    expect(destinationFor({ status: 'active', currentActivity: 'thinking' }, smithSession, undefined).building).toBe('castle');
    expect(destinationFor({ status: 'active', currentActivity: 'reading' }, smith, undefined).building).toBe('forge');
    expect(destinationFor({ status: 'active', currentActivity: 'reading' }, bird, 'stall').building).toBe('stall');
    expect(destinationFor({ status: 'active', currentActivity: 'reading' }, bird, undefined).building).toBe('library');
  });

  test('a working critter does not follow its parent into the tavern', () => {
    expect(destinationFor({ status: 'active', currentActivity: 'bash' }, bird, 'tavern')).toEqual({ building: 'forge', inside: false });
  });

  test('a waiting critter stands in the plaza, wherever its parent is', () => {
    expect(destinationFor({ status: 'waiting', currentActivity: 'idle' }, bird, 'forge')).toEqual({ building: 'plaza', inside: false });
  });

  test('the king, if routed, walks by activity like a session', () => {
    expect(destinationFor({ status: 'active', currentActivity: 'git' }, KING_LOOK, undefined).building).toBe('stall');
  });
});

describe('actionFor', () => {
  test('sessions act by activity, workers by profession', () => {
    expect(actionFor(lookForAgent(session), 'reading')).toBe('read');
    expect(actionFor(lookForAgent(session), 'thinking')).toBeNull();
    expect(actionFor(lookForAgent(agentSession('tester')), 'reading')).toBe('read');
    expect(actionFor(lookForAgent(sub('tester')), 'reading')).toBe('hammer');
    expect(actionFor(lookForAgent(sub('Explore')), 'reading')).toBeNull();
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
