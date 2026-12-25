import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { isSubagentAgent, type AgentState, type WsEvent, type ActivityLogEntry } from '../types/agent';
import { eventBridge } from '../game/EventBridge';
import { WS_URL } from '../config';

const RECONNECT_DELAY_MS = 3000;
const MAX_LOG_ENTRIES = 100;
/** Status lines are few and matter most, so tool lines never push them out. */
const MAX_STATUS_ENTRIES = 30;

export interface AgentStateHook {
  agents: AgentState[];
  activityLog: ActivityLogEntry[];
  connected: boolean;
  /** Config dirs reported by the server in the last snapshot. `null` means
   * we haven't received a snapshot yet (still connecting); an empty array
   * means the server found no ~/.claude* install on disk. */
  configDirs: string[] | null;
}

const STATUS_ACTION: Partial<Record<AgentState['status'], string>> = { waiting: 'Waiting', error: 'Error', completed: 'Done' };

/** A feed line for a session that asked for permission, started waiting, failed or finished; null otherwise. */
export function statusEntry(before: AgentState | undefined, after: AgentState, now: number): ActivityLogEntry | null {
  if (before === undefined || isSubagentAgent(after)) return null;
  if (before.permission === undefined && after.permission !== undefined) {
    return { agentId: after.id, action: 'Permission', detail: after.permission.message, timestamp: now };
  }
  if (before.status === after.status) return null;
  const action = STATUS_ACTION[after.status];
  if (action === undefined) return null;
  const detail = after.status === 'waiting' ? (after.lastMessage ?? '').trim().split('\n')[0] ?? ''
    : after.status === 'error' ? after.errors[after.errors.length - 1] ?? ''
    : '';
  return { agentId: after.id, action, detail, timestamp: now };
}

/** Replaces the agent with the same id in place, or appends it. */
export const upsertAgent = (prev: AgentState[], agent: AgentState): AgentState[] =>
  prev.some((a) => a.id === agent.id) ? prev.map((a) => (a.id === agent.id ? agent : a)) : [...prev, agent];

export const removeAgent = (prev: AgentState[], id: string): AgentState[] => prev.filter((a) => a.id !== id);

const pushEntry = (prev: ActivityLogEntry[], entry: ActivityLogEntry, max = MAX_LOG_ENTRIES) => [entry, ...prev].slice(0, max);

export function useAgentState(): AgentStateHook {
  const [agents, setAgents] = useState<AgentState[]>([]);
  const [toolLog, setToolLog] = useState<ActivityLogEntry[]>([]);
  const [statusLog, setStatusLog] = useState<ActivityLogEntry[]>([]);
  const [connected, setConnected] = useState(false);
  const [configDirs, setConfigDirs] = useState<string[] | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Last known state per agent, to turn status changes into feed lines; reset on every snapshot, so changes while disconnected are not logged.
  const known = useRef(new Map<string, AgentState>());

  const track = useCallback((after: AgentState) => {
    const entry = statusEntry(known.current.get(after.id), after, Date.now());
    known.current.set(after.id, after);
    if (entry !== null) setStatusLog((prev) => pushEntry(prev, entry, MAX_STATUS_ENTRIES));
  }, []);

  const handleEvent = useCallback((event: WsEvent) => {
    switch (event.type) {
      case 'snapshot':
        known.current = new Map(event.agents.map((a) => [a.id, a]));
        setAgents(event.agents);
        setConfigDirs(event.configDirs);
        break;

      case 'agent:new':
        track(event.agent);
        setAgents((prev) => upsertAgent(prev, event.agent));
        break;

      case 'agent:update':
        track(event.agent);
        setAgents((prev) =>
          prev.map((a) => (a.id === event.agent.id ? event.agent : a)),
        );
        break;

      case 'agent:remove':
        known.current.delete(event.id);
        setAgents((prev) => removeAgent(prev, event.id));
        break;

      case 'activity:log': {
        const { agentId, action, detail, timestamp } = event;
        setToolLog((prev) => pushEntry(prev, { agentId, action, detail, timestamp }));
        break;
      }
    }
  }, [track]);

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      eventBridge.emit('ws:connected');
      console.log('[WS] connected to', WS_URL);
    };

    ws.onmessage = (e) => {
      try {
        const event = JSON.parse(e.data as string) as WsEvent;
        handleEvent(event);
      } catch (err) {
        console.error('[WS] failed to parse message:', err);
      }
    };

    ws.onclose = () => {
      setConnected(false);
      eventBridge.emit('ws:disconnected');
      console.log('[WS] disconnected, reconnecting in', RECONNECT_DELAY_MS, 'ms');
      reconnectTimer.current = setTimeout(connect, RECONNECT_DELAY_MS);
    };

    ws.onerror = (err) => {
      console.error('[WS] error:', err);
      ws.close();
    };
  }, [handleEvent]);

  useEffect(() => {
    connect();

    return () => {
      if (reconnectTimer.current !== null) {
        clearTimeout(reconnectTimer.current);
      }
      wsRef.current?.close();
    };
  }, [connect]);

  const activityLog = useMemo(
    () => [...statusLog, ...toolLog].sort((a, b) => b.timestamp - a.timestamp),
    [statusLog, toolLog],
  );

  return { agents, activityLog, connected, configDirs };
}
