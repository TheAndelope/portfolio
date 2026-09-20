/**
 * Pure helpers shared by the browser bundle (`notesFs.ts`) and the build
 * (`vite.config.ts` -> `plugins/*`).
 *
 * ⚠ KEEP THIS FILE DEPENDENCY-FREE. Vite compiles `vite.config.ts` with esbuild
 * in a plain Node context, so the moment anything here imports `import.meta.glob`,
 * `document`, React, or a Vite runtime API, the config build fails with a
 * confusing error. Only plain TypeScript and imports from `assetMap.ts`.
 *
 * Both sides MUST derive slugs through these functions. If the build and the
 * client disagree on a slug, prerendered pages land at URLs the router can't
 * resolve, and the failure is silent.
 */

import { parseOrderPrefix, slugify } from './assetMap';

/** Which XP application opens a given file. */
export type NoteApp = 'notepad' | 'wordpad' | 'imageviewer';

export const NOTE_SOURCE_EXTENSIONS = ['.txt', '.md'] as const;

/** Slugs we mount ourselves and therefore can't let a real folder claim. */
export const RESERVED_SLUGS = ['all-posts'] as const;

export const ALL_POSTS_NAME = 'All Posts';
export const ALL_POSTS_SLUG = 'all-posts';

export interface Frontmatter {
  title?: string;
  description?: string;
  /** ISO date; overrides the git-derived created date. */
  date?: string;
  /** ISO date; overrides the git-derived updated date. */
  updated?: string;
}

export interface ParsedNote {
  frontmatter: Frontmatter;
  /** The markdown with any frontmatter block removed. */
  body: string;
}

/**
 * Minimal `---` block parser: flat `key: value` pairs only, no nesting, no
 * lists. Deliberately not YAML — a note only needs four keys, and a real YAML
 * parser is a dependency we don't otherwise have a use for.
 */
export function parseFrontmatter(raw: string): ParsedNote {
  const match = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n?/.exec(raw);
  if (!match) return { frontmatter: {}, body: raw };

  const frontmatter: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const pair = /^([A-Za-z][A-Za-z0-9_-]*)\s*:\s*(.*)$/.exec(line.trim());
    if (!pair) continue;
    // Strip matching surrounding quotes, if any.
    frontmatter[pair[1].toLowerCase()] = pair[2].trim().replace(/^(['"])(.*)\1$/, '$2');
  }

  return { frontmatter, body: raw.slice(match[0].length) };
}

/** ".md" | ".txt" | "" — always lowercase. */
export function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot === -1 ? '' : fileName.slice(dot).toLowerCase();
}

/**
 * The extension decides which application opens the file, exactly like a real
 * desktop — and, because the Explorer shows the extension, the UI can never
 * lie about what a double-click will do.
 *
 *   foo.txt -> Notepad   (verbatim monospace)
 *   foo.md  -> WordPad   (rendered prose, displayed as foo.doc)
 */
export function appForFile(rawFileName: string): NoteApp | null {
  switch (extensionOf(rawFileName)) {
    case '.txt': return 'notepad';
    case '.md': return 'wordpad';
    default: return null;
  }
}

/** Display extension shown in the Explorer: `.md` masquerades as `.doc`. */
export function displayExtension(rawFileName: string): string {
  return extensionOf(rawFileName) === '.md' ? '.doc' : extensionOf(rawFileName);
}

/**
 * "03-my-post.md" -> "my-post.doc". The numeric prefix only controls ordering
 * and never appears in the UI or in a URL.
 */
export function displayFileName(rawFileName: string): string {
  const { name } = parseOrderPrefix(rawFileName);
  const ext = extensionOf(name);
  if (!ext) return name;
  return name.slice(0, -ext.length) + displayExtension(name);
}

/** "03-my-post.md" -> "my-post". Also used for folders (no extension). */
export function noteSlug(rawSegment: string): string {
  const { name } = parseOrderPrefix(rawSegment);
  const ext = extensionOf(name);
  return slugify(ext ? name.slice(0, -ext.length) : name);
}

/**
 * Canonical URL for a note or folder, from its path segments relative to
 * `src/notes` (raw segments, order prefixes still attached).
 */
export function noteUrlPath(rawSegments: string[]): string {
  const slugs = rawSegments.map(noteSlug).filter(Boolean);
  return slugs.length === 0 ? '/notes' : `/notes/${slugs.join('/')}`;
}

export function projectUrlPath(title: string): string {
  return `/projects/${slugify(title)}`;
}

const INLINE_MARKDOWN = /(\*\*|__|[*_`~])/g;
const LINK_SYNTAX = /\[([^\]]*)\]\([^)]*\)/g;
const IMAGE_SYNTAX = /!\[[^\]]*\]\([^)]*\)/g;
const HTML_COMMENT = /<!--[\s\S]*?-->/g;

/** Strip markdown decoration down to readable plain text. */
function toPlainText(markdown: string): string {
  return markdown
    .replace(IMAGE_SYNTAX, '')
    .replace(LINK_SYNTAX, '$1')
    .replace(INLINE_MARKDOWN, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Title for `<title>` / OG tags: explicit frontmatter, else the first heading,
 * else the first non-empty line, else the display filename.
 */
export function extractTitle(raw: string, fallbackName: string): string {
  const { frontmatter, body } = parseFrontmatter(raw);
  if (frontmatter.title) return frontmatter.title;

  const lines = body.replace(HTML_COMMENT, '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) return toPlainText(heading[1]);
    // Setext style: a line underlined with === or ---
    const next = (lines[i + 1] ?? '').trim();
    if (/^(=+|-+)$/.test(next) && next.length >= 3) return toPlainText(line);
    return toPlainText(line);
  }
  return fallbackName;
}

/** Truncate on a word boundary rather than mid-word. */
function truncate(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > limit * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[,.;:]$/, '')}…`;
}

/**
 * Unfurl text: explicit frontmatter `description`, else the first real
 * paragraph after the title.
 */
export function extractDescription(raw: string, limit = 155): string {
  const { frontmatter, body } = parseFrontmatter(raw);
  if (frontmatter.description) return truncate(frontmatter.description, limit);

  const lines = body.replace(HTML_COMMENT, '').split(/\r?\n/);
  const paragraph: string[] = [];
  let skippedTitle = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    if (!line) {
      if (paragraph.length > 0) break;
      continue;
    }
    // Skip the title, however it was written.
    if (!skippedTitle) {
      const next = (lines[i + 1] ?? '').trim();
      if (/^#{1,6}\s+/.test(line) || (/^(=+|-+)$/.test(next) && next.length >= 3)) {
        skippedTitle = true;
        if (!/^#{1,6}\s+/.test(line)) i++; // also skip the underline
        continue;
      }
      skippedTitle = true;
    }
    // Skip structural lines that make poor summaries.
    if (/^(=+|-+|\*{3,}|_{3,})$/.test(line)) continue;
    if (/^!\[/.test(line) || /^```/.test(line)) continue;

    paragraph.push(line);
  }

  return truncate(toPlainText(paragraph.join(' ')), limit);
}
