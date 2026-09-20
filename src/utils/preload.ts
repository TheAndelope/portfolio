/**
 * Replaces the old in-window loading spinner: instead of opening a window that
 * shows a loading overlay, the caller waits here while the OS-style "busy"
 * cursor is shown, then opens an already-warm window.
 */

/** How long we're willing to keep the wait cursor up before giving up. */
const PRELOAD_TIMEOUT_MS = 4000;

let busyCount = 0;

/** Turn the whole page's cursor into the XP hourglass / spinny wheel. */
export function setBusyCursor(busy: boolean): void {
  busyCount = Math.max(0, busyCount + (busy ? 1 : -1));
  document.documentElement.classList.toggle('app-busy', busyCount > 0);
}

function preloadImage(src: string): Promise<void> {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => resolve();
    img.onerror = () => resolve();
    img.src = src;
  });
}

function preloadVideo(src: string): Promise<void> {
  return new Promise(resolve => {
    const video = document.createElement('video');
    video.preload = 'auto';
    video.muted = true;
    // playsInline keeps iOS from trying to take over the screen while warming up
    video.playsInline = true;
    const done = () => {
      video.removeEventListener('canplaythrough', done);
      video.removeEventListener('error', done);
      resolve();
    };
    video.addEventListener('canplaythrough', done);
    video.addEventListener('error', done);
    video.src = src;
    video.load();
  });
}

/**
 * Warms the browser cache for a set of media URLs. Resolves when everything is
 * ready or when PRELOAD_TIMEOUT_MS elapses, whichever comes first — a slow
 * asset should never leave the user staring at a wait cursor.
 */
export function preloadMedia(urls: { videos?: string[]; images?: string[] }): Promise<void> {
  const jobs: Promise<void>[] = [
    ...(urls.videos ?? []).map(preloadVideo),
    ...(urls.images ?? []).map(preloadImage),
  ];
  if (jobs.length === 0) return Promise.resolve();

  return Promise.race([
    Promise.all(jobs).then(() => undefined),
    new Promise<void>(resolve => setTimeout(resolve, PRELOAD_TIMEOUT_MS)),
  ]);
}

/**
 * Runs `task` with the busy cursor up, then restores the normal cursor —
 * even if the task throws.
 */
export async function withBusyCursor<T>(task: () => Promise<T>): Promise<T> {
  setBusyCursor(true);
  try {
    return await task();
  } finally {
    setBusyCursor(false);
  }
}
