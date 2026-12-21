/**
 * Visitor counting, with no dependency on a particular runtime.
 *
 * Everything here takes its configuration as an argument and touches no global
 * except `fetch` and `crypto`, so the same code backs both the deployed Vercel
 * function (`api/visitors.ts`) and the dev-server middleware
 * (`plugins/api-dev.ts`). Without that split the dev path would be a second
 * implementation of the counter, free to drift from the one that ships.
 *
 * Storage is Upstash Redis over its REST API, called with plain `fetch`. The
 * protocol is one JSON array per command, so a client library would be a layer
 * of indirection over four lines for no gain — and the REST transport works on
 * any runtime, unlike the TCP `REDIS_URL`.
 *
 * Files under `api/` whose name starts with `_` are not routed by Vercel, so
 * this is a shared module and not an endpoint.
 */

export interface KvConfig {
  url: string;
  token: string;
  /** Salt for the per-day visitor hash. Server-side only, never returned. */
  salt: string;
}

/**
 * The exact payload `src/data/visitors.ts` validates. Note there is no
 * `isSample` field: the client sets that itself, and would overwrite ours.
 */
export interface VisitorPayload {
  total: number;
  today: number;
  series: { date: string; count: number }[];
}

export interface VisitorIdentity {
  ip: string;
  userAgent: string;
  doNotTrack: boolean;
}

/**
 * Days are bucketed in one fixed zone rather than UTC so that "today" rolls
 * over at local midnight. Under UTC it would reset at 8pm local and the today
 * counter would drop to zero while the evening was still going.
 */
export const SITE_TIMEZONE = 'America/Toronto';

/** The chart's widest range is 30 days, so that is how much history it gets. */
export const SERIES_DAYS = 30;

const TOTAL_KEY = 'v:total';
const dayCountKey = (day: string) => `v:d:${day}`;
const dedupeKey = (day: string) => `v:u:${day}`;

/** Long enough to keep a year of chart history, short enough to self-clean. */
const DAY_TTL_SECONDS = 400 * 24 * 60 * 60;
/** Only needs to outlive the day it dedupes, with room for clock skew. */
const DEDUPE_TTL_SECONDS = 48 * 60 * 60;

const MS_PER_DAY = 86_400_000;

/**
 * Agents that are not people. The client beacon already filters anything that
 * does not run JavaScript, which is most crawlers; this catches the headless
 * browsers, preview unfurlers and uptime checkers that do.
 */
const BOT_PATTERN = new RegExp(
  [
    'bot',
    'crawl',
    'spider',
    'slurp',
    'headless',
    'lighthouse',
    'pagespeed',
    'preview',
    'curl',
    'wget',
    'python-requests',
    'axios',
    'go-http-client',
    'node-fetch',
    'okhttp',
    'java/',
    'monitor',
    'pingdom',
    'uptime',
    'facebookexternalhit',
    'embedly',
    'whatsapp',
    'telegram',
    'discord',
    'slack',
    'twitter',
    'linkedin',
    'applebot',
    'semrush',
    'ahrefs',
    'bytespider',
    'ia_archiver',
  ].join('|'),
  'i',
);

export function isBot(userAgent: string): boolean {
  // An empty UA is a script often enough, and a real browser always sends one.
  if (userAgent.trim() === '') return true;
  return BOT_PATTERN.test(userAgent);
}

const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: SITE_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * `YYYY-MM-DD` for the given instant in SITE_TIMEZONE. Assembled from parts
 * rather than trusting `format()` to emit ISO order, which varies by ICU build.
 */
