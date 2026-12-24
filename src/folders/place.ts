import { createServer } from 'node:net';

/** Where a task's work happens. The first task of a project uses your normal folder and ports. */
export type Place =
  | { kind: 'normal'; folder: string }
  | { kind: 'copy'; folder: string; branch: string; address: string; firstPort: number };

export const FIRST_PORT = 4600;
export const PORTS_EACH = 10;
const LAST_START = 5990;

type Taken = { project: string; place: Place };

export async function choosePlace(
  task: { id: number; project: string; projectFolder: string },
  taken: Taken[],
  isFree: (port: number) => Promise<boolean> = portIsFree,
): Promise<Place> {
  if (!taken.some(({ project, place }) => project === task.project && place.kind === 'normal')) {
    return { kind: 'normal', folder: task.projectFolder };
  }
  const used = new Set(taken.map(({ place }) => (place.kind === 'copy' ? place.firstPort : 0)));
  for (let firstPort = FIRST_PORT; firstPort <= LAST_START; firstPort += PORTS_EACH) {
    if (used.has(firstPort)) continue;
    const ports = Array.from({ length: PORTS_EACH }, (_, i) => firstPort + i);
    if (!(await Promise.all(ports.map(isFree))).every(Boolean)) continue;
    const name = `task-${task.id}`;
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
