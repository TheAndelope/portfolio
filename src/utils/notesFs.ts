/**
 * A tiny read-only "file system" behind the notes explorer — the blog.
 *
 * HOW TO ADD CONTENT — drop files into `src/notes/`. Nothing to register.
 *
 *   src/notes/
 *     hello.txt                 ->  hello.txt, opens in Notepad (verbatim)
 *     an-essay.md               ->  an-essay.doc, opens in WordPad (rendered)
 *     01-read-me.txt            ->  read-me.txt  (the `01-` prefix only controls
 *                                   ordering and never appears in the UI or a URL)
 *     projects/                 ->  a folder
 *       screenshot.png          ->  an image file, opens in the picture viewer
 *
 * The extension picks the application, exactly like a real desktop: `.txt` is
 * Notepad, `.md` shows as `.doc` and opens in WordPad. Since the Explorer shows
 * the extension, the UI can never lie about what a double-click will do.
 *
 * Inside a note, reference a sibling image with plain markdown —
 * `![caption](screenshot.png)` — and it resolves against that note's folder.
 * Absolute paths (`/images/foo.png`) and full URLs work too.
 *
 * Dates come from git history via `plugins/note-dates.ts`; see that file for why
 * the cache exists.
 */

import { parseOrderPrefix, relativeSegments as splitRelative, resolveAssetRef } from './assetMap';
import {
  ALL_POSTS_NAME,
  ALL_POSTS_SLUG,
  NoteApp,
  appForFile,
  displayFileName,
  extractDescription,
  extractTitle,
  noteSlug,
  noteUrlPath,
  parseFrontmatter,
} from './noteMeta';
import noteDates from '../generated/noteDates.json';

export type { NoteApp } from './noteMeta';

export type SortColumn = 'name' | 'size' | 'type' | 'updated' | 'created';
export interface SortSpec {
  column: SortColumn;
  dir: 'asc' | 'desc';
}

export interface NoteFile {
  kind: 'file';
  /** Display name, e.g. "an-essay.doc" */
  name: string;
  /** Stable id / full display path, e.g. "notes/projects/an-essay.doc" */
  path: string;
  /** Folder this file lives in, e.g. "notes/projects" */
  dir: string;
  /**
   * Repo-relative source path, e.g. "src/notes/projects/01-an-essay.md".
   * Needed because `path` is lossy (order prefix stripped, extension rewritten)
   * and so cannot be mapped back to a glob key or a dates-cache key.
   */
  srcPath: string;
  /** URL segment, e.g. "an-essay" */
  slug: string;
  /** Canonical permalink, e.g. "/notes/projects/an-essay" */
  urlPath: string;
  /** Drives the icon and the explorer's "Type" column. */
  type: 'text' | 'document' | 'image';
  /** Drives which window opens. Always switch on this, never on `type`. */
  app: NoteApp;
  /** Unix seconds, from git history. */
  created?: number;
  updated?: number;
  /** Title and summary for the window, OG tags and the details pane. */
  title?: string;
  description?: string;
  /** Note body with any frontmatter block removed. */
  content?: string;
  /** Resolved asset URL, for images */
  url?: string;
  /** Approximate size in bytes, shown in the explorer */
  sizeBytes: number;
}

export interface NoteFolder {
  kind: 'folder';
  name: string;
  /** URL segment, e.g. "projects" */
  slug: string;
  path: string;
  urlPath: string;
  dir: string;
  children: NoteNode[];
  /**
   * True for "All Posts", whose children are ALIASES of files that also live in
   * real folders. Every recursive walk over the tree must skip virtual nodes or
   * it will count those files twice.
   */
  virtual?: boolean;
  /** Overrides the curated (order-prefix) ordering for this folder. */
  defaultSort?: SortSpec;
}

export type NoteNode = NoteFile | NoteFolder;

export const NOTES_ROOT = 'notes';
const ROOT_PREFIX = '/src/notes/';
const SRC_PREFIX = 'src/notes';

type RawDates = Record<string, { c: number; u: number }>;
const dates = noteDates as RawDates;

