import type { ThemeId, ThemeManifest } from './types';
import { tinySwordsCc0Theme } from './tiny-swords-cc0';

const THEMES: Record<ThemeId, ThemeManifest> = {
  'tiny-swords-cc0': tinySwordsCc0Theme,
};

export function getActiveTheme(): ThemeManifest {
  return THEMES['tiny-swords-cc0'];
}
