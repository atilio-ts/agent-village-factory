import { describe, it, expect, beforeEach } from 'bun:test';

// Bun's test runtime has no DOM, so shim localStorage before the module under
// test loads. An in-memory Storage-shaped object is enough — the util only
// calls getItem/setItem/removeItem.
if (typeof globalThis.localStorage === 'undefined') {
  const store = new Map<string, string>();
  const shim: Storage = {
    get length() { return store.size; },
    clear: () => store.clear(),
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    removeItem: (k: string) => { store.delete(k); },
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: shim, configurable: true });
}

import { DISMISS_KEY, isDismissed, setDismissed, resetDismissal } from './noInstallBannerStorage';

describe('noInstallBannerStorage', () => {
  beforeEach(() => {
    localStorage.removeItem(DISMISS_KEY);
  });

  it('returns false when nothing stored', () => {
    expect(isDismissed()).toBe(false);
  });

  it('returns true after setDismissed()', () => {
    setDismissed();
    expect(isDismissed()).toBe(true);
  });

  it('resetDismissal clears the key', () => {
    setDismissed();
    resetDismissal();
    expect(isDismissed()).toBe(false);
  });
});
