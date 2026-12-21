/**
 * Serves `/api/visitors` from the Vite dev server.
 *
 * `vite dev` knows nothing about Vercel's `api/` directory, so without this the
 * endpoint only exists in production — the one place it is hardest to debug.
 * The alternative is `vercel dev`, which means a CLI install and a second dev
 * command; this keeps `npm run dev` as the only thing to run.
 *
 * It shares `api/_core.ts` with the deployed function, so the only untested
 * difference between dev and production is the ~20 lines of adapter in each.
 *
 * Credentials come from `.env.local` via Vite's own `loadEnv` with an empty
 * prefix — Vite normally exposes only `VITE_`-prefixed vars, and deliberately
 * never puts the rest on `process.env`. Nothing here reaches the client bundle:
 * this code runs in the dev server process only.
 */

import { loadEnv, type Plugin } from 'vite';
import { handleVisitors } from '../api/_core';

export function apiDevPlugin(): Plugin {
  return {
    name: 'api-dev',
    apply: 'serve',

    configureServer(server) {
      const env = loadEnv(server.config.mode, server.config.root, '');

      server.middlewares.use('/api/visitors', (request, response) => {
        void handleVisitors(
          (request.method ?? 'GET').toUpperCase(),
          name => {
            const value = request.headers[name];
            return Array.isArray(value) ? value[0] : value;
          },
          env,
        )
          .then(result => {
            response.statusCode = result.status;
            for (const [name, value] of Object.entries(result.headers)) {
              response.setHeader(name, value);
            }
            if (result.body === undefined) {
              response.end();
              return;
            }
            if (!result.headers['content-type']) {
              response.setHeader('content-type', 'application/json; charset=utf-8');
            }
            response.end(JSON.stringify(result.body));
          })
          .catch((error: unknown) => {
            server.config.logger.error(
              `[api-dev] /api/visitors failed: ${error instanceof Error ? error.message : String(error)}`,
            );
            response.statusCode = 500;
            response.end();
          });
      });
    },
  };
}
