import { describe, expect, test } from 'bun:test';
import { isStaleSelection } from './useSelectedAgent';
import type { AgentState } from '../types/agent';

const agents = [{ id: 'a' }, { id: 'b' }] as AgentState[];

describe('isStaleSelection', () => {
  test('a selected agent missing from the list is stale', () => {
    expect(isStaleSelection('x', agents)).toBe(true);
    expect(isStaleSelection('x', [])).toBe(true);
  });

  test('no selection or a listed agent is not stale', () => {
    expect(isStaleSelection(null, agents)).toBe(false);
    expect(isStaleSelection('b', agents)).toBe(false);
  });
});
