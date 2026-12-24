import { homedir } from 'node:os';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { orcaHost } from '../host/orca.ts';
import { APP_HEADER, cliHost, pageHost } from './access.ts';
import { createApp } from './app.ts';
import { loadToken } from './token.ts';

const PORT = 4517;
const token = loadToken(join(homedir(), '.lgtm'));
const webDir = join(import.meta.dirname, '../../dist/web');

const server = serve(
  { fetch: createApp({ token, port: PORT, webDir }).fetch, hostname: '127.0.0.1', port: PORT },
  async () => {
    console.log(`lgtm is running on http://${pageHost(PORT)}. Press Ctrl+C to stop it.`);
    await showPage();
  },
);

server.on('error', async (error: NodeJS.ErrnoException) => {
  if (error.code !== 'EADDRINUSE') throw error;
  if (await lgtmIsRunning()) {
    console.log('lgtm is already running.');
    await showPage();
  } else {
    console.error(`Port ${PORT} is used by another program. Close it and start lgtm again.`);
    process.exitCode = 1;
  }
});

async function lgtmIsRunning(): Promise<boolean> {
  try {
    const res = await fetch(`http://${cliHost(PORT)}/`, { signal: AbortSignal.timeout(2_000) });
    return res.headers.has(APP_HEADER);
  } catch {
    return false;
  }
}

async function showPage(): Promise<void> {
  try {
    await orcaHost().openTab(`http://${pageHost(PORT)}/?token=${token}`);
  } catch (error) {
    console.error(`The page did not open in Orca. ${(error as Error).message.replaceAll(token, '[token]')}`);
    console.error('Run npm start again to retry.');
  }
}
