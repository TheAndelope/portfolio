/**
 * Shared helpers for the two content folders that are built from
 * `import.meta.glob` — `src/notes` and `src/projects`.
 */

/** "03-my-note.md" -> { order: 3, name: "my-note.md" } */
export function parseOrderPrefix(segment: string): { order: number; name: string } {
  const match = /^(\d+)[-_. ]+(.+)$/.exec(segment);
  if (!match) return { order: Number.MAX_SAFE_INTEGER, name: segment };
  return { order: Number(match[1]), name: match[2] };
}

/** Path segments of a glob key, relative to the content root. */
export function relativeSegments(globKey: string, rootPrefix: string): string[] {
  return globKey.replace(rootPrefix, '').split('/').filter(Boolean);
}

/** True for references that should be used exactly as written. */
export function isExternalRef(src: string): boolean {
  return /^(https?:)?\/\//i.test(src) || src.startsWith('data:') || src.startsWith('/');
}

/**
 * Resolve an image reference written inside a markdown file against a Vite
 * glob asset map. Relative refs are looked up from the document's own folder,
 * then by bare filename anywhere under the content root.
 */
export function resolveAssetRef(
  src: string,
  assetMap: Record<string, string>,
  rootPrefix: string,
  dirSegments: string[],
): string {
  if (isExternalRef(src)) return src;

  // Resolve the reference against the document's folder, collapsing "." and ".."
  // so `![x](../photos/y.png)` from a note in `writing/` finds `photos/y.png`.
  const wanted: string[] = [...dirSegments];
  for (const segment of src.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') wanted.pop();
    else wanted.push(segment);
  }

  const normalized = (key: string) =>
    relativeSegments(key, rootPrefix).map(seg => parseOrderPrefix(seg).name);

  for (const [key, url] of Object.entries(assetMap)) {
    const actual = normalized(key);
    if (actual.length === wanted.length && actual.every((seg, i) => seg === wanted[i])) return url;
  }

  const fileName = wanted[wanted.length - 1];
  for (const [key, url] of Object.entries(assetMap)) {
    const actual = normalized(key);
    if (actual[actual.length - 1] === fileName) return url;
  }

  return src;
}

/** "a slower speed of light" -> "a-slower-speed-of-light" */
export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
