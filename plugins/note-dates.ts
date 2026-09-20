/**
 * Derives created/updated timestamps for every note and project write-up from
 * git history, and keeps them in a committed cache file that the client imports
 * directly (`src/generated/noteDates.json`).
 *
 * ── Why a cache at all ───────────────────────────────────────────────────────
 * Vercel shallow-clones the repo. It does NOT omit git, it truncates it — so
 * `git log` in production returns a *plausible but wrong* history in which a
 * post written months ago looks like it was created today. A naive "use git,
 * fall back to the cache if git is empty" never fires, and wrong dates ship
 * silently.
 *
 * ── Why min/max instead of picking a source ──────────────────────────────────
 *     created = min(cache, git, mtime)
 *     updated = max(cache, git)
 * The sources cover each other's exact weakness. The cache is authoritative for
 * old posts (a shallow clone can't see them); the shallow clone is
 * authoritative for new posts (their commits are inside the depth window). A
 * truncated `created` is always LATER than the truth, so `min` discards it; a
 * stale cached `updated` is always EARLIER than the truth, so `max` discards it.
 *
 * Both operators are monotone — the merge is never worse than any single input
 * — so it is always safe to write the result back, in any environment. That is
 * why there is no "is this a shallow clone?" guard around the write.
 *
 * ── The one case min/max cannot fix on its own ───────────────────────────────
 * A shallow clone's oldest visible commit is a graft that reports EVERY file as
 * added at the boundary date. That makes `updated` spuriously LATE, not early,
 * so `max` would keep it and every old post would claim it was modified on the
 * boundary date. Graft-derived timestamps are therefore discarded outright in
 * `collectFromGit` before the merge ever sees them.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { parseOrderPrefix } from '../src/utils/assetMap';
import { NOTE_SOURCE_EXTENSIONS } from '../src/utils/noteMeta';

export interface DateEntry {
  /** created, unix seconds */
  c: number;
  /** updated, unix seconds */
  u: number;
}

export type DateMap = Record<string, DateEntry>;

/** Git may only be able to supply one half of a pair — see the shallow note below. */
type PartialDateMap = Record<string, { c?: number; u?: number }>;

const CONTENT_DIRS = ['src/notes', 'src/projects'];
const CACHE_FILE = 'src/generated/noteDates.json';

function git(root: string, args: string[]): string | null {
  try {
    return execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    // No git, not a repo, or git failed — every caller treats this as "no data".
    return null;
  }
}

/** Repo-relative posix paths of every note/project source file that exists today. */
function listContentFiles(root: string): string[] {
  const found: string[] = [];

  const walk = (relDir: string) => {
    const abs = path.join(root, relDir);
    if (!fs.existsSync(abs)) return;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      // A leading underscore marks a file as scaffolding, not content.
      if (entry.name.startsWith('_')) continue;
      const rel = `${relDir}/${entry.name}`;
      if (entry.isDirectory()) walk(rel);
      else if (NOTE_SOURCE_EXTENSIONS.some(ext => entry.name.toLowerCase().endsWith(ext))) {
        found.push(rel);
      }
    }
  };

  for (const dir of CONTENT_DIRS) walk(dir);
  return found;
}

/** Ignore order prefixes when matching, so `01-x.md` and `03-x.md` are the same post. */
function normalizeKey(repoPath: string): string {
  const slash = repoPath.lastIndexOf('/');
  const dir = slash === -1 ? '' : repoPath.slice(0, slash);
  const base = slash === -1 ? repoPath : repoPath.slice(slash + 1);
  return `${dir}/${parseOrderPrefix(base).name}`;
}

/**
 * Walk the whole history newest-first, following renames.
 *
 * Deliberate flag choices:
 *  - `core.quotePath=false`  git otherwise C-quotes non-ASCII paths and we'd drop them
 *  - `--no-merges`           merge commits emit no --name-status records anyway
 *  - `%ct` not `%at`         commit date is monotone with traversal order; author
 *                            date is scrambled by rebases and can invert created/updated
 *  - no pathspec             whole-repo history is tiny here, and a pathspec makes
 *                            rename detection unreliable under history simplification
 */
