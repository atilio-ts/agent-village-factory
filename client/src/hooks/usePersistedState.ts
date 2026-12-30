import { useCallback, useEffect, useState } from 'react';

/** State kept in localStorage under `key`; `parse` turns whatever is stored, or null, into a valid value. */
export function usePersistedState<T extends object>(
  key: string,
  parse: (raw: string | null) => T,
  merge: (base: T, patch: Partial<T>) => T,
  serialize: (value: T) => string = JSON.stringify,
): [T, (patch: Partial<T>) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      return parse(window.localStorage.getItem(key));
    } catch {
      return parse(null); // storage blocked by the browser
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(key, serialize(value));
    } catch { /* quota or private mode: the value lives until the page closes */ }
  }, [key, serialize, value]);

  const update = useCallback((patch: Partial<T>) => setValue((prev) => merge(prev, patch)), [merge]);
  return [value, update];
}
