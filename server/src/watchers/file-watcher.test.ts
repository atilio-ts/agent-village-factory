import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { mkdtemp, rm, mkdir, writeFile, appendFile, utimes } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { FileWatcher } from './file-watcher';

let claudeDir: string;
let projectDir: string;

beforeEach(async () => {
  claudeDir = await mkdtemp(join(tmpdir(), 'file-watcher-'));
  projectDir = join(claudeDir, 'projects', 'slug');
  await mkdir(projectDir, { recursive: true });
});

afterEach(async () => {
  await rm(claudeDir, { recursive: true, force: true });
});

function jsonline(obj: unknown): string {
  return `${JSON.stringify(obj)}\n`;
}

interface ScanResult {
  newSessions: string[];
  updates: string[];
}

function makeWatcher(): { watcher: FileWatcher; result: ScanResult } {
  const result: ScanResult = { newSessions: [], updates: [] };
  const watcher = new FileWatcher({
    claudeDirs: [claudeDir],
    onNewSession: (sessionId) => {
      result.newSessions.push(sessionId);
    },
    onSessionUpdate: (sessionId) => {
      result.updates.push(sessionId);
    },
  });
  return { watcher, result };
}

describe('FileWatcher workflow (ultra mode) discovery', () => {
  test('discovers agent JSONLs nested under subagents/workflows/wf_*/', async () => {
    const sessionId = 'e20383a7-8361-4ea9-bfee-305ea79263bc';
    await writeFile(join(projectDir, `${sessionId}.jsonl`), jsonline({ type: 'user' }));

    const subagentsDir = join(projectDir, sessionId, 'subagents');
    await mkdir(subagentsDir, { recursive: true });
    await writeFile(join(subagentsDir, 'agent-1111111111111111.jsonl'), jsonline({ type: 'user' }));

    const workflowDir = join(subagentsDir, 'workflows', 'wf_2ca7ddd8-324');
    await mkdir(workflowDir, { recursive: true });
    await writeFile(join(workflowDir, 'agent-a4f3fba033446cc4f.jsonl'), jsonline({ type: 'user' }));
    await writeFile(join(workflowDir, 'agent-a4f3fba033446cc4f.meta.json'), '{"agentType":"workflow-subagent"}');
    await writeFile(join(workflowDir, 'journal.jsonl'), jsonline({ type: 'started' }));

    const { watcher, result } = makeWatcher();
    await watcher.scan();

    expect(result.newSessions).toContain(sessionId);
    expect(result.newSessions).toContain('agent-1111111111111111');
    expect(result.newSessions).toContain('agent-a4f3fba033446cc4f');
    // Orchestration journal and meta files must not become agents
    expect(result.newSessions).not.toContain('journal');
    expect(result.newSessions).not.toContain('agent-a4f3fba033446cc4f.meta');
  });

  test('emits updates when a workflow agent JSONL grows', async () => {
    const sessionId = 'f207718a-066f-4609-82cb-eccf36a9e5a2';
    const workflowDir = join(projectDir, sessionId, 'subagents', 'workflows', 'wf_9ca5aadf-8ab');
    await mkdir(workflowDir, { recursive: true });
    const agentPath = join(workflowDir, 'agent-afa8678eb14a03831.jsonl');
    await writeFile(agentPath, jsonline({ type: 'user' }));

    const { watcher, result } = makeWatcher();
    await watcher.scan();
    expect(result.newSessions).toContain('agent-afa8678eb14a03831');

    await appendFile(agentPath, jsonline({ type: 'assistant' }));
    await watcher.scan();
    expect(result.updates).toContain('agent-afa8678eb14a03831');
  });
});

describe('FileWatcher incremental reads', () => {
  test('delivers each line once and whole, even when a scan catches it half-written', async () => {
    const delivered: string[] = [];
    const collect = (_id: string, _path: string, _dir: string, lines: string) => { delivered.push(...lines.trimEnd().split('\n')); };
    const watcher = new FileWatcher({ claudeDirs: [claudeDir], onNewSession: collect, onSessionUpdate: collect });
    const file = join(projectDir, 's1.jsonl');
    const second = Buffer.from('{"t":"camión"}\n');
    const half = second.indexOf('ó') + 1;

    await writeFile(file, Buffer.concat([Buffer.from('{"t":"uno"}\n'), second.subarray(0, half)]));
    await watcher.scan();
    expect(delivered).toEqual(['{"t":"uno"}']);
    await appendFile(file, second.subarray(half));
    await watcher.scan();
    await watcher.scan();
    expect(delivered).toEqual(['{"t":"uno"}', '{"t":"camión"}']);
  });
});

describe('FileWatcher resumed sessions', () => {
  const read = async (prepare: (watcher: FileWatcher, file: string) => Promise<void>) => {
    const starts: string[] = [];
    const watcher = new FileWatcher({ claudeDirs: [claudeDir], onNewSession: (_id, _path, _dir, lines) => { starts.push(lines); }, onSessionUpdate: () => {} });
    const file = join(projectDir, 's1.jsonl');
    await writeFile(file, 'old\n');
    await prepare(watcher, file);
    starts.length = 0;
    await watcher.scan();
    expect(starts).toEqual([]);
    await appendFile(file, 'new\n');
    await watcher.scan();
    await watcher.scan();
    return starts;
  };

  test('one too old to load comes back with its whole history when it grows', async () => {
    expect(await read(async (watcher, file) => {
      await utimes(file, new Date(0), new Date(0));
      await watcher.scan();
    })).toEqual(['old\nnew\n']);
  });

  test('one removed while its new lines are being read comes back whole, not as an update', async () => {
    const delivered: string[] = [];
    const watcher = new FileWatcher({
      claudeDirs: [claudeDir],
      onNewSession: (_id, _path, _dir, lines) => { delivered.push(`new:${lines}`); },
      onSessionUpdate: (_id, _path, _dir, lines) => { delivered.push(`update:${lines}`); },
    });
    const file = join(projectDir, 's1.jsonl');
    await writeFile(file, 'old\n');
    await watcher.scan();
    await appendFile(file, 'more\n');
    const reading = watcher.scan();
    watcher.forget('s1');
    await reading;
    await watcher.scan();
    expect(delivered).toEqual(['new:old\n', 'new:old\nmore\n']);
  });

  test('one removed from the village stays away until it grows, then comes back whole', async () => {
    expect(await read(async (watcher) => {
      await watcher.scan();
      watcher.forget('s1');
    })).toEqual(['old\nnew\n']);
  });
});
