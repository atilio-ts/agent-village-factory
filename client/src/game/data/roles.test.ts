import { describe, expect, test } from 'bun:test';
import { actionFor, lookForAgent } from './roles';

const session = { id: 's1', isSubagent: false, heroColor: 'teal' as const };
const sub = (subagentType: string | undefined, depth = 1) =>
  ({ id: 'agent-x', isSubagent: true, depth, subagentType, heroColor: 'red' as const });

describe('lookForAgent', () => {
  test('a session is a knight in its project color', () => {
    expect(lookForAgent(session)).toEqual({ kind: 'person', role: 'knight', color: 'teal' });
  });

  test('a depth-1 subagent with a known role is a worker', () => {
    expect(lookForAgent(sub('tester'))).toEqual({ kind: 'person', role: 'blacksmith', color: 'red' });
  });

  test('a depth-1 subagent with an unknown custom role is a peasant', () => {
    expect(lookForAgent(sub('rpo-test-executor'))).toEqual({ kind: 'person', role: 'peasant', color: 'red' });
  });

  test('generic and untyped subagents are critters', () => {
    expect(lookForAgent(sub('Explore'))).toEqual({ kind: 'critter', critter: 'bird' });
    expect(lookForAgent(sub('fork'))).toEqual({ kind: 'critter', critter: 'cat' });
    expect(lookForAgent(sub(undefined))).toEqual({ kind: 'critter', critter: 'chicken' });
  });

  test('agent types named like built-in object properties fall back to the defaults', () => {
    expect(lookForAgent(sub('constructor'))).toEqual({ kind: 'person', role: 'peasant', color: 'red' });
    expect(lookForAgent(sub('toString', 2))).toEqual({ kind: 'critter', critter: 'chicken' });
  });

  test('anything from depth 2 down is a critter, even with a role', () => {
    expect(lookForAgent(sub('tester', 2))).toEqual({ kind: 'critter', critter: 'chicken' });
    expect(lookForAgent(sub('general-purpose', 3))).toEqual({ kind: 'critter', critter: 'dog' });
  });
});

describe('actionFor', () => {
  test('knights act by activity, workers by profession', () => {
    const knight = lookForAgent(session);
    expect(actionFor(knight, 'reading')).toBe('read');
    expect(actionFor(knight, 'thinking')).toBeNull();
    expect(actionFor(lookForAgent(sub('tester')), 'reading')).toBe('hammer');
    expect(actionFor(lookForAgent(sub('Explore')), 'reading')).toBeNull();
  });
});
