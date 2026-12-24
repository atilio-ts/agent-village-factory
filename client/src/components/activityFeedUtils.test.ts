import { describe, it, expect } from 'bun:test';
import { isPath } from './activityFeedUtils';
import { isError } from './activityFeedUtils';
import { getAgentNameFallback } from './activityFeedUtils';
import { resolvePath } from './activityFeedUtils';

describe('isPath', () => {
  it('returns true for absolute path with extension', () => {
    expect(isPath('/Users/foo/src/bar.ts')).toBe(true);
  });

  it('returns true for relative path with extension', () => {
    expect(isPath('src/components/Foo.tsx')).toBe(true);
  });

  it('returns true for dot-leading paths', () => {
    expect(isPath('./scripts/build.sh')).toBe(true);
  });

  it('returns false for plain bash command', () => {
    expect(isPath('git status')).toBe(false);
  });

  it('returns false for grep pattern with quotes', () => {
    expect(isPath('"AgentState" --include=*.ts')).toBe(false);
  });

  it('returns false for empty string', () => {
    expect(isPath('')).toBe(false);
  });

  it('returns false for command with embedded slash', () => {
    expect(isPath('ls -la /tmp')).toBe(false);
  });
});

describe('isError', () => {
  it('returns true when detail contains "→ exit "', () => {
    expect(isError('Bash', 'npm run build → exit 1')).toBe(true);
  });

  it('returns true when detail starts with "error:"', () => {
    expect(isError('Bash', 'error: command not found')).toBe(true);
  });

  it('returns false for non-Bash actions even with error keyword', () => {
    expect(isError('Read', 'error: file not found')).toBe(false);
  });

  it('returns false for plain Bash success', () => {
    expect(isError('Bash', 'git status')).toBe(false);
  });
});

describe('getAgentNameFallback', () => {
  it('extracts descriptor from agent-<descriptor>-<hex> id', () => {
    expect(getAgentNameFallback('agent-code-reviewer-abc123def4567890')).toBe('code-reviewer');
  });

  it('returns first 12 chars of rest if no hex match', () => {
    expect(getAgentNameFallback('agent-someweirdformat')).toBe('someweirdfor');
  });

  it('returns first 8 chars for non-agent-prefixed id', () => {
    expect(getAgentNameFallback('abc12345-def6-7890-1234-567890abcdef')).toBe('abc12345');
  });
});

describe('resolvePath', () => {
  it('returns absolute path unchanged', () => {
    expect(resolvePath('/Users/foo/bar.ts', '/cwd')).toBe('/Users/foo/bar.ts');
  });

  it('resolves relative path against cwd', () => {
    expect(resolvePath('src/foo.ts', '/Users/me/project')).toBe('/Users/me/project/src/foo.ts');
  });

  it('handles cwd with trailing slash', () => {
    expect(resolvePath('foo.ts', '/Users/me/project/')).toBe('/Users/me/project/foo.ts');
  });

  it('returns null when cwd is undefined and path is relative', () => {
    expect(resolvePath('src/foo.ts', undefined)).toBeNull();
  });

  it('returns null for ~ paths (vscode:// does not handle them)', () => {
    expect(resolvePath('~/notes.md', '/cwd')).toBeNull();
  });

  it('returns null for empty input', () => {
    expect(resolvePath('', '/cwd')).toBeNull();
  });
});
