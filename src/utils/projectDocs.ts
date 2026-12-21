/**
 * Long-form write-ups for the project detail windows.
 *
 * HOW TO ADD ONE — drop a markdown file into `src/projects/` named after the
 * project's title, lowercased with dashes. Nothing to register.
 *
 *   "trivialguessr"           ->  src/projects/trivialguessr.md
 *   "a slower speed of light" ->  src/projects/a-slower-speed-of-light.md
 *   "hush."                   ->  src/projects/hush.md
 *
 * Or set `doc: 'some-file'` on the project in `src/data/projects.ts` to point
 * at a different name. A project with no doc just falls back to its
 * `description` / `tagline`, exactly as before.
 *
 * Images go in the same folder (or a subfolder) and are referenced with plain
 * markdown — `![caption](shots/architecture.png)`. Absolute paths out of
 * /public (`/thumbnails/foo.png`) and full URLs work too.
 */

import { Project } from '../types';
import { parseOrderPrefix, relativeSegments, resolveAssetRef, slugify } from './assetMap';

const ROOT_PREFIX = '/src/projects/';

const markdownFiles = import.meta.glob('/src/projects/**/*.md', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>;

const assetFiles = import.meta.glob('/src/projects/**/*.{png,jpg,jpeg,gif,webp,svg,avif,bmp,PNG,JPG,JPEG,GIF,WEBP,SVG,AVIF,BMP}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

export interface ProjectDoc {
  /** Raw markdown */
  content: string;
  /** Folder the doc lives in, relative to src/projects (empty at the root) */
  dirSegments: string[];
}

/** slug -> doc, built once at module load. */
const docsBySlug = new Map<string, ProjectDoc>();

for (const [key, content] of Object.entries(markdownFiles)) {
  const segments = relativeSegments(key, ROOT_PREFIX).map(seg => parseOrderPrefix(seg).name);
  const fileName = segments[segments.length - 1].replace(/\.md$/i, '');
  docsBySlug.set(slugify(fileName), { content, dirSegments: segments.slice(0, -1) });
}

export function getProjectDoc(project: Project): ProjectDoc | null {
  const slug = slugify(project.doc ?? project.title);
  return docsBySlug.get(slug) ?? null;
}

/** Resolve an image reference inside a project doc to a real URL. */
export function resolveProjectAsset(src: string, dirSegments: string[]): string {
  return resolveAssetRef(src, assetFiles, ROOT_PREFIX, dirSegments);
}

/** Every image a project's write-up will need — used to warm the cache on open. */
export function projectDocImageUrls(project: Project): string[] {
  const doc = getProjectDoc(project);
  if (!doc) return [];
  const urls: string[] = [];
  const pattern = /!\[[^\]]*\]\(([^)\s]+)\)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(doc.content)) !== null) {
    urls.push(resolveProjectAsset(match[1], doc.dirSegments));
  }
  return urls;
}
