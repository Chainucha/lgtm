import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { STARTS_HEADER } from '../address.ts';
import { PORT } from '../config.ts';

let held: Server | undefined;

/** Takes the port while lgtm gets ready, and answers there that it starts. Says whether it could, because something can have it already. */
export async function holdPort(): Promise<boolean> {
  const server = createServer((_, res) => res.writeHead(503, { [STARTS_HEADER]: '1' }).end('lgtm starts now. Try again in a moment.'));
  try {
    await once(server.listen(PORT, '127.0.0.1'), 'listening');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EADDRINUSE') return false;
    throw error;
  }
  held = server;
  return true;
}

/** For the moment right before the server takes the port itself. Between the two it looks as if lgtm is off. */
export async function freePort(): Promise<void> {
  const server = held;
  held = undefined;
  if (!server) return;
  server.closeAllConnections();
  await new Promise((closed) => server.close(closed));
}
