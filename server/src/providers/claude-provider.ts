import { FileWatcher } from '../watchers/file-watcher';
import { parseJsonlLines, type ParsedEvent } from '../parsers/session-parser';
import { metaPathOf, resolveSubagentInfo, type SubagentInfo } from '../parsers/subagent-label';
import { readConfiguredModel } from './claude-settings';
import { serializeByKey } from './serialize-by-key';
import type { AgentSource } from '../types';
import type { ProviderHandlers, SessionPayload, SessionProvider } from './types';
import type { DiscoveryEnvironment } from './config-dirs';

const CONFIGURED_MODEL_TTL_MS = 60_000;

export interface ClaudeProviderOptions {
  claudeDirs?: string[];
  maxAgeMs?: number;
  pollIntervalMs?: number;
  discovery?: DiscoveryEnvironment;
}

export class ClaudeProvider implements SessionProvider {
  readonly source: AgentSource = 'claude';

  private watcher: FileWatcher | null = null;
  private readonly opts: ClaudeProviderOptions;
  /** `settings.json` model per config dir, re-read at most once a minute; concurrent callers share one read. */
  private configuredModels = new Map<string, { value: Promise<string | undefined>; readAt: number }>();
  /** Deliveries for one transcript (discovery, then every incremental batch) run strictly in order. */
  private readonly deliver = serializeByKey();
  /** Subagent facts per transcript path; `hasMeta` is false until its meta.json shows up. */
  private subagentInfos = new Map<string, { info: SubagentInfo | undefined; hasMeta: boolean }>();

  constructor(opts: ClaudeProviderOptions = {}) {
    this.opts = opts;
  }

  async start(handlers: ProviderHandlers): Promise<void> {
    const watcher = new FileWatcher({
      maxAgeMs: this.opts.maxAgeMs,
      claudeDirs: this.opts.claudeDirs,
      discovery: this.opts.discovery,

      onNewSession: (sessionId, filePath, configDir, lines) =>
        this.deliver(filePath, async () => {
          await handlers.onSessionStart(await this.payloadFor(sessionId, filePath, configDir, parseJsonlLines(lines)));
        }).catch((err) => console.error('[ClaudeProvider] session start failed:', err)),

      onSessionUpdate: (sessionId, filePath, configDir, lines) =>
        this.deliver(filePath, async () => {
          const events = parseJsonlLines(lines);
          if (events.length > 0) await handlers.onSessionEvents(await this.payloadFor(sessionId, filePath, configDir, events));
        }).catch((err) => console.error('[ClaudeProvider] session update failed:', err)),
    });

    this.watcher = watcher;
    await watcher.start(this.opts.pollIntervalMs ?? 2000);
  }

  stop(): void {
    this.watcher?.stop();
    this.watcher = null;
  }

  /** Call it when a session is removed, so a later resume brings back its whole history. */
  forget(sessionId: string): void {
    this.watcher?.forget(sessionId);
  }

  getConfigDirs(): readonly string[] {
    return this.watcher?.getConfigDirs() ?? this.opts.claudeDirs ?? [];
  }

  private async payloadFor(sessionId: string, filePath: string, configDir: string, events: ParsedEvent[]): Promise<SessionPayload> {
    const isSubagent = sessionId.startsWith('agent-');
    const info = isSubagent ? await this.subagentInfoFor(filePath) : undefined;
    return {
      source: this.source,
      sessionId,
      configDir,
      events,
      nameOverride: info?.label,
      isSubagent,
      parentId: info?.parentId,
      depth: info?.depth,
      subagentType: info?.agentType,
      spawnToolUseId: info?.toolUseId,
      configuredModel: await this.configuredModelFor(configDir),
    };
  }

  /** Resolved once, and once more when a meta.json that was missing appears. */
  private async subagentInfoFor(filePath: string): Promise<SubagentInfo | undefined> {
    const cached = this.subagentInfos.get(filePath);
    if (cached?.hasMeta) return cached.info;
    const hasMeta = await Bun.file(metaPathOf(filePath)).exists();
    if (cached !== undefined && !hasMeta) return cached.info;
    const info = await resolveSubagentInfo(filePath).catch(() => undefined);
    this.subagentInfos.set(filePath, { info, hasMeta });
    return info;
  }

  private configuredModelFor(configDir: string): Promise<string | undefined> {
    const cached = this.configuredModels.get(configDir);
    const now = Date.now();
    if (cached !== undefined && now - cached.readAt < CONFIGURED_MODEL_TTL_MS) return cached.value;
    const value = readConfiguredModel(configDir);
    this.configuredModels.set(configDir, { value, readAt: now });
    return value;
  }
}