// Two separate globs: merging them into one pattern would lose which extension
// matched, and the extension is what picks the application.
const plainTextFiles = import.meta.glob('/src/notes/**/*.txt', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>;

const markdownFiles = import.meta.glob('/src/notes/**/*.md', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>;

const assetFiles = import.meta.glob('/src/notes/**/*.{png,jpg,jpeg,gif,webp,svg,avif,bmp,PNG,JPG,JPEG,GIF,WEBP,SVG,AVIF,BMP}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const relativeSegments = (globKey: string) => splitRelative(globKey, ROOT_PREFIX);

interface RawEntry {
  /** Path segments relative to src/notes, order prefixes still attached */
  segments: string[];
  srcPath: string;
  type: NoteFile['type'];
  app: NoteApp;
  raw?: string;
  url?: string;
  sizeBytes: number;
}

function buildRawEntries(): RawEntry[] {
  const entries: RawEntry[] = [];

  const addTextual = (files: Record<string, string>) => {
    for (const [key, raw] of Object.entries(files)) {
      const segments = relativeSegments(key);
      const app = appForFile(segments[segments.length - 1]);
      if (!app) continue;
      entries.push({
        segments,
        srcPath: `${SRC_PREFIX}/${segments.join('/')}`,
        type: app === 'wordpad' ? 'document' : 'text',
        app,
        raw,
        sizeBytes: new Blob([raw]).size,
      });
    }
  };

  addTextual(plainTextFiles);
  addTextual(markdownFiles);

  for (const [key, url] of Object.entries(assetFiles)) {
    const segments = relativeSegments(key);
    entries.push({
      segments,
      srcPath: `${SRC_PREFIX}/${segments.join('/')}`,
      type: 'image',
      app: 'imageviewer',
      url,
      // Real byte size isn't available at build time; 0 renders as "—".
      sizeBytes: 0,
    });
  }

  return entries;
}

function curatedSort(nodes: NoteNode[], orderByPath: Map<string, number>): void {
  nodes.sort((a, b) => {
    // Folders always come before files, exactly like Explorer.
    if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
    const orderA = orderByPath.get(a.path) ?? Number.MAX_SAFE_INTEGER;
    const orderB = orderByPath.get(b.path) ?? Number.MAX_SAFE_INTEGER;
    if (orderA !== orderB) return orderA - orderB;
    return a.name.localeCompare(b.name);
  });
  for (const node of nodes) {
    if (node.kind === 'folder' && !node.virtual) curatedSort(node.children, orderByPath);
  }
}

function buildTree(): NoteFolder {
  const root: NoteFolder = {
    kind: 'folder',
    name: NOTES_ROOT,
    slug: '',
    path: NOTES_ROOT,
    urlPath: '/notes',
    dir: '',
    children: [],
  };
  const orderByPath = new Map<string, number>();

  for (const entry of buildRawEntries()) {
    const folderSegments = entry.segments.slice(0, -1);
    const rawFileName = entry.segments[entry.segments.length - 1];

    // Walk/create the folder chain.
    let cursor = root;
    const walked: string[] = [];
    for (const rawFolder of folderSegments) {
      const { order, name } = parseOrderPrefix(rawFolder);
      walked.push(rawFolder);
      const folderPath = `${cursor.path}/${name}`;
      orderByPath.set(folderPath, order);
      let next = cursor.children.find(
        (child): child is NoteFolder => child.kind === 'folder' && child.path === folderPath,
      );
      if (!next) {
        next = {
          kind: 'folder',
          name,
          slug: noteSlug(rawFolder),
          path: folderPath,
          urlPath: noteUrlPath(walked),
          dir: cursor.path,
          children: [],
        };
        cursor.children.push(next);
      }
      cursor = next;
    }

    const { order } = parseOrderPrefix(rawFileName);
    const name = displayFileName(rawFileName);
    const filePath = `${cursor.path}/${name}`;
    orderByPath.set(filePath, order);

    const parsed = entry.raw !== undefined ? parseFrontmatter(entry.raw) : null;
    const stamps = dates[entry.srcPath];
    const override = parsed?.frontmatter;
    const created = override?.date ? toUnix(override.date) ?? stamps?.c : stamps?.c;
    const updated = override?.updated ? toUnix(override.updated) ?? stamps?.u : stamps?.u;

    cursor.children.push({
      kind: 'file',
      name,
      path: filePath,
      dir: cursor.path,
      srcPath: entry.srcPath,
      slug: noteSlug(rawFileName),
      urlPath: noteUrlPath([...folderSegments, rawFileName]),
      type: entry.type,
      app: entry.app,
      created,
      updated,
      title: entry.raw !== undefined ? extractTitle(entry.raw, name) : name,
      description: entry.raw !== undefined ? extractDescription(entry.raw) : undefined,
      content: parsed?.body,
      url: entry.url,
      sizeBytes: entry.sizeBytes,
    });
  }

  curatedSort(root.children, orderByPath);
  addAllPostsFolder(root);
  return root;
}

function toUnix(isoDate: string): number | undefined {
  const parsed = Date.parse(isoDate);
  return Number.isFinite(parsed) ? Math.floor(parsed / 1000) : undefined;
}

/**
 * The actual blog index: every post from every folder, newest first.
 *
 * Children are the SAME OBJECTS as in the real folders, not copies — which is
 * what keeps `file.urlPath` canonical, so a post opened from here still
 * permalinks to /notes/<real-folder>/<slug> rather than /notes/all-posts/<slug>.
 */
function addAllPostsFolder(root: NoteFolder): void {
  const posts: NoteFile[] = [];
  const collect = (folder: NoteFolder) => {
    for (const child of folder.children) {
      if (child.kind === 'folder') {
        if (!child.virtual) collect(child);
      } else if (child.app !== 'imageviewer') {
        posts.push(child);
      }
    }
  };
  collect(root);
  if (posts.length === 0) return;

  root.children.unshift({
    kind: 'folder',
    name: ALL_POSTS_NAME,
    slug: ALL_POSTS_SLUG,
    path: `${NOTES_ROOT}/${ALL_POSTS_NAME}`,
    urlPath: `/notes/${ALL_POSTS_SLUG}`,
    dir: NOTES_ROOT,
    children: posts,
    virtual: true,
    defaultSort: { column: 'created', dir: 'desc' },
  });
}

export const notesTree: NoteFolder = buildTree();

/** Look up a folder by its display path ("notes/projects"). */
export function findFolder(path: string): NoteFolder | null {
  if (path === NOTES_ROOT) return notesTree;
  const segments = path.split('/').slice(1);
  let cursor: NoteFolder = notesTree;
  for (const segment of segments) {
    const next = cursor.children.find(
      (child): child is NoteFolder => child.kind === 'folder' && child.name === segment,
    );
    if (!next) return null;
    cursor = next;
  }
  return cursor;
}

/**
 * Resolve a URL path like "/notes/projects/an-essay" against the tree.
 * Matching is by slug so display names may contain spaces and capitals.
 * Returns `null` for anything unresolvable, so callers can show a
 * "cannot find file" dialog rather than crash.
 */
export function findByUrlPath(urlPath: string): { folder: NoteFolder; file: NoteFile | null } | null {
  const segments = urlPath.replace(/^\/+|\/+$/g, '').split('/');
  if (segments[0] !== 'notes') return null;

  let cursor: NoteFolder = notesTree;
  const rest = segments.slice(1).filter(Boolean);

  for (let i = 0; i < rest.length; i++) {
    const segment = rest[i].toLowerCase();
    const folder = cursor.children.find(
      (child): child is NoteFolder => child.kind === 'folder' && child.slug === segment,
    );
    if (folder) {
      cursor = folder;
      continue;
    }
    // Only the final segment may name a file.
    const file = cursor.children.find(
      (child): child is NoteFile => child.kind === 'file' && child.slug === segment,
    );
    if (file && i === rest.length - 1) return { folder: cursor, file };
    return null;
  }

  return { folder: cursor, file: null };
}

/**
 * Resolve an image reference written inside a markdown note.
 * Relative paths are resolved against the note's own folder.
 */
export function resolveNoteAsset(src: string, noteDir: string): string {
  // noteDir is a display path like "notes/projects" -> we want ["projects"]
  return resolveAssetRef(src, assetFiles, ROOT_PREFIX, noteDir.split('/').slice(1));
}

/** Every image URL under the notes tree — used to warm the cache on open. */
export function allNoteImageUrls(): string[] {
  return Object.values(assetFiles);
}

/** Every post, for the sitemap and prerender cross-checks. */
export function allNotePosts(): NoteFile[] {
  const out: NoteFile[] = [];
  const walk = (folder: NoteFolder) => {
    for (const child of folder.children) {
      if (child.kind === 'folder') {
        if (!child.virtual) walk(child);
      } else if (child.app !== 'imageviewer') {
        out.push(child);
      }
    }
  };
  walk(notesTree);
  return out;
}

export function formatSize(bytes: number): string {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} bytes`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** XP-style short date, e.g. "9/19/2026 3:04 PM". */
export function formatDateTime(unixSeconds?: number): string {
  if (!unixSeconds) return '—';
  const date = new Date(unixSeconds * 1000);
  return `${date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  })} ${date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}

/** Longer form for the document windows, e.g. "19 September 2026". */
export function formatLongDate(unixSeconds?: number): string {
  if (!unixSeconds) return 'unknown';
  return new Date(unixSeconds * 1000).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function describeNodeType(node: NoteNode): string {
  if (node.kind === 'folder') return 'File Folder';
  switch (node.app) {
    case 'notepad': return 'Text Document';
    case 'wordpad': return 'WordPad Document';
    case 'imageviewer': return 'Image File';
  }
}
