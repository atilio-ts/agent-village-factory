/**
 * Categorisation of asset-load failures for the BootScene error screen:
 * "did I break the characters or the village?" reads better than a raw path list.
 */

export interface AssetCategorySummary {
  /** Stable id used by callers that want to style categories differently. */
  id: 'hero' | 'village' | 'ui' | 'other';
  /** Human-readable label for the boot screen / editor banner. */
  label: string;
  count: number;
}

export interface GroupedMissingAssets {
  total: number;
  categories: AssetCategorySummary[];
  /** Relative paths (public-root-relative when possible) for sampling. */
  samples: string[];
}

/**
 * Strip the origin and leading slash from a loader URL so samples display
 * as `assets/themes/...` rather than `http://localhost:4445/assets/themes/...`.
 */
function normalisePath(raw: string): string {
  try {
    const u = new URL(raw);
    return u.pathname.replace(/^\//, '');
  } catch {
    return raw.replace(/^\//, '');
  }
}

function classify(path: string): AssetCategorySummary['id'] {
  const p = path.toLowerCase();
  if (p.includes('/troops/') || p.includes('/chars/') || p.endsWith('critters.png')) return 'hero';
  if (p.includes('/village16/')) return 'village';
  if (p.endsWith('logo.png')) return 'ui';
  return 'other';
}

const CATEGORY_ORDER: AssetCategorySummary['id'][] = [
  'hero',
  'village',
  'ui',
  'other',
];

const CATEGORY_LABEL: Record<AssetCategorySummary['id'], string> = {
  hero: 'Characters',
  village: 'Village map and effects',
  ui: 'Logo',
  other: 'Other',
};

export function groupMissingByCategory(rawPaths: readonly string[]): GroupedMissingAssets {
  const normalised = rawPaths.map(normalisePath);
  const counts = new Map<AssetCategorySummary['id'], number>();
  for (const p of normalised) {
    const id = classify(p);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  // Preserve a consistent display order and drop empty buckets so the UI
  // only shows categories that were actually affected.
  const categories: AssetCategorySummary[] = CATEGORY_ORDER
    .filter((id) => (counts.get(id) ?? 0) > 0)
    .map((id) => ({ id, label: CATEGORY_LABEL[id], count: counts.get(id)! }));

  return {
    total: normalised.length,
    categories,
    samples: normalised,
  };
}
