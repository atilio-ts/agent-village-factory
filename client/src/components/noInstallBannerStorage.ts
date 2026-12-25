export const DISMISS_KEY = 'agent-quest:no-install-dismissed';

/** Whether the user dismissed the empty-state banner. */
export function isDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

export function setDismissed(): void {
  try { localStorage.setItem(DISMISS_KEY, '1'); } catch {}
}

export function resetDismissal(): void {
  try { localStorage.removeItem(DISMISS_KEY); } catch {}
}
