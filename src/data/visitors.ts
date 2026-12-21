/**
 * Visitor stats.
 *
 * Two halves of one endpoint, implemented in `api/visitors.ts`:
 *
 *   GET  /api/visitors  ->  { total, today, series: [{ date: "2026-09-19", count: 42 }, ...] }
 *   POST /api/visitors  ->  204, records this visit
 *
 * `series` is one entry per day, oldest first, including days with zero visits.
 * If the endpoint is missing or erroring, the chart falls back to a sample
 * series and says so rather than showing a misleading zero.
 *
 * The read and the write are deliberately separate calls: the chart only
 * mounts when someone opens the stats window, so counting there would count
 * only the visitors curious about the counter.
 */

export interface VisitorPoint {
  /** ISO date, YYYY-MM-DD */
  date: string;
  count: number;
}

export interface VisitorStats {
  total: number;
  today: number;
  series: VisitorPoint[];
  /** True when the numbers are placeholder data rather than real traffic. */
  isSample: boolean;
}

export const VISITOR_ENDPOINT = '/api/visitors';

const VISIT_FLAG = 'portfolio:visit-counted';

const SAMPLE_DAYS = 30;

function isoDate(daysAgo: number): string {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - daysAgo);
  return date.toISOString().slice(0, 10);
}

/** Deterministic pseudo-random so the sample chart doesn't reshuffle on re-render. */
function seededCount(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) % 100000;
  const weekday = new Date(seed).getUTCDay();
  const weekendDip = weekday === 0 || weekday === 6 ? 0.6 : 1;
  return Math.round((18 + (hash % 47)) * weekendDip);
}

export function sampleVisitorStats(): VisitorStats {
  const series: VisitorPoint[] = [];
  for (let i = SAMPLE_DAYS - 1; i >= 0; i--) {
    const date = isoDate(i);
    series.push({ date, count: seededCount(date) });
  }
  return {
    series,
    today: series[series.length - 1].count,
    total: series.reduce((sum, point) => sum + point.count, 0) + 1284,
    isSample: true,
  };
}

function isValid(payload: unknown): payload is Omit<VisitorStats, 'isSample'> {
  if (!payload || typeof payload !== 'object') return false;
  const value = payload as Record<string, unknown>;
  return (
    typeof value.total === 'number' &&
    typeof value.today === 'number' &&
    Array.isArray(value.series) &&
    value.series.every(
      point =>
        !!point &&
        typeof (point as VisitorPoint).date === 'string' &&
        typeof (point as VisitorPoint).count === 'number',
    )
  );
}

export async function fetchVisitorStats(): Promise<VisitorStats> {
  try {
    const response = await fetch(VISITOR_ENDPOINT, { headers: { accept: 'application/json' } });
    if (!response.ok) return sampleVisitorStats();
    const payload: unknown = await response.json();
    if (!isValid(payload)) return sampleVisitorStats();
    return { ...payload, isSample: false };
  } catch {
    // No backend wired up yet — fall back to the sample series.
    return sampleVisitorStats();
  }
}

/**
 * Records this visit, at most once per browser session.
 *
 * Fire-and-forget: the response carries nothing the page needs, and a counter
 * that is down should be invisible to the visitor. `keepalive` lets it survive
 * a navigation that happens immediately after load.
 *
 * The session guard is a courtesy that saves a request on reload — the server
 * dedupes per visitor per day regardless, so correctness does not depend on it
 * (which matters, because sessionStorage throws in some privacy modes).
 */
export function recordVisit(): void {
  try {
    if (sessionStorage.getItem(VISIT_FLAG) !== null) return;
    sessionStorage.setItem(VISIT_FLAG, '1');
  } catch {
    // Storage blocked. Fall through and let the server dedupe instead.
  }

  void fetch(VISITOR_ENDPOINT, { method: 'POST', keepalive: true }).catch(() => {
    // Nothing to do or show — see above.
  });
}
