import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DetailPanel, manyProfiles, tokenRows } from './DetailPanel';
import type { AgentState } from '../types/agent';

const agent = (over: Partial<AgentState>): AgentState => ({
  id: 's1', name: 'village', heroColor: 'blue', status: 'active', currentActivity: 'editing',
  tokenUsage: { input: 1_000, output: 2_000, cacheRead: 30_000, cacheWrite: 500 }, cost: 4.2, sessionStart: 0,
  toolCalls: [], errors: [], filesModified: [], lastEvent: 0, cwd: '/p/village', configDir: '/home/u/.claude', source: 'claude',
  ...over,
});

const render = (a: AgentState, agents: AgentState[] = [a]) =>
  renderToStaticMarkup(createElement(DetailPanel, { agent: a, agents, onClose: () => {}, onSelectAgent: () => {} }));

describe('DetailPanel', () => {
  test('the header shows the session label with the name and the agent as the role', () => {
    const html = render(agent({ title: 'Etapa 7', agentSetting: 'tester' }));
    expect(html).toContain('village · Etapa 7');
    expect(html).toContain('<div class="detail-class">tester</div>');
  });

  test('a subagent shows its type as the role, a plain session shows none', () => {
    const sub = agent({ id: 'agent-1', isSubagent: true, parentId: 's1', depth: 1, subagentType: 'reviewer' });
    expect(render(sub)).toContain('<div class="detail-class">reviewer</div>');
    expect(render(agent({}))).not.toContain('detail-class');
  });

  test('lists token kinds with a total and never a cost', () => {
    const html = render(agent({}));
    expect(html).toContain('Tokens');
    expect(html).toContain('33.5k');
    expect(html).not.toContain('$');
  });

  test('shows the profile only when agents come from more than one config dir', () => {
    const a = agent({});
    expect(render(a)).not.toContain('Profile');
    expect(render(a, [a, agent({ id: 's2', configDir: '/home/u/.claude-work' })])).toContain('Profile');
  });

  test('shows errors only while an error level is set', () => {
    const errors = ['Exit code 1: tsc failed'];
    expect(render(agent({ errors }))).not.toContain('tsc failed');
    expect(render(agent({ errors, errorLevel: 'medium' }))).toContain('tsc failed');
  });

  test('puts the file or the command on one Now row', () => {
    expect(render(agent({ currentFile: 'src/App.tsx', currentCommand: 'bun test' }))).toContain('src/App.tsx');
    const html = render(agent({ currentCommand: 'bun test' }));
    expect(html).toContain('Now');
    expect(html).toContain('bun test');
  });

  test('never loads an image from the last message', () => {
    const html = render(agent({ lastMessage: 'see **this** ![x](https://example.com/p.png?d=1)' }));
    expect(html).toContain('<strong>this</strong>');
    expect(html).not.toContain('example.com');
  });

  test('drops the session duration, tool calls and the subagent badge', () => {
    const html = render(agent({ isSubagent: true, subagentType: 'tester', parentId: 's0' }));
    expect(html).not.toContain('Tool Calls');
    expect(html).not.toContain('SUBAGENT');
    expect(html).toContain('tester');
  });
});

describe('manyProfiles', () => {
  const dirs = (...c: string[]) => c.map((configDir, i) => agent({ id: `s${i}`, configDir }));

  test('needs more than one distinct config dir', () => {
    expect(manyProfiles(dirs('/a'))).toBe(false);
    expect(manyProfiles(dirs('/a', '/a'))).toBe(false);
    expect(manyProfiles(dirs('/a', '/b'))).toBe(true);
  });

  test('ignores empty config dirs', () => {
    expect(manyProfiles(dirs('/a', ''))).toBe(false);
    expect(manyProfiles(dirs('', ''))).toBe(false);
  });
});

describe('tokenRows', () => {
  test('folds cache reads and writes and totals every kind', () => {
    expect(tokenRows({ input: 1, output: 2, cacheRead: 30, cacheWrite: 4 })).toEqual([
      ['Input', 1], ['Output', 2], ['Cache', 34], ['Total', 37],
    ]);
  });
});

describe('DetailPanel sections', () => {
  const ctx = (compactions: number): AgentState['context'] => ({ used: 10, window: 100, compactions } as AgentState['context']);

  test('shows compactions only when there were some', () => {
    expect(render(agent({ context: ctx(0) }))).not.toContain('Compactions');
    expect(render(agent({ context: ctx(2) }))).toContain('Compactions');
  });

  test('marks delegated subagents without a knight glyph', () => {
    const child = agent({ id: 'c1', name: 'tester', isSubagent: true, parentId: 's1' });
    const html = render(agent({}), [agent({}), child]);
    expect(html).toContain('tester');
    expect(html).not.toContain('⚔');
  });
});
