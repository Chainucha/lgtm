import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NotAllowed } from '../core/task.ts';
import type { createPhoneStore, Device, Phone } from '../store/phones.ts';
import type { TaskLine } from './review.ts';
import { encrypt, newSenderKeys, type SenderKeys, senderHeader } from './web-push.ts';

/** What you do at once needs no message. */
const SETTLE_MS = 20_000;
const KEPT_FOR_S = 12 * 3600;
const LONGEST_WAIT_MS = 10_000;
/** The push services of the browsers. lgtm sends nowhere else, whatever address a page gives. */
const SERVICES = /^https:\/\/([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//;
/** The sender must name a contact, and this one says nothing about you. Apple refuses an address that ends in `.invalid`. */
const CONTACT = 'https://example.com';

export function loadSenderKeys(home: string): SenderKeys {
  const file = join(home, 'message-keys.json');
  mkdirSync(home, { recursive: true });
  try {
    writeFileSync(file, JSON.stringify(newSenderKeys()), { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  return JSON.parse(readFileSync(file, 'utf8')) as SenderKeys;
}

/** Only the number of the task, because the message lies on a lock screen and goes through Apple or Google. */
export function wordsFor({ id, state, now, contest }: Pick<TaskLine, 'id' | 'state' | 'now' | 'contest'>, asks: boolean): string {
  if (contest && !contest.alone) {
    if (asks) return `Attempt ${contest.letter} of contest ${id} has a question for you`;
    if (state === 'your-turn') return `Contest ${id} is ready for you to pick one`;
    if (state === 'needs-you') return `All attempts of contest ${id} stopped, and it needs you`;
    return `Attempt ${contest.letter} of contest ${id} needs you`;
  }
  if (asks) return `Task ${id} has a question for you`;
  if (state === 'your-turn') return `Task ${id} is ready for you to check`;
  if (state === 'remarks') return `Task ${id} has something to fix first, and you choose`;
  if (state === 'needs-you') return `Task ${id} stopped and needs you`;
  if (state === 'away') return `Task ${id} waits for you at origin`;
  return `Task ${id} needs you`;
}

type Send = (url: string, options: { method: 'POST'; headers: Record<string, string>; body: Uint8Array<ArrayBuffer>; signal: AbortSignal }) => Promise<{ status: number }>;
/** A contest sends one message for all its attempts, and opens the page that compares them. */
type About = { id: number; isContest: boolean };
type Options = { phones: ReturnType<typeof createPhoneStore>; keys: SenderKeys; list: () => Promise<TaskLine[]>; send?: Send; now?: () => number };

export type Messages = ReturnType<typeof createMessages>;

/** Tells your phone when a task begins to need you. It says nothing about work that goes well. */
export function createMessages({ phones, keys, list, send = fetch, now = Date.now }: Options) {
  /** The tasks that need you, with the reason, who asks and since when. `told` means no message has to follow. */
  let known: Map<number, { words: string; isContest: boolean; asker: string | undefined; question: number | undefined; since: number; told: boolean }> | null = null;

  async function sendTo(phone: Phone, words: string, needs: number, about: About | null): Promise<number> {
    const topic = about && `task-${about.id}`;
    const text = JSON.stringify({
      web_push: 8030,
      notification: {
        title: 'lgtm', body: words, navigate: `${phone.page}/${about ? `#/${about.isContest ? 'contest' : 'task'}/${about.id}` : ''}`,
        tag: topic ?? 'lgtm', silent: false, app_badge: String(needs),
      },
    });
    const { status } = await send(phone.endpoint, {
      method: 'POST',
      headers: {
        authorization: senderHeader(phone.endpoint, keys, CONTACT, now()),
        'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream',
        ttl: String(KEPT_FOR_S), urgency: 'high',
        // A newer message about the same task takes the place of one that waits for the phone.
        topic: topic ?? randomBytes(12).toString('base64url'),
      },
      body: new Uint8Array(encrypt(text, phone)),
      signal: AbortSignal.timeout(LONGEST_WAIT_MS),
    });
    // The phone took its permission back, or lgtm was removed from its Home Screen.
    if (status === 404 || status === 410) phones.drop(phone.endpoint);
    return status;
  }

  return {
    publicKey: keys.publicKey,

    add(device: Device, page: string): void {
      if (!SERVICES.test(device.endpoint)) throw new NotAllowed('lgtm does not know the message service of this browser');
      phones.save({ ...device, page });
    },
    remove: phones.drop,

    /** Sends one message now, so you see that it arrives. */
    async test(endpoint: string): Promise<void> {
      const phone = phones.all().find((one) => one.endpoint === endpoint);
      if (!phone) throw new NotAllowed('Messages are off for this device. Turn them on first');
      const status = await sendTo(phone, 'Messages from lgtm arrive here', known?.size ?? 0, null).catch(() => 0);
      if (status < 200 || status > 299) throw new NotAllowed(status ? `The message service refused it, with code ${status}` : 'The message service did not answer. Is this computer online?');
    },

    async round(): Promise<void> {
      if (!phones.all().length) {
        known = null;
        return;
      }
      const needy = (await list()).filter(({ alert }) => alert !== 'grey').map((task) => ({ id: task.id, isContest: !!task.contest && !task.contest.alone, asker: task.asker, question: task.questionNumber, words: wordsFor(task, task.asks) }));
      const before = known;
      // What needed you before lgtm started, or before you turned this on, is on the page already.
      known = new Map(needy.map(({ id, isContest, words, asker, question }) => {
        const old = before?.get(id);
        return [id, old?.words === words && old.asker === asker && old.question === question ? old : { words, isContest, asker, question, since: now(), told: before === null }];
      }));
      for (const [id, one] of known) {
        if (one.told || now() - one.since < SETTLE_MS) continue;
        // One try only. A second one could ring twice, and the page stays the truth.
        one.told = true;
        for (const phone of phones.all()) await sendTo(phone, one.words, known.size, { id, isContest: one.isContest }).catch(() => console.error('A message to your phone was not sent.'));
      }
    },
  };
}
