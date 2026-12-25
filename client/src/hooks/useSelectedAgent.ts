import { useState, useCallback } from 'react';
import type { AgentState } from '../types/agent';

/** True when the selected agent is gone from the list, e.g. the server dropped it. */
export const isStaleSelection = (selectedId: string | null, agents: readonly AgentState[]): boolean =>
  selectedId !== null && !agents.some((a) => a.id === selectedId);

export interface SelectedAgentHook {
  selectedAgentId: string | null;
  selectAgent: (id: string | null) => void;
  clearSelection: () => void;
}

export function useSelectedAgent(): SelectedAgentHook {
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);

  const selectAgent = useCallback((id: string | null) => {
    setSelectedAgentId((prev) => (prev === id ? null : id));
  }, []);

  const clearSelection = useCallback(() => setSelectedAgentId(null), []);

  return { selectedAgentId, selectAgent, clearSelection };
}
