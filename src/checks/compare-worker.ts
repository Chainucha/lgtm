import { readFileSync } from 'node:fs';
import { parentPort, workerData } from 'node:worker_threads';
import { differenceOf } from './differences.ts';

/** Runs in a thread of its own, see `compareFiles`. */
const { older, now, dots } = workerData as { older: string; now: string; dots: { before: 1 | 2; now: 1 | 2 } };
parentPort!.postMessage(differenceOf(readFileSync(older), readFileSync(now), dots));
