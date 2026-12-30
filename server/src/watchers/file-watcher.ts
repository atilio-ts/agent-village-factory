import { readdirSync, statSync, type Dirent } from 'node:fs';
import { basename, join } from 'node:path';
import { discoverClaudeDirs, type DiscoveryEnvironment } from '../providers/config-dirs';

export interface WatcherCallbacks {
  onNewSession: (sessionId: string, filePath: string, configDir: string, lines: string) => void | Promise<void>;
  /** `lines` holds only what was appended since the last delivery. */
  onSessionUpdate: (sessionId: string, filePath: string, configDir: string, lines: string) => void | Promise<void>;
}

export interface WatcherOptions extends WatcherCallbacks {
  /** Skip JSONL files whose mtime is older than this (ms). Default: 30 minutes. */
  maxAgeMs?: number;
  /** If omitted, discovers ~/.claude*. */
  claudeDirs?: string[];
  discovery?: DiscoveryEnvironment;
}

const NEWLINE = 0x0a;

/** Entries of a directory, or none when it cannot be read. */
function entries(dir: string): Dirent[] {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

/**
 * Every transcript under a `projects/` dir: sessions at `<project>/<id>.jsonl`, their subagents at
 * `<project>/<id>/subagents/`, and workflow agents at `subagents/workflows/wf_<runId>/`, next to an
 * orchestration journal that is not a transcript. Synchronous calls: thousands of files are polled
 * every scan, and awaiting each one costs several times more CPU.
 */
function* transcriptPaths(projectsDir: string): Generator<string> {
  for (const project of entries(projectsDir)) {
    const projectPath = join(projectsDir, project.name);
    for (const entry of entries(projectPath)) {
      if (entry.name.endsWith('.jsonl')) {
        yield join(projectPath, entry.name);
        continue;
      }
      if (entry.isFile()) continue;
      const subagentsDir = join(projectPath, entry.name, 'subagents');
      for (const sub of entries(subagentsDir)) {
        if (sub.name.endsWith('.jsonl')) yield join(subagentsDir, sub.name);
        if (sub.name === 'workflows') yield* workflowTranscriptPaths(join(subagentsDir, sub.name));
      }
    }
  }
}

function* workflowTranscriptPaths(workflowsDir: string): Generator<string> {
  for (const run of entries(workflowsDir)) {
    const runDir = join(workflowsDir, run.name);
    for (const { name } of entries(runDir)) {
      if (name.startsWith('agent-') && name.endsWith('.jsonl')) yield join(runDir, name);
    }
  }
}

export class FileWatcher {
  private claudeDirs: string[];
  private fileSizes = new Map<string, number>();
  /** Transcripts not shown, by size: one that grows is read again from its first line. */
  private restingSizes = new Map<string, number>();
  private pollInterval: ReturnType<typeof setInterval> | null = null;
  private callbacks: WatcherCallbacks;
  private maxAgeMs: number;
  private readonly autoDiscover: boolean;
  private readonly discovery: DiscoveryEnvironment;
  private scanning = false;

  constructor(opts: WatcherOptions) {
    this.callbacks = opts;
    this.maxAgeMs = opts.maxAgeMs ?? 30 * 60 * 1000;
    this.claudeDirs = opts.claudeDirs ?? [];
    this.autoDiscover = this.claudeDirs.length === 0;
    this.discovery = opts.discovery ?? {};
  }

  static async autoDiscoverDirs(env: DiscoveryEnvironment = {}): Promise<string[]> {
    return discoverClaudeDirs(env);
  }

  async start(intervalMs = 2000): Promise<void> {
    await this.scan();

    this.pollInterval = setInterval(() => {
      this.scan().catch((err) => {
        console.error('[ClaudeProvider] scan error:', err);
      });
    }, intervalMs);

    if (this.claudeDirs.length === 0) {
      console.log('[ClaudeProvider] no session storage yet — waiting for Claude');
    } else {
      console.log(`[ClaudeProvider] watching ${this.claudeDirs.length} config dir(s) every ${intervalMs}ms:`);
      for (const d of this.claudeDirs) console.log(`  - ${d}`);
    }
  }

  /** Config dirs currently being watched. Populated after start() completes. */
  getConfigDirs(): readonly string[] {
    return this.claudeDirs;
  }

  stop(): void {
    if (this.pollInterval !== null) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
  }

  /** The session is no longer shown: if its transcript grows, it comes back as a new one with its whole history. */
  forget(sessionId: string): void {
    for (const [path, size] of this.fileSizes) {
      if (basename(path, '.jsonl') !== sessionId) continue;
      this.fileSizes.delete(path);
      this.restingSizes.set(path, size);
    }
  }

  async scan(): Promise<void> {
    if (this.scanning) return;
    this.scanning = true;
    try {
      if (this.autoDiscover) this.claudeDirs = await FileWatcher.autoDiscoverDirs(this.discovery);
      for (const claudeDir of this.claudeDirs) {
        await this.scanConfigDir(claudeDir);
      }
    } finally {
      this.scanning = false;
    }
  }

  private async scanConfigDir(claudeDir: string): Promise<void> {
    for (const path of transcriptPaths(join(claudeDir, 'projects'))) {
      // One unreadable transcript must not hide the ones after it.
      await this.processJsonlFile(path, claudeDir).catch((err) => console.error(`[ClaudeProvider] cannot read ${path}:`, err));
    }
  }

  private async processJsonlFile(filePath: string, claudeDir: string): Promise<void> {
    const file = statSync(filePath, { throwIfNoEntry: false });
    if (file === undefined) return;

    const previousSize = this.fileSizes.get(filePath);
    if (previousSize === undefined) {
      const restingSize = this.restingSizes.get(filePath);
      if (restingSize !== undefined && file.size <= restingSize) return;
      if (restingSize === undefined && Date.now() - file.mtimeMs > this.maxAgeMs) {
        this.restingSizes.set(filePath, file.size);
        return;
      }
    }

    const start = previousSize ?? 0;
    if (file.size <= start) return;
    // Only the complete lines up to the size just seen; the rest is delivered by a later scan.
    const bytes = await Bun.file(filePath).slice(start, file.size).bytes();
    // Forgotten during the read: the next scan reads it whole.
    if (this.fileSizes.get(filePath) !== previousSize) return;
    const end = bytes.lastIndexOf(NEWLINE) + 1;
    if (end === 0) return;
    this.fileSizes.set(filePath, start + end);
    this.restingSizes.delete(filePath);

    const lines = new TextDecoder().decode(bytes.subarray(0, end));
    const deliver = previousSize === undefined ? this.callbacks.onNewSession : this.callbacks.onSessionUpdate;
    await deliver(basename(filePath, '.jsonl'), filePath, claudeDir, lines);
  }
}
