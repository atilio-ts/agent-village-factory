import { useCallback, useEffect, useState } from 'react';
import { eventBridge } from '../game/EventBridge';
import type { AgentState } from '../types/agent';

/** True when the selected agent is gone from the list, e.g. the server dropped it. */
export const isStaleSelection = (selectedId: string | null, agents: readonly AgentState[]): boolean =>
  selectedId !== null && !agents.some((a) => a.id === selectedId);

export interface SelectedAgentHook {
  selectedAgentId: string | null;
  /** Select an agent and bring it into view, even when it already is the selected one. */
  showAgent: (id: string) => void;
  /** Picking the selected agent again, or nothing, drops the selection. */
  toggleAgent: (id: string | null) => void;
}

export function useSelectedAgent(agents: readonly AgentState[]): SelectedAgentHook {
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);

  // The server can drop the selected agent; the feed and scene would stay filtered on it.
  useEffect(() => {
    if (isStaleSelection(selectedAgentId, agents)) setSelectedAgentId(null);
  }, [selectedAgentId, agents]);

  const showAgent = useCallback((id: string) => {
    setSelectedAgentId(id);
    eventBridge.emit('camera:follow', id);
  }, []);

  const toggleAgent = useCallback((id: string | null) => {
    if (id === null || id === selectedAgentId) setSelectedAgentId(null);
    else showAgent(id);
  }, [selectedAgentId, showAgent]);

  return { selectedAgentId, showAgent, toggleAgent };
}
