/**
 * GET  /api/visitors  -> { total, today, series: [{ date, count }, ...] }
 * POST /api/visitors  -> 204, records one visit
 *
 * All the logic lives in `./_core`; this file only translates Vercel's request
 * and response objects into and out of it.
 *
 * Routing note: `vercel.json` rewrites `/(.*)` to `/index.html`, but Vercel
 * checks functions and static output *before* applying rewrites, so this wins
 * at `/api/visitors`. That ordering is the same reason the prerendered note
 * pages work, and it is why the rewrite must stay a `rewrites` entry rather
 * than a legacy `routes` array.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
// The `.js` is required: package.json sets "type": "module", so Vercel runs
// this as native ESM, and Node's ESM loader does not guess extensions. Without
// it the function builds fine and then fails at runtime with
// ERR_MODULE_NOT_FOUND. TypeScript maps `./_core.js` back to `_core.ts`.
import { handleVisitors } from './_core.js';

export default async function handler(
  request: VercelRequest,
  response: VercelResponse,
): Promise<void> {
  const result = await handleVisitors(
    (request.method ?? 'GET').toUpperCase(),
    name => {
      const value = request.headers[name];
      return Array.isArray(value) ? value[0] : value;
    },
    process.env,
  );

  for (const [name, value] of Object.entries(result.headers)) {
    response.setHeader(name, value);
  }

  if (result.body === undefined) {
    response.status(result.status).end();
    return;
  }
  response.status(result.status).json(result.body);
}
