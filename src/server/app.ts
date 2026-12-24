import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { requireToken } from './access.ts';

export function createApp({ token, port, webDir }: { token: string; port: number; webDir: string }) {
  const app = new Hono();
  app.use(
    secureHeaders({
      contentSecurityPolicy: { defaultSrc: ["'self'"], frameAncestors: ["'none'"] },
    }),
  );
  app.use(requireToken({ token, port }));
  app.use(serveStatic({ root: webDir }));
  return app;
}
