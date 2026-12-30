import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { listLanAddresses } from './access';

/** Runs the real entry point on a free port, with an empty home so it never reads the user's sessions. */
const SESSION = '11111111-2222-4333-8444-555555555555';
const ORIGIN = 'http://localhost:4445';
const LAN_ADDRESS = listLanAddresses()[0]?.address;
let home: string;
let port: number;
let server: Bun.Subprocess<'ignore', 'pipe', 'inherit'>;

/** The port the server says it took. */
async function announcedPort(): Promise<number> {
  const decoder = new TextDecoder();
  let output = '';
  for await (const chunk of server.stdout) {
    output += decoder.decode(chunk, { stream: true });
    const match = /on port (\d+)\n/.exec(output);
    if (match) return Number(match[1]);
  }
  throw new Error(`the server did not start:\n${output}`);
}

beforeAll(async () => {
  home = await mkdtemp(join(tmpdir(), 'village-'));
  const project = join(home, '.claude', 'projects', 'demo');
  await mkdir(project, { recursive: true });
  await writeFile(join(project, `${SESSION}.jsonl`), `${JSON.stringify({
    type: 'user', sessionId: SESSION, cwd: '/demo', timestamp: new Date().toISOString(),
    message: { role: 'user', content: 'hello village' },
  })}\n`);
  server = Bun.spawn([process.execPath, 'run', join(import.meta.dir, 'index.ts')], {
    env: { ...process.env, HOME: home, PORT: '0', CLIENT_URL: ORIGIN, AGENT_QUEST_LAN: '1' },
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'inherit',
  });
  port = await announcedPort();
}, 15_000);

afterAll(async () => {
  server.kill();
  await server.exited;
  await rm(home, { recursive: true, force: true });
});

function upgrade(origin: string): Promise<Response> {
  return fetch(`http://localhost:${port}/ws`, { headers: { origin } });
}

describe('server', () => {
  test('the village gets a snapshot with the sessions on connect', async () => {
    const ws = new WebSocket(`ws://localhost:${port}/ws`, { headers: { origin: ORIGIN } } as never);
    const message = await new Promise<string>((resolve, reject) => {
      ws.onmessage = (e) => resolve(String(e.data));
      ws.onerror = () => reject(new Error('the socket was refused'));
    });
    ws.close();
    const snapshot = JSON.parse(message) as { type: string; agents: Array<{ id: string }> };
    expect(snapshot.type).toBe('snapshot');
    expect(snapshot.agents.map((a) => a.id)).toEqual([SESSION]);
  });

  test('another site cannot connect or read the sessions', async () => {
    expect((await upgrade('https://evil.example')).status).toBe(403);
    const res = await fetch(`http://localhost:${port}/api/agents`, { headers: { origin: 'https://evil.example' } });
    expect(res.status).toBe(403);
  });

  test('the notification hook works without Origin and rejects bad payloads', async () => {
    const post = (body: string, type = 'application/json') =>
      fetch(`http://localhost:${port}/api/hooks/notification`, { method: 'POST', headers: { 'content-type': type }, body });
    const prompt = JSON.stringify({ session_id: SESSION, notification_type: 'permission_prompt', message: 'May I?' });
    expect((await post(prompt)).status).toBe(200);
    expect((await post('nope')).status).toBe(400);
    expect((await post(prompt, 'text/plain')).status).toBe(415);
    const agents = await fetch(`http://localhost:${port}/api/agents`).then((r) => r.json()) as Array<{ permission?: unknown }>;
    expect(agents[0]?.permission).toBeDefined();
  });

  test('the notification hook refuses a large body, with or without its length', async () => {
    const large = 'x'.repeat(200_000);
    for (const body of [large, new Blob([large]).stream()]) {
      const res = await fetch(`http://localhost:${port}/api/hooks/notification`, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
      expect(res.status).toBe(413);
    }
  });

  test.skipIf(LAN_ADDRESS === undefined)('a network address can watch but not send notifications', async () => {
    const base = `http://${LAN_ADDRESS}:${port}/api`;
    expect((await fetch(`${base}/health`)).status).toBe(200);
    const res = await fetch(`${base}/hooks/notification`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    expect(res.status).toBe(403);
  });
});
