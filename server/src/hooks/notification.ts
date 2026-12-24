/** Largest hook payload accepted; Claude Code sends well under 1 KB. */
export const MAX_NOTIFICATION_BYTES = 64 * 1024;
const MESSAGE_MAX = 200;

export type NotificationResult =
  | { kind: 'permission'; sessionId: string; message: string }
  | { kind: 'ignored' }
  | { kind: 'invalid'; error: string };

/** Reads the payload of Claude Code's Notification hook; only permission prompts are acted on. */
export function parseNotification(body: unknown): NotificationResult {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return { kind: 'invalid', error: 'expected a JSON object' };
  const { session_id: sessionId, notification_type: type, message } = body as Record<string, unknown>;
  if (typeof sessionId !== 'string' || sessionId.length === 0) return { kind: 'invalid', error: 'session_id is required' };
  if (type !== 'permission_prompt') return { kind: 'ignored' };
  const text = typeof message === 'string' ? Array.from(message.replace(/\s+/g, ' ').trim()).slice(0, MESSAGE_MAX).join('') : '';
  return { kind: 'permission', sessionId, message: text };
}
