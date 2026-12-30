import { usePersistedState } from './usePersistedState';

export type PartyFoldState = 'full' | 'icons';

export interface PartyPrefs {
  foldState: PartyFoldState;
}

export const DEFAULT_PARTY_PREFS: PartyPrefs = {
  foldState: 'icons',
};

const STORAGE_KEY = 'agentquest:partyBar:prefs';

const FOLD_STATES: PartyFoldState[] = ['full', 'icons'];

function isPartyFoldState(v: unknown): v is PartyFoldState {
  return typeof v === 'string' && (FOLD_STATES as string[]).includes(v);
}

export function parsePartyPrefs(raw: string | null): PartyPrefs {
  if (raw === null) return DEFAULT_PARTY_PREFS;
  let obj: unknown;
  try { obj = JSON.parse(raw); } catch { return DEFAULT_PARTY_PREFS; }
  if (obj === null || typeof obj !== 'object') return DEFAULT_PARTY_PREFS;
  const o = obj as Record<string, unknown>;
  return {
    foldState: isPartyFoldState(o.foldState) ? o.foldState : DEFAULT_PARTY_PREFS.foldState,
  };
}

export function mergePartyPrefs(base: PartyPrefs, patch: Partial<PartyPrefs>): PartyPrefs {
  return { ...base, ...patch };
}

export function usePartyPrefs(): [PartyPrefs, (patch: Partial<PartyPrefs>) => void] {
  return usePersistedState(STORAGE_KEY, parsePartyPrefs, mergePartyPrefs);
}
