/**
 * Emits one static HTML file per note and per project so shared links unfurl
 * with their own title and description.
 *
 * Crawlers for Discord, Slack and Twitter do not run JavaScript, so a title set
 * by the client never reaches them. The only fix on static hosting is real HTML
 * at the real URL — which is what this produces.
 *
 * Runs in `closeBundle`: by then Vite has written `dist/index.html` with the
 * hashed asset URLs already injected, so it can be used verbatim as a template.
 * (`generateBundle` would mean depending on the intra-hook ordering of Vite's
 * own HTML plugin, and `writeBundle` runs once per output.)
 *
 * Interaction with vercel.json: Vercel checks the output filesystem BEFORE
 * applying `rewrites`, so these files win and the SPA fallback only catches
 * what's left. That is why the rewrite must not be expressed as a legacy
 * `routes` array, which matches before the filesystem.
 */

import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { buildDateMap } from './note-dates';
import { DEFAULT_OG_IMAGE, SITE_DESCRIPTION, SITE_NAME, SITE_ORIGIN } from '../src/config/site';
import {
  RESERVED_SLUGS,
  appForFile,
  extractDescription,
  extractTitle,
  displayFileName,
  noteSlug,
  noteUrlPath,
} from '../src/utils/noteMeta';
import { parseOrderPrefix, slugify } from '../src/utils/assetMap';
import { projectsData } from '../src/data/projects';
import { getProjectDocSource } from './project-docs';

const NOTES_DIR = 'src/notes';

interface Page {
  urlPath: string;
  title: string;
  description: string;
  created?: number;
  updated?: number;
  image?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const isoOrUndefined = (unixSeconds?: number) =>
  unixSeconds ? new Date(unixSeconds * 1000).toISOString() : undefined;

/** Every note file under src/notes, as raw path segments. */
function walkNotes(root: string): { segments: string[]; srcPath: string }[] {
  const out: { segments: string[]; srcPath: string }[] = [];

  const walk = (segments: string[]) => {
    const abs = path.join(root, NOTES_DIR, ...segments);
    if (!fs.existsSync(abs)) return;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      if (entry.name.startsWith('_')) continue;
      const next = [...segments, entry.name];
      if (entry.isDirectory()) walk(next);
      else if (appForFile(entry.name)) {
        out.push({ segments: next, srcPath: `${NOTES_DIR}/${next.join('/')}` });
      }
    }
  };

  walk([]);
  return out;
}

/**
 * Authoring mistakes that would otherwise produce a nondeterministic or
 * unreachable permalink. Hard-failing is deliberate: a silently renamed URL is
 * worse than a failed build, because it breaks links already shared.
 */
function findCollisions(root: string): string[] {
  const problems: string[] = [];
  const claimed = new Map<string, string>();

  const claim = (urlPath: string, source: string) => {
    const existing = claimed.get(urlPath);
    if (existing) {
      problems.push(`${urlPath} is claimed by both "${existing}" and "${source}"`);
      return;
    }
    claimed.set(urlPath, source);
  };

  const walkFolders = (segments: string[]) => {
    const abs = path.join(root, NOTES_DIR, ...segments);
    if (!fs.existsSync(abs)) return;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const next = [...segments, entry.name];
      const slug = noteSlug(entry.name);
      if ((RESERVED_SLUGS as readonly string[]).includes(slug)) {
        problems.push(
          `folder "${NOTES_DIR}/${next.join('/')}" uses the reserved slug "${slug}"`,
        );
      }
      claim(noteUrlPath(next), `${NOTES_DIR}/${next.join('/')}/`);
      walkFolders(next);
    }
  };

  walkFolders([]);
  for (const note of walkNotes(root)) claim(noteUrlPath(note.segments), note.srcPath);

  const projectSlugs = new Map<string, string>();
  for (const project of projectsData.projects) {
    const slug = slugify(project.title);
    const existing = projectSlugs.get(slug);
    if (existing) problems.push(`/projects/${slug} is claimed by both "${existing}" and "${project.title}"`);
    projectSlugs.set(slug, project.title);
  }

  return problems;
}

/** Index pages for the notes root, each notes folder, and the projects window. */
function collectFolderPages(root: string): Page[] {
  const pages: Page[] = [
    {
      urlPath: '/notes',
      title: 'notes',
      description: 'Notes, posts and misc writing.',
    },
    {
      urlPath: '/projects',
      title: 'projects',
      description: 'Things I have built.',
    },
  ];

  const walk = (segments: string[]) => {
    const abs = path.join(root, NOTES_DIR, ...segments);
    if (!fs.existsSync(abs)) return;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('_')) continue;
      const next = [...segments, entry.name];
      pages.push({
        urlPath: noteUrlPath(next),
        title: parseOrderPrefix(entry.name).name,
        description: `Notes filed under ${parseOrderPrefix(entry.name).name}.`,
      });
      walk(next);
    }
  };

  walk([]);
  return pages;
}

