import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { HOME, PORT } from '../config.ts';
import { makeCopy } from '../folders/copy.ts';
import { choosePlace } from '../folders/place.ts';
import { orcaHost } from '../host/orca.ts';
import { addReadyMadeTeams, readSettings } from '../store/files.ts';
import { openStore } from '../store/store.ts';
import { APP_HEADER, cliHost, pageHost } from './access.ts';
import { createApp } from './app.ts';
import { createCommands } from './commands.ts';
import { createDriver } from './driver.ts';
import { createProjects } from './projects.ts';
import { loadToken } from './token.ts';

const ROUND_MS = 3_000;

const token = loadToken(HOME);
const host = orcaHost();

function start() {
  addReadyMadeTeams(HOME);
  const settings = readSettings(HOME);
  const limits = { agentsAtOnce: settings.agents_at_once, openTasksPerProject: settings.open_tasks_per_project };
  const projects = createProjects(HOME, () => store.openTasks());
  const store = openStore(join(HOME, 'lgtm.db'), { limits, secretsOf: projects.secretsOf });
  const driver = createDriver({
    store,
    host,
    limits,
    makePlace: async (task) => {
      if (task.place.kind === 'copy') await makeCopy(projects.folderOf(task.project), task.place);
    },
    ...(process.env.LGTM_MODEL && { model: process.env.LGTM_MODEL }),
  });
  const command = createCommands({
    home: HOME,
    store,
    limits,
    stopAgent: host.stopAgent,
    findProject: projects.find,
    choosePlace: (task) => choosePlace(task, store.openTasks()),
  });
  setInterval(driver.round, ROUND_MS);

  // One at a time, so two tasks started together can't choose the same folder or ports.
  let last: Promise<unknown> = Promise.resolve();
  return (call: Parameters<typeof command>[0]) => {
    const answer = last.then(() => command(call));
    last = answer.catch(() => {});
    return answer;
  };
}

// The store opens only after the port is ours, so two servers never move the same tasks.
let command: ReturnType<typeof start> | undefined;
const app = createApp({
  token,
  port: PORT,
  webDir: join(import.meta.dirname, '../../dist/web'),
  command: (call) => (command ??= start())(call),
});

const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port: PORT }, async () => {
  command ??= start();
  console.log(`lgtm is running on http://${pageHost(PORT)}. Press Ctrl+C to stop it.`);
  await showPage();
});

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
    await host.openTab(`http://${pageHost(PORT)}/?token=${token}`);
  } catch (error) {
    console.error(`The page did not open in Orca. ${(error as Error).message.replaceAll(token, '[token]')}`);
    console.error('Run npm start again to retry.');
  }
}
