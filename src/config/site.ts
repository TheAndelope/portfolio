/**
 * Single source of truth for absolute URLs.
 *
 * Imported by both the browser bundle and the build plugins, so keep it free of
 * browser and Vite APIs (see the warning in `src/utils/noteMeta.ts`).
 */

export const SITE_ORIGIN = 'https://andyduong.dev';
export const SITE_NAME = 'andy duong';
export const SITE_DESCRIPTION =
  'andy duong — machine learning and systems developer. projects, notes and misc writing.';

/** Must live in /public and be referenced absolutely; crawlers do not resolve relative paths. */
export const DEFAULT_OG_IMAGE = '/images/person.png';
