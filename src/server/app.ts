import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { z } from 'zod';
import { NotAllowed } from '../core/task.ts';
import { FileMistake } from '../store/files.ts';
import { requireToken } from './access.ts';
import type { Call } from './commands.ts';

const callBody = z.object({ args: z.array(z.string()), cwd: z.string(), terminal: z.string().nullable() });

type Options = { token: string; port: number; webDir: string; command: (call: Call) => Promise<string> };

export function createApp({ token, port, webDir, command }: Options) {
  const app = new Hono();
  app.use(
    secureHeaders({
      contentSecurityPolicy: { defaultSrc: ["'self'"], frameAncestors: ["'none'"] },
    }),
  );
  app.use(requireToken({ token, port }));
  app.post('/api/command', async (c) => {
    const body = callBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.text('This lgtm command does not fit the running server. Restart lgtm.', 400);
    try {
      return c.text(await command(body.data));
    } catch (error) {
      const expected = error instanceof NotAllowed || error instanceof FileMistake;
      if (!expected) console.error(error);
      return c.text(expected ? error.message : `lgtm has a bug: ${error instanceof Error ? error.message : error}`, expected ? 400 : 500);
    }
  });
  app.use(serveStatic({ root: webDir }));
  return app;
}
