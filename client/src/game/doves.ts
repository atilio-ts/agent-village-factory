import type { AgentState } from '../types/agent';

/**
 * Agents that get a new dove: the external call count grew since the last update and their last dove already left.
 * `seen` keeps each agent's count; the first sighting only records it, so a reload never replays old calls.
 */
export function dovesToLaunch(
  seen: Map<string, number>,
  flying: ReadonlySet<string>,
  agents: ReadonlyArray<Pick<AgentState, 'id' | 'externalCalls'>>,
): string[] {
  const launch: string[] = [];
  const present = new Set<string>();
  for (const { id, externalCalls = 0 } of agents) {
    present.add(id);
    const before = seen.get(id);
    seen.set(id, externalCalls);
    if (before !== undefined && externalCalls > before && !flying.has(id)) launch.push(id);
  }
  for (const id of seen.keys()) if (!present.has(id)) seen.delete(id);
  return launch;
}
