import { describe, expect, test } from 'bun:test';
import { dovesToLaunch } from './doves';

const agent = (id: string, externalCalls?: number) => ({ id, externalCalls });

describe('dovesToLaunch', () => {
  test('calls made before the agent was first seen send no dove', () => {
    const seen = new Map<string, number>();
    expect(dovesToLaunch(seen, new Set(), [agent('a', 12), agent('b')])).toEqual([]);
  });

  test('each new call sends a dove for its agent', () => {
    const seen = new Map<string, number>();
    dovesToLaunch(seen, new Set(), [agent('a', 1), agent('b', 0)]);
    expect(dovesToLaunch(seen, new Set(), [agent('a', 2), agent('b', 0)])).toEqual(['a']);
    expect(dovesToLaunch(seen, new Set(), [agent('a', 2), agent('b', 1)])).toEqual(['b']);
  });

  test('a burst of calls sends one dove, and none while it is still flying', () => {
    const seen = new Map<string, number>();
    dovesToLaunch(seen, new Set(), [agent('a', 0)]);
    expect(dovesToLaunch(seen, new Set(), [agent('a', 10)])).toEqual(['a']);
    expect(dovesToLaunch(seen, new Set(['a']), [agent('a', 15)])).toEqual([]);
    expect(dovesToLaunch(seen, new Set(), [agent('a', 16)])).toEqual(['a']);
  });

  test('a counter that goes back (server restart) only resets the count', () => {
    const seen = new Map<string, number>();
    dovesToLaunch(seen, new Set(), [agent('a', 9)]);
    expect(dovesToLaunch(seen, new Set(), [agent('a', 2)])).toEqual([]);
    expect(dovesToLaunch(seen, new Set(), [agent('a', 3)])).toEqual(['a']);
  });

  test('the same count sends nothing; a count that disappears counts as a reset', () => {
    const seen = new Map<string, number>();
    dovesToLaunch(seen, new Set(), [agent('a', 5)]);
    expect(dovesToLaunch(seen, new Set(), [agent('a', 5)])).toEqual([]);
    expect(dovesToLaunch(seen, new Set(), [agent('a')])).toEqual([]);
    expect(dovesToLaunch(seen, new Set(), [agent('a', 1)])).toEqual(['a']);
  });

  test('an agent that leaves and comes back starts from its count again', () => {
    const seen = new Map<string, number>();
    dovesToLaunch(seen, new Set(), [agent('a', 1)]);
    dovesToLaunch(seen, new Set(), []);
    expect(dovesToLaunch(seen, new Set(), [agent('a', 4)])).toEqual([]);
  });
});