export function dayKey(at: Date = new Date()): string {
  const parts = dayFormatter.formatToParts(at);
  const part = (type: string) => parts.find(candidate => candidate.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/**
 * The last `days` day keys, oldest first — the order the chart expects, since
 * it takes the tail of the array as the most recent days.
 */
export function recentDayKeys(days = SERIES_DAYS, at: Date = new Date()): string[] {
  const [year, month, day] = dayKey(at).split('-').map(Number);
  // Already anchored to the local calendar day, so stepping back in UTC from
  // here cannot double-count or skip a day across a DST boundary.
  const anchor = Date.UTC(year, month - 1, day);
  const keys: string[] = [];
  for (let back = days - 1; back >= 0; back -= 1) {
    keys.push(new Date(anchor - back * MS_PER_DAY).toISOString().slice(0, 10));
  }
  return keys;
}

interface PipelineReply {
  result?: unknown;
  error?: string;
}

async function pipeline(
  config: KvConfig,
  commands: (string | number)[][],
): Promise<unknown[]> {
  const response = await fetch(`${config.url.replace(/\/+$/, '')}/pipeline`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${config.token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(commands),
  });

  if (!response.ok) {
    throw new Error(`upstash responded ${response.status}: ${await response.text()}`);
  }

  const replies = (await response.json()) as PipelineReply[];
  return replies.map(reply => {
    if (reply.error) throw new Error(`upstash command failed: ${reply.error}`);
    return reply.result ?? null;
  });
}

/**
 * Redis replies are strings over REST, but the client's payload validator
 * requires JSON numbers and silently falls back to sample data on a string —
 * so every count goes through here.
 */
function toCount(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
}

/**
 * A visitor is identified only for long enough not to be counted twice in one
 * day. The day is part of the hash input, so the same person hashes to an
 * unrelated value tomorrow: there is no identifier that survives a day even in
 * principle. The hashes themselves expire after 48h, and the raw IP is never
 * written anywhere.
 */
async function visitorHash(
  salt: string,
  day: string,
  visitor: VisitorIdentity,
): Promise<string> {
  const input = `${salt}|${day}|${visitor.ip}|${visitor.userAgent}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  // 128 bits is far past collision concerns for one day of a personal site.
  return Array.from(new Uint8Array(digest).slice(0, 16))
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('');
}

export type RecordOutcome = 'counted' | 'duplicate' | 'ignored';

export async function recordVisit(
  config: KvConfig,
  visitor: VisitorIdentity,
): Promise<RecordOutcome> {
  if (visitor.doNotTrack || isBot(visitor.userAgent)) return 'ignored';

  const day = dayKey();
  const token = await visitorHash(config.salt, day, visitor);

  // SADD returning 0 means this visitor is already counted today. That makes
  // the dedupe double as the rate limit: hammering the endpoint cannot inflate
  // the counter past one per visitor per day.
  const [added] = await pipeline(config, [
    ['SADD', dedupeKey(day), token],
    ['EXPIRE', dedupeKey(day), DEDUPE_TTL_SECONDS],
  ]);
  if (toCount(added) === 0) return 'duplicate';

  await pipeline(config, [
    ['INCR', TOTAL_KEY],
    ['INCR', dayCountKey(day)],
    ['EXPIRE', dayCountKey(day), DAY_TTL_SECONDS],
  ]);
  return 'counted';
}

export async function readStats(
  config: KvConfig,
  days = SERIES_DAYS,
): Promise<VisitorPayload> {
  const dates = recentDayKeys(days);
  const [total, counts] = await pipeline(config, [
    ['GET', TOTAL_KEY],
    ['MGET', ...dates.map(dayCountKey)],
  ]);

  const values = Array.isArray(counts) ? counts : [];
  // Every day in the range gets an entry, including zeroes: the chart drops
  // missing days rather than drawing a gap, which would silently compress the
  // x-axis and misreport quiet periods.
  const series = dates.map((date, index) => ({ date, count: toCount(values[index]) }));

  return {
    total: toCount(total),
    today: series[series.length - 1]?.count ?? 0,
    series,
  };
}

export function kvConfigFromEnv(env: Record<string, string | undefined>): KvConfig | null {
  // Vercel's Upstash integration has injected both naming schemes depending on
  // when and how the store was connected; accept either so the counter does
  // not silently fall back to sample data over a variable name.
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  // VISITOR_SALT is optional. The REST token is already a server-only secret,
  // so hashing against it gives the same unlinkability with no extra setup —
  // but set VISITOR_SALT if you ever want to rotate one without the other.
  return { url, token, salt: env.VISITOR_SALT || token };
}

export function identityFromHeaders(
  header: (name: string) => string | undefined,
): VisitorIdentity {
  const forwarded = header('x-forwarded-for') ?? '';
  return {
    // x-forwarded-for is a chain; the client is the first entry.
    ip: forwarded.split(',')[0].trim() || header('x-real-ip') || 'unknown',
    userAgent: header('user-agent') ?? '',
    doNotTrack: header('dnt') === '1' || header('sec-gpc') === '1',
  };
}

export interface ApiResult {
  status: number;
  headers: Record<string, string>;
  body?: unknown;
}

/**
 * The whole endpoint, as a pure-ish function of method and headers. Both
 * adapters do nothing but translate their runtime's request into these two
 * arguments and write the result back out.
 */
export async function handleVisitors(
  method: string,
  header: (name: string) => string | undefined,
  env: Record<string, string | undefined>,
): Promise<ApiResult> {
  const config = kvConfigFromEnv(env);

  if (method === 'GET' || method === 'HEAD') {
    if (!config) {
      // 503 rather than a zeroed payload: the client treats any non-OK as
      // "not wired up" and shows its sample series with a note saying so,
      // which is honest. A zeroed payload would read as "nobody visits".
      return {
        status: 503,
        headers: { 'cache-control': 'no-store' },
        body: { error: 'visitor store is not configured' },
      };
    }
    try {
      return {
        status: 200,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          // Served from the CDN briefly. Long enough that traffic does not
          // translate into Upstash commands one-for-one, short enough that
          // your own visit shows up in the counter while you are still looking
          // at it.
          'cache-control': 'public, max-age=0, s-maxage=10, stale-while-revalidate=30',
        },
        body: await readStats(config),
      };
    } catch (error) {
      return {
        status: 502,
        headers: { 'cache-control': 'no-store' },
        body: { error: error instanceof Error ? error.message : 'read failed' },
      };
    }
  }

  if (method === 'POST') {
    // Always 204, even on failure. This is a beacon: the visitor gets nothing
    // from the response, and a broken counter must not become a console error
    // on an otherwise fine page.
    if (config) {
      try {
        await recordVisit(config, identityFromHeaders(header));
      } catch {
        // Swallowed deliberately — see above.
      }
    }
    return { status: 204, headers: { 'cache-control': 'no-store' } };
  }

  return {
    status: 405,
    headers: { allow: 'GET, HEAD, POST', 'cache-control': 'no-store' },
    body: { error: `${method} not allowed` },
  };
}
