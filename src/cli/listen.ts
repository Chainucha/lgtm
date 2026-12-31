import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { APP_HEADER, cliHost } from '../address.ts';
import { HOME, PORT } from '../config.ts';
import { thisChat, thisTerminal } from '../host/this-terminal.ts';
import type { Heard } from '../server/app.ts';
import type { Listener } from '../server/post.ts';

/** How long a hook may wait, in the settings of Claude. A week, because Claude itself would end it after 10 minutes. A chat that is idle for longer hears nothing until you type in it. */
export const LISTEN_SECONDS = 7 * 24 * 3600;
const RETRY_MS = 3_000;
/** Claude ends the hook at its limit. The listener goes before that, so it never takes a message that nobody hears. */
const EARLY_MS = 60_000;

/** `off` means that no lgtm answers, or that it stopped before it did. */
type Answer = Heard | 'off';

async function readInput(): Promise<{ session_id?: unknown; agent_id?: unknown }> {
  if (process.stdin.isTTY) return {};
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  return JSON.parse(text);
}

/** Waits without a limit of time. "fetch" would give up after five minutes. */
const ask = (token: string, listener: Listener): Promise<Answer> =>
  new Promise((resolve) => {
    const [host, port] = cliHost(PORT).split(':');
    const body = JSON.stringify(listener);
    const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) };
    const sent = request({ host, port, path: '/api/listen', method: 'POST', headers, agent: false }, async (res) => {
      try {
        let text = '';
        for await (const chunk of res) text += chunk;
        if (!(APP_HEADER in res.headers) || res.statusCode! >= 500) resolve('off');
        // An lgtm that does not know this question, or not in this form, has nothing to say.
        else resolve(res.statusCode === 200 ? (JSON.parse(text) as Heard) : { text: null });
      } catch {
        resolve('off');
      }
    });
    sent.on('error', () => resolve('off'));
    sent.end(body);
  });

const isAlive = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
};

/** What wakes this chat, or null when it has nothing to wait for. */
async function hear(): Promise<string | null> {
  const { session_id: chat, agent_id: helper } = await readInput();
  const claude = thisChat();
  // The hooks of a helper run in the chat that started it.
  if (typeof chat !== 'string' || !claude || helper) return null;
  const listener: Listener = { id: randomUUID(), chat, claude, terminal: thisTerminal() };
  for (let isMine = false; ; await sleep(RETRY_MS)) {
    // Read each time, because a new lgtm can have a new one.
    const answer = await ask(readFileSync(join(HOME, 'token'), 'utf8').trim(), listener);
    if (answer !== 'off') return answer.text;
    isMine ||= (await import('../store/waiting-chat.ts')).hasOpenTask(join(HOME, 'lgtm.db'), chat);
    if (!isMine || !isAlive(claude)) return null;
  }
}

/**
 * What the hooks run in every Claude chat. It says nothing and ends well, unless there is a message: then it ends with code 2, and Claude wakes the chat with it.
 * Most chats have nothing to do with lgtm, so nothing that goes wrong here may show.
 */
export async function listen(): Promise<void> {
  setTimeout(() => process.exit(0), LISTEN_SECONDS * 1000 - EARLY_MS).unref();
  const text = await hear().catch(() => null);
  if (text === null) process.exit(0);
  process.stderr.write(text, () => process.exit(2));
}