function collectFromGit(root: string): PartialDateMap {
  const out = git(root, [
    '-c', 'core.quotePath=false',
    'log', '--no-merges', '-M', '--name-status', '--format=%x00%ct',
  ]);
  if (!out) return {};

  const isShallow = (git(root, ['rev-parse', '--is-shallow-repository']) ?? '').trim() === 'true';
  let oldestVisible = Number.POSITIVE_INFINITY;

  const created: Record<string, number> = {};
  const updated: Record<string, number> = {};
  /** historical path -> the path that file has today */
  const alias = new Map<string, string>();

  const touch = (p: string, ts: number) => {
    // Newest-first traversal: `created` is overwritten every time, so the final
    // value is the oldest commit. `updated` is first-write-wins, so it keeps the
    // newest commit.
    created[p] = ts;
    if (updated[p] === undefined) updated[p] = ts;
  };

  for (const chunk of out.split('\0')) {
    if (!chunk.trim()) continue;
    const newline = chunk.indexOf('\n');
    const timestamp = Number(newline === -1 ? chunk : chunk.slice(0, newline));
    if (!Number.isFinite(timestamp)) continue;
    if (newline === -1) continue;
    oldestVisible = Math.min(oldestVisible, timestamp);

    for (const line of chunk.slice(newline + 1).split('\n')) {
      if (!line.trim()) continue;
      const parts = line.split('\t');
      const status = parts[0];

      if (status.startsWith('R') && parts.length >= 3) {
        const [, from, to] = parts;
        const canonical = alias.get(to) ?? to;
        alias.set(from, canonical);
        touch(canonical, timestamp);
      } else if (status.startsWith('C') && parts.length >= 3) {
        // A copy creates a genuinely new file; don't inherit the source's history.
        const to = parts[2];
        touch(alias.get(to) ?? to, timestamp);
      } else if (parts.length >= 2) {
        const filePath = parts[1];
        touch(alias.get(filePath) ?? filePath, timestamp);
      }
    }
  }

  const result: PartialDateMap = {};
  for (const filePath of Object.keys(created)) {
    // In a shallow clone the oldest visible commit is a graft: it reports EVERY
    // file as added, at the boundary date. So a timestamp equal to the boundary
    // carries no information — the file was merely present, not touched.
    //
    // This matters for `updated` in particular. A truncated `created` is always
    // later than the truth and `min` discards it, but a graft-derived `updated`
    // is later than the truth too, which `max` would happily keep — reporting a
    // post as modified on the day of the boundary commit. Drop both here and
    // let the committed cache supply the real values.
    const graft = isShallow && Number.isFinite(oldestVisible);
    const c = graft && created[filePath] === oldestVisible ? undefined : created[filePath];
    const u = graft && (updated[filePath] ?? created[filePath]) === oldestVisible
      ? undefined
      : updated[filePath] ?? created[filePath];
    if (c === undefined && u === undefined) continue;
    result[filePath] = { c, u };
  }
  return result;
}

function readCache(root: string): DateMap {
  try {
    const raw = fs.readFileSync(path.join(root, CACHE_FILE), 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as DateMap;
  } catch {
    return {};
  }
}

function mtimeSeconds(root: string, relPath: string): number | undefined {
  try {
    return Math.floor(fs.statSync(path.join(root, relPath)).mtimeMs / 1000);
  } catch {
    return undefined;
  }
}

/** Stable key order so the committed file produces minimal diffs. */
function serialize(map: DateMap): string {
  const sorted: DateMap = {};
  for (const key of Object.keys(map).sort()) sorted[key] = map[key];
  return `${JSON.stringify(sorted, null, 2)}\n`;
}

export function buildDateMap(root: string): DateMap {
  const cache = readCache(root);
  const fromGit = collectFromGit(root);
  const files = listContentFiles(root);

  // Fallback index for renames git scored below its similarity threshold
  // (e.g. retitled and reordered in the same commit).
  const byNormalized = new Map<string, { c?: number; u?: number }>();
  for (const [filePath, entry] of Object.entries(fromGit)) {
    if (!CONTENT_DIRS.some(dir => filePath.startsWith(`${dir}/`))) continue;
    byNormalized.set(normalizeKey(filePath), entry);
  }

  const merged: DateMap = {};
  for (const file of files) {
    const gitEntry = fromGit[file] ?? byNormalized.get(normalizeKey(file));
    const cached = cache[file];
    const mtime = mtimeSeconds(root, file);

    const createdCandidates = [cached?.c, gitEntry?.c, mtime].filter(
      (value): value is number => typeof value === 'number' && Number.isFinite(value),
    );
    const updatedCandidates = [cached?.u, gitEntry?.u].filter(
      (value): value is number => typeof value === 'number' && Number.isFinite(value),
    );
    if (createdCandidates.length === 0) continue;

    const c = Math.min(...createdCandidates);
    const u = updatedCandidates.length > 0 ? Math.max(...updatedCandidates) : (mtime ?? c);
    merged[file] = { c, u: Math.max(u, c) };
  }

  return merged;
}

export function noteDatesPlugin(): Plugin {
  let root = process.cwd();

  const regenerate = () => {
    const merged = serialize(buildDateMap(root));
    const target = path.join(root, CACHE_FILE);

    let existing: string | null = null;
    try {
      existing = fs.readFileSync(target, 'utf8');
    } catch {
      existing = null;
    }
    // Only write on a real change, or the dev server hot-reloads on every start.
    if (existing === merged) return;

    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, merged, 'utf8');
  };

  return {
    name: 'note-dates',
    configResolved(config) {
      root = config.root;
    },
    // buildStart runs before Rollup resolves the module graph, so the client's
    // import of the cache file always sees the fresh data.
    buildStart() {
      regenerate();
    },
  };
}
