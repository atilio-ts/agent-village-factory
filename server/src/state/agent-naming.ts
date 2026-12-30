export function cwdBasename(cwd: string): string {
  const parts = cwd.split('/').filter((p) => p.length > 0);
  return parts[parts.length - 1] ?? cwd;
}

export function looksLikeSessionPrefix(name: string): boolean {
  return /^[a-f0-9]{8}$/i.test(name);
}

/** Claude Code subagent transcripts are keyed by filename: `agent-<descriptor?>-<hex>`. */
export function isSubagentSessionId(sessionId: string): boolean {
  return sessionId.startsWith('agent-');
}

/**
 * Subagent filenames look like `agent-<descriptor?>-<16+ hex>`. We use the
 * descriptor when present, otherwise a short hex prefix — the parent session's
 * slug must NOT be used (it's propagated verbatim into subagent JSONL lines).
 */
function deriveSubagentName(sessionId: string): string {
  const rest = sessionId.slice('agent-'.length);
  const m = rest.match(/^(.*?)-([a-f0-9]{16,})$/);
  if (m !== null && m[1] !== undefined && m[1].length > 0) return m[1];
  return rest.slice(0, 12);
}

export function deriveAgentName(slug: string | undefined, cwd: string | undefined, sessionId: string): string {
  if (isSubagentSessionId(sessionId)) return deriveSubagentName(sessionId);
  if (slug !== undefined) return slug;
  if (cwd !== undefined && cwd.length > 0) return cwdBasename(cwd);
  return sessionId.slice(0, 8);
}

/** A cwd with or without a trailing slash is the same project. */
export function projectKey(cwd: string): string {
  return cwd.replace(/\/+$/, '');
}
