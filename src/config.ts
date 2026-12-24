import { homedir } from 'node:os';
import { join } from 'node:path';

/** Both can be changed to try lgtm without touching your own tasks. */
export const HOME = process.env.LGTM_HOME ?? join(homedir(), '.lgtm');
export const PORT = Number(process.env.LGTM_PORT ?? 4517);
