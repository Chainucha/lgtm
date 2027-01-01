import { createServer } from 'node:net';
import type { Place } from '../core/place.ts';

export const FIRST_PORT = 4600;
export const PORTS_EACH = 10;
const LAST_START = 5990;

/** Every task gets a copy of its own, so nothing touches the branch and the unsaved work in your folder. Another `agent` of a swarm gets one beside it. */
export async function choosePlace(
  task: { id: number; projectFolder: string; agent?: number },
  taken: { place: Place }[],
  isFree: (port: number) => Promise<boolean> = portIsFree,
): Promise<Place> {
  const used = new Set(taken.map(({ place }) => (place.kind === 'copy' ? place.firstPort : 0)));
  for (let firstPort = FIRST_PORT; firstPort <= LAST_START; firstPort += PORTS_EACH) {
    if (used.has(firstPort)) continue;
    const ports = Array.from({ length: PORTS_EACH }, (_, i) => firstPort + i);
    if (!(await Promise.all(ports.map(isFree))).every(Boolean)) continue;
    const name = `task-${task.id}${task.agent === undefined ? '' : `-${task.agent}`}`;
    return {
      kind: 'copy',
      // Beside the project, because test runners such as Vitest would find the tests of a copy inside it.
      folder: `${task.projectFolder}.worktrees/${name}`,
      branch: `lgtm/${name}`,
      address: `${name}.localhost`,
      firstPort,
    };
  }
  throw new Error(`No ten free ports in a row between ${FIRST_PORT} and ${LAST_START + PORTS_EACH - 1}`);
}

const canListen = (port: number, host: string) =>
  new Promise<boolean>((resolve) => {
    const server = createServer();
    server.once('error', (error: NodeJS.ErrnoException) => resolve(error.code !== 'EADDRINUSE' && error.code !== 'EACCES'));
    server.listen({ port, host, exclusive: true }, () => server.close(() => resolve(true)));
  });

export const portIsFree = async (port: number) => (await canListen(port, '127.0.0.1')) && (await canListen(port, '::1'));
