import { describe, expect, test } from 'bun:test';
import { parseNotification } from './notification';

describe('parseNotification', () => {
  test('a permission prompt yields the session and a one-line message', () => {
    const r = parseNotification({ session_id: 'abc', hook_event_name: 'Notification', notification_type: 'permission_prompt', message: 'Claude needs\nyour permission' });
    expect(r).toEqual({ kind: 'permission', sessionId: 'abc', message: 'Claude needs your permission' });
  });

  test('long messages are cut to 200 characters', () => {
    const r = parseNotification({ session_id: 'abc', notification_type: 'permission_prompt', message: 'x'.repeat(500) });
    expect(r.kind === 'permission' && r.message.length).toBe(200);
  });

  test('other notification types are ignored', () => {
    expect(parseNotification({ session_id: 'abc', notification_type: 'idle_prompt' })).toEqual({ kind: 'ignored' });
  });

  test('non-objects, arrays and a missing session_id are invalid', () => {
    for (const body of [null, 'text', 1, [1], { notification_type: 'permission_prompt' }, { session_id: '' }]) {
      expect(parseNotification(body).kind).toBe('invalid');
    }
  });
});
