import { describe, test, expect } from 'bun:test';
import { resolveContextWindow, DEFAULT_CLAUDE_CONTEXT_WINDOW, LARGE_CLAUDE_CONTEXT_WINDOW } from './context-window';

describe('resolveContextWindow', () => {
  test('defaults to 200k and infers 1M from usage, keeping the inference sticky', () => {
    expect(resolveContextWindow({ used: 10_000 })).toEqual({ window: DEFAULT_CLAUDE_CONTEXT_WINDOW, source: 'default' });
    expect(resolveContextWindow({ used: 250_000 })).toEqual({ window: LARGE_CLAUDE_CONTEXT_WINDOW, source: 'inferred' });
    const current = { used: 250_000, peak: 250_000, window: LARGE_CLAUDE_CONTEXT_WINDOW, windowSource: 'inferred' as const, compactions: 0, updatedAt: 0 };
    expect(resolveContextWindow({ used: 20_000, current })).toEqual({ window: LARGE_CLAUDE_CONTEXT_WINDOW, source: 'inferred' });
  });

  test('a configured [1m] model matches aliases and full ids of the same family only', () => {
    expect(resolveContextWindow({ used: 1, model: 'claude-opus-4-6', configuredModel: 'opus[1m]' })).toEqual({ window: LARGE_CLAUDE_CONTEXT_WINDOW, source: 'configured' });
    expect(resolveContextWindow({ used: 1, model: 'opus', configuredModel: 'claude-opus-4-6[1m]' })).toEqual({ window: LARGE_CLAUDE_CONTEXT_WINDOW, source: 'configured' });
    expect(resolveContextWindow({ used: 1, model: undefined, configuredModel: 'claude-opus-4-6[1m]' })).toEqual({ window: LARGE_CLAUDE_CONTEXT_WINDOW, source: 'configured' });
    expect(resolveContextWindow({ used: 1, model: 'claude-sonnet-4', configuredModel: 'claude-opus-4-6[1m]' })).toEqual({ window: DEFAULT_CLAUDE_CONTEXT_WINDOW, source: 'default' });
    expect(resolveContextWindow({ used: 1, model: 'claude-opus-4-6', configuredModel: 'claude-opus-4-6' })).toEqual({ window: DEFAULT_CLAUDE_CONTEXT_WINDOW, source: 'default' });
  });

  test.each([
    'claude-opus-5-6', 'claude-opus-4-7', 'claude-opus-4-8', 'claude-sonnet-5', 'claude-fable-5-1', 'claude-haiku-5-5', 'opus',
    'us.anthropic.claude-opus-4-8', 'claude-opus-4-7@20260101',
  ])('%s has the 1M window without a suffix', (model) => {
    expect(resolveContextWindow({ used: 1, model })).toEqual({ window: LARGE_CLAUDE_CONTEXT_WINDOW, source: 'default' });
  });

  test.each([
    'claude-opus-4-6', 'claude-sonnet-4-6', 'claude-haiku-4-5-20251001', 'claude-opus-4-20250514', 'claude-sonnet-4@20250514', 'claude-3-7-sonnet-20250219',
    'anthropic.claude-opus-4-6-v1:0',
  ])('%s keeps the 200k window', (model) => {
    expect(resolveContextWindow({ used: 1, model })).toEqual({ window: DEFAULT_CLAUDE_CONTEXT_WINDOW, source: 'default' });
  });

  test('an alias takes the version of the configured model of its family', () => {
    expect(resolveContextWindow({ used: 1, model: 'sonnet', configuredModel: 'claude-sonnet-4-6' }).window).toBe(DEFAULT_CLAUDE_CONTEXT_WINDOW);
    expect(resolveContextWindow({ used: 1, model: 'sonnet', configuredModel: 'claude-sonnet-5' }).window).toBe(LARGE_CLAUDE_CONTEXT_WINDOW);
    expect(resolveContextWindow({ used: 1, model: 'sonnet', configuredModel: 'claude-opus-4-6' }).window).toBe(LARGE_CLAUDE_CONTEXT_WINDOW);
  });

  test('the env override wins over everything and ignores garbage', () => {
    expect(resolveContextWindow({ used: 1, model: 'claude-opus-5[1m]', envOverride: '500000' })).toEqual({ window: 500_000, source: 'configured' });
    expect(resolveContextWindow({ used: 1, envOverride: 'lots' })).toEqual({ window: DEFAULT_CLAUDE_CONTEXT_WINDOW, source: 'default' });
    expect(resolveContextWindow({ used: 1, envOverride: '-5' })).toEqual({ window: DEFAULT_CLAUDE_CONTEXT_WINDOW, source: 'default' });
  });
});