function collectPages(root: string): Page[] {
  const dates = buildDateMap(root);
  const pages: Page[] = collectFolderPages(root);

  for (const note of walkNotes(root)) {
    const raw = fs.readFileSync(path.join(root, note.srcPath), 'utf8');
    const stamps = dates[note.srcPath];
    const fileName = note.segments[note.segments.length - 1];
    pages.push({
      urlPath: noteUrlPath(note.segments),
      title: extractTitle(raw, displayFileName(fileName)),
      description: extractDescription(raw),
      created: stamps?.c,
      updated: stamps?.u,
    });
  }

  for (const project of projectsData.projects) {
    const doc = getProjectDocSource(root, project);
    pages.push({
      urlPath: `/projects/${slugify(project.title)}`,
      title: project.title,
      description: doc ? extractDescription(doc.raw) : project.description ?? project.tagline,
      created: doc ? dates[doc.srcPath]?.c : undefined,
      updated: doc ? dates[doc.srcPath]?.u : undefined,
      image: project.image,
    });
  }

  return pages;
}

function renderMeta(page: Page): string {
  const title = `${page.title} — ${SITE_NAME}`;
  const description = page.description || SITE_DESCRIPTION;
  const url = `${SITE_ORIGIN}${page.urlPath}`;
  const image = `${SITE_ORIGIN}${page.image ?? DEFAULT_OG_IMAGE}`;
  const published = isoOrUndefined(page.created);
  const modified = isoOrUndefined(page.updated);

  const tags = [
    ['name', 'description', description],
    ['property', 'og:type', 'article'],
    ['property', 'og:title', title],
    ['property', 'og:description', description],
    ['property', 'og:url', url],
    ['property', 'og:image', image],
    ['property', 'og:site_name', SITE_NAME],
    ...(published ? [['property', 'article:published_time', published]] : []),
    ...(modified ? [['property', 'article:modified_time', modified]] : []),
    ['name', 'twitter:card', 'summary_large_image'],
    ['name', 'twitter:title', title],
    ['name', 'twitter:description', description],
    ['name', 'twitter:image', image],
  ];

  return [
    `<link rel="canonical" href="${escapeHtml(url)}">`,
    ...tags.map(([attr, key, value]) => `<meta ${attr}="${key}" content="${escapeHtml(value)}">`),
  ].join('\n  ');
}

/** Tags index.html ships as site-wide defaults, which each page overrides. */
const BASELINE_META =
  /[ \t]*<(?:meta\s+(?:name|property)="(?:description|og:[\w:]+|twitter:[\w:]+)"[^>]*|link\s+rel="canonical"[^>]*)>\r?\n?/gi;

function buildPageHtml(template: string, page: Page): string {
  const title = escapeHtml(`${page.title} — ${SITE_NAME}`);

  // Strip the baseline tags first. Appending without removing leaves two
  // og:title tags in the document, and crawlers read the first — so every
  // shared link would silently unfurl with the generic site card instead.
  const stripped = template.replace(BASELINE_META, '');

  // Replace rather than append, for the same reason.
  const withTitle = /<title>[\s\S]*?<\/title>/i.test(stripped)
    ? stripped.replace(/<title>[\s\S]*?<\/title>/i, `<title>${title}</title>`)
    : stripped.replace(/<\/head>/i, `<title>${title}</title>\n</head>`);

  return withTitle.replace(/<\/head>/i, `  ${renderMeta(page)}\n</head>`);
}

function writeSitemap(outDir: string, pages: Page[]): void {
  const urls = ['/', '/notes', '/projects', ...pages.map(page => page.urlPath)];
  const body = urls
    .map(url => {
      const page = pages.find(candidate => candidate.urlPath === url);
      const lastmod = isoOrUndefined(page?.updated);
      return `  <url><loc>${escapeHtml(`${SITE_ORIGIN}${url}`)}</loc>${
        lastmod ? `<lastmod>${lastmod}</lastmod>` : ''
      }</url>`;
    })
    .join('\n');

  fs.writeFileSync(
    path.join(outDir, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`,
    'utf8',
  );

  fs.writeFileSync(
    path.join(outDir, 'robots.txt'),
    `User-agent: *\nAllow: /\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`,
    'utf8',
  );
}

export function prerenderNotesPlugin(): Plugin {
  let root = process.cwd();
  let outDir = 'dist';
  let isBuild = false;

  return {
    name: 'prerender-notes',

    configResolved(config) {
      root = config.root;
      outDir = path.resolve(config.root, config.build.outDir);
      isBuild = config.command === 'build';
    },

    buildStart() {
      const problems = findCollisions(root);
      if (problems.length === 0) return;
      const message = `Permalink collisions:\n  - ${problems.join('\n  - ')}`;
      // Fail the build, but only warn in dev so the server still starts and the
      // author can see what to fix.
      if (isBuild) this.error(message);
      else this.warn(message);
    },

    closeBundle() {
      const templatePath = path.join(outDir, 'index.html');
      if (!fs.existsSync(templatePath)) return;
      const template = fs.readFileSync(templatePath, 'utf8');

      const pages = collectPages(root);
      for (const page of pages) {
        const html = buildPageHtml(template, page);
        const relative = page.urlPath.replace(/^\//, '');

        // Emit both shapes a static host might look for when resolving an
        // extensionless request: "<path>/index.html" and "<path>.html". Which
        // one gets used depends on the host, and guessing wrong means the page
        // silently falls through to the SPA shell with generic meta tags.
        const dir = path.join(outDir, relative);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');

        const sibling = path.join(outDir, `${relative}.html`);
        fs.mkdirSync(path.dirname(sibling), { recursive: true });
        fs.writeFileSync(sibling, html, 'utf8');
      }

      writeSitemap(outDir, pages);
      this.info?.(`prerendered ${pages.length} pages`);
    },
  };
}
