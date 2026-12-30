import { usePersistedState } from './usePersistedState';

/** App-wide user settings persisted to localStorage; `parseSettings` falls back to defaults for any field it can't read. */
export interface AppSettings {
  /** Master switch for desktop (Web Notification API) notifications. */
  notificationsEnabled: boolean;
  /** Show dismissable in-app toasts (works on any browser, no OS permission). */
  inAppToasts: boolean;
  /** Play a sound alongside notifications. */
  soundEnabled: boolean;
  /** Notification sound volume, 0..1. */
  volume: number;
  /** Notify when a (main) agent finishes its turn and awaits the user. */
  notifyWaiting: boolean;
  /** Notify when a (main) agent hits an error. */
  notifyError: boolean;
  /** Draw the context-occupancy bar above each hero on the map. */
  showContextBars: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  notificationsEnabled: false, // opt-in: also needs browser permission
  inAppToasts: true,           // on by default — reliable everywhere, no permission
  soundEnabled: true,
  volume: 0.5,
  notifyWaiting: true,
  notifyError: true,
  showContextBars: true,
};

const STORAGE_KEY = 'agentquest:settings';
const SCHEMA_VERSION = 1;

function isBool(v: unknown): v is boolean {
  return typeof v === 'boolean';
}

function clampVolume(v: unknown): number {
  if (typeof v !== 'number' || Number.isNaN(v)) return DEFAULT_SETTINGS.volume;
  if (v < 0) return 0;
  if (v > 1) return 1;
  return v;
}

export function parseSettings(raw: string | null): AppSettings {
  if (raw === null) return DEFAULT_SETTINGS;
  let obj: unknown;
  try { obj = JSON.parse(raw); } catch { return DEFAULT_SETTINGS; }
  if (obj === null || typeof obj !== 'object') return DEFAULT_SETTINGS;
  const o = obj as Record<string, unknown>;
  return {
    notificationsEnabled: isBool(o.notificationsEnabled) ? o.notificationsEnabled : DEFAULT_SETTINGS.notificationsEnabled,
    inAppToasts: isBool(o.inAppToasts) ? o.inAppToasts : DEFAULT_SETTINGS.inAppToasts,
    soundEnabled: isBool(o.soundEnabled) ? o.soundEnabled : DEFAULT_SETTINGS.soundEnabled,
    volume: clampVolume(o.volume),
    notifyWaiting: isBool(o.notifyWaiting) ? o.notifyWaiting : DEFAULT_SETTINGS.notifyWaiting,
    notifyError: isBool(o.notifyError) ? o.notifyError : DEFAULT_SETTINGS.notifyError,
    showContextBars: isBool(o.showContextBars) ? o.showContextBars : DEFAULT_SETTINGS.showContextBars,
  };
}

export function mergeSettings(base: AppSettings, patch: Partial<AppSettings>): AppSettings {
  const next = { ...base, ...patch };
  next.volume = clampVolume(next.volume);
  return next;
}

function serialize(s: AppSettings): string {
  return JSON.stringify({ v: SCHEMA_VERSION, ...s });
}

export function useSettings(): [AppSettings, (patch: Partial<AppSettings>) => void] {
  return usePersistedState(STORAGE_KEY, parseSettings, mergeSettings, serialize);
}
