import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { type At, STARTS_HEADER } from '../address.ts';
import { PORT } from '../config.ts';
import { listenerOn } from '../host/processes.ts';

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

/** Why lgtm can't have the port. It ends nothing by itself, because that can be a program of yours. */
export async function portTrouble(at: At, port = PORT): Promise<string> {
  const pid = await listenerOn(port);
  return `Port ${port} is used by another program${at === 'other' ? '' : ', or by an lgtm that hangs'}${pid ? ` (process ${pid})` : ''}. End that program first.`;
}
