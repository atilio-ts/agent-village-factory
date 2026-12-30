import type { AgentSource } from '../types';
import type { ParsedEvent } from '../parsers/session-parser';

/**
 * A batch of events of one session, with the facts the events don't carry.
 * They come with every batch: a subagent's meta.json can appear late.
 */
export interface SessionPayload {
  source: AgentSource;
  sessionId: string;
  configDir: string;
  events: ParsedEvent[];
  /** Name resolved by the provider (Claude subagent label). */
  nameOverride?: string;
  /** True for subagent sessions (Claude `agent-*` transcripts). */
  isSubagent?: boolean;
  /** Session id of the parent agent, when the provider can derive it. */
  parentId?: string;
  /** Subagent nesting level: 1 = spawned by the session, 2+ = spawned by a subagent. */
  depth?: number;
  /** Subagent role: Claude meta.json `agentType`. */
  subagentType?: string;
  /** The parent's `Agent` tool_use id that spawned this subagent (Claude meta.json). */
  spawnToolUseId?: string;
  /** Model configured in the provider's settings (e.g. `claude-fable-5-1[1m]`) — hints the context window. */
  configuredModel?: string;
}

export interface ProviderHandlers {
  /** Everything a transcript holds when it is discovered, or resumed after its session was removed. */
  onSessionStart: (payload: SessionPayload) => void | Promise<void>;
  /** Only the events appended since the last batch. */
  onSessionEvents: (payload: SessionPayload) => void | Promise<void>;
}

export interface SessionProvider {
  readonly source: AgentSource;
  start(handlers: ProviderHandlers): Promise<void>;
  stop(): void;
  /** The session was removed from the village. */
  forget(sessionId: string): void;
  /** Directories currently being monitored (for the WS snapshot). */
  getConfigDirs(): readonly string[];
}
