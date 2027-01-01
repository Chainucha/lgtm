import { once } from 'node:events';
import { join } from 'node:path';

// What `lgtm restart` and the sign-in start. Each argument is a variable such as LGTM_PORT=4600, because a program that Windows starts gets none of the terminal.
for (const one of process.argv.slice(2)) process.env[one.slice(0, one.indexOf('='))] = one.slice(one.indexOf('=') + 1);

const { becomes, lgtmHasPort } = await import('../address.ts');
const { HOME } = await import('../config.ts');
const { startServer } = await import('../start-server.ts');

if (!(await lgtmHasPort())) {
  const server = startServer(HOME, [process.execPath, join(import.meta.dirname, 'main.ts'), 'serve']);
  // As long as this runs, the start can still succeed.
  await Promise.race([once(server, 'exit'), becomes(['live'])]);
}
process.exit();
