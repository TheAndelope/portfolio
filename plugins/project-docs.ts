/**
 * Node-side lookup of a project's write-up.
 *
 * `src/utils/projectDocs.ts` does the same job for the browser via
 * `import.meta.glob`, which is unavailable here — but both MUST agree on the
 * slug, so both route through `slugify`.
 */

import fs from 'node:fs';
import path from 'node:path';
import type { Project } from '../src/types';
import { parseOrderPrefix, slugify } from '../src/utils/assetMap';

const PROJECTS_DIR = 'src/projects';

export interface ProjectDocSource {
  srcPath: string;
  raw: string;
}

function indexDocs(root: string): Map<string, string> {
  const bySlug = new Map<string, string>();

  const walk = (segments: string[]) => {
    const abs = path.join(root, PROJECTS_DIR, ...segments);
    if (!fs.existsSync(abs)) return;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      const next = [...segments, entry.name];
      if (entry.isDirectory()) {
        walk(next);
      } else if (entry.name.toLowerCase().endsWith('.md')) {
        const bare = parseOrderPrefix(entry.name).name.replace(/\.md$/i, '');
        bySlug.set(slugify(bare), `${PROJECTS_DIR}/${next.join('/')}`);
      }
    }
  };

  walk([]);
  return bySlug;
}

export function getProjectDocSource(root: string, project: Project): ProjectDocSource | null {
  const srcPath = indexDocs(root).get(slugify(project.doc ?? project.title));
  if (!srcPath) return null;
  try {
    return { srcPath, raw: fs.readFileSync(path.join(root, srcPath), 'utf8') };
  } catch {
    return null;
  }
}
