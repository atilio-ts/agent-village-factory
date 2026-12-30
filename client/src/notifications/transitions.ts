import type { AgentState } from '../types/agent';
import { isSubagentAgent } from '../types/agent';
import type { ChimeKind } from './sound';

/**
 * Per-agent snapshot we diff against to detect notification-worthy transitions.
 * Deliberately minimal — just the fields whose change matters.
 */
export interface AgentSnapshot {
  status: AgentState['status'];
  permission: boolean;
  lastEvent: number;
}

export interface AgentAlert {
  agentId: string;
  name: string;
  /** Reuses the chime categories; also drives which settings toggle gates it. */
  category: ChimeKind;
}

export function snapshotOf(a: AgentState): AgentSnapshot {
  return { status: a.status, permission: a.permission !== undefined, lastEvent: a.lastEvent };
}

/** The turn ended, but a subagent still works and its result wakes the session: not the user's turn yet. */
export function awaitsSubagent(agent: AgentState, agents: readonly AgentState[]): boolean {
  return agent.needsAnswer !== true && agents.some((a) => a.parentId === agent.id && isSubagentAgent(a) && a.status === 'active');
}

/**
 * Diff the previous per-agent snapshots against the current agent list and
 * return the genuine end-of-task transitions, plus the fresh snapshot map.
 *
 * Only real task-completion signals are emitted (main agents only — subagents
 * never alert, so the Task-tool fan-out doesn't spam):
 *   - waiting    — status entered 'waiting' ("turn finished, your move"), unless the user stopped the turn
 *   - permission — a permission prompt is pending (the hook already waited ~6 s)
 *
 * Mid-turn errors are deliberately NOT a transition here: a failed tool call is
 * usually recovered from within the same turn, so it isn't task completion. The
 * caller folds "ended with an error" into the waiting transition instead (when
 * `errorLevel` is 'severe' as the turn actually ends), and debounces waiting
 * to drop inferred-turn-end false positives.
 *
 * Agents seen for the first time only seed the baseline and never alert — so an
 * initial snapshot or a websocket reconnect doesn't fire a burst for sessions
 * already waiting. Building `next` only from current agents also drops
 * removed agents naturally.
 */
export function computeAlerts(
  prev: Map<string, AgentSnapshot>,
  agents: AgentState[],
): { alerts: AgentAlert[]; next: Map<string, AgentSnapshot> } {
  const next = new Map<string, AgentSnapshot>();
  const alerts: AgentAlert[] = [];

  for (const a of agents) {
    const before = prev.get(a.id);
    const cur = snapshotOf(a);
    next.set(a.id, cur);

    if (isSubagentAgent(a)) continue;
    if (before === undefined) continue; // first sight → baseline only

    // A finished session that waits again with nothing new in its log was only reopened: its turn did not just end.
    const reopened = before.status === 'completed' && cur.lastEvent === before.lastEvent;
    if (before.status !== 'waiting' && !reopened && cur.status === 'waiting' && a.interrupted !== true) {
      alerts.push({ agentId: a.id, name: a.name, category: 'waiting' });
    }
    if (!before.permission && cur.permission && cur.status === 'active') {
      alerts.push({ agentId: a.id, name: a.name, category: 'permission' });
    }
  }

  return { alerts, next };
}
