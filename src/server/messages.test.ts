import { createDecipheriv, createECDH, hkdfSync } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, expect, test } from 'vitest';
import { createPhoneStore, PHONE_SCHEMA } from '../store/phones.ts';
import { createMessages, loadSenderKeys, type Messages } from './messages.ts';
import type { TaskLine } from './review.ts';
import { newSenderKeys } from './web-push.ts';

const phoneKeys = newSenderKeys();
const auth = Buffer.alloc(16, 7).toString('base64url');
const device = { endpoint: 'https://web.push.apple.com/abc', p256dh: phoneKeys.publicKey, auth };
const PAGE = 'https://desk.tail1234.ts.net';

let sent: { url: string; headers: Record<string, string>; body: Uint8Array }[];
let status: number;
let at: number;
let tasks: TaskLine[];
let phones: ReturnType<typeof createPhoneStore>;
let messages: Messages;

const line = (id: number, state: TaskLine['state'], alert: TaskLine['alert'], asks = false) => ({ id, state, alert, asks, title: 'Secret plan', project: 'shop', now: 'Question for you: Secret?' }) as TaskLine;

beforeEach(() => {
  [sent, status, at, tasks] = [[], 201, 1_000_000, []];
  const db = new DatabaseSync(':memory:');
  db.exec(PHONE_SCHEMA);
  phones = createPhoneStore(db);
  messages = createMessages({
    phones, keys: newSenderKeys(), list: async () => tasks, now: () => at,
    send: async (url, { headers, body }) => {
      sent.push({ url, headers, body });
      return { status };
    },
  });
});

/** Reads a message the way the phone does. */
function open(body: Uint8Array) {
  const all = Buffer.from(body);
  const pair = createECDH('prime256v1');
  pair.setPrivateKey(Buffer.from(phoneKeys.privateKey, 'base64url'));
  const [salt, sender, secret] = [all.subarray(0, 16), all.subarray(21, 86), all.subarray(86)];
  const derive = (key: Buffer, from: Buffer, info: Buffer, length: number) => Buffer.from(hkdfSync('sha256', key, from, info, length));
  const shared = derive(pair.computeSecret(sender), Buffer.from(auth, 'base64url'), Buffer.concat([Buffer.from('WebPush: info\0'), pair.getPublicKey(), sender]), 32);
  const cipher = createDecipheriv('aes-128-gcm', derive(shared, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16), derive(shared, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  cipher.setAuthTag(secret.subarray(-16));
  const text = Buffer.concat([cipher.update(secret.subarray(0, -16)), cipher.final()]);
  return JSON.parse(text.subarray(0, -1).toString()).notification as Record<string, string>;
}
async function after(ms: number) {
  at += ms;
  await messages.round();
}

test('nothing is sent while no phone asked for it', async () => {
  tasks = [line(1, 'your-turn', 'amber')];
  await after(0);
  await after(60_000);
  expect(sent).toEqual([]);
});

test('a task that begins to need you sends one message, with its number and never its title', async () => {
  messages.add(device, PAGE);
  await after(0);
  tasks = [line(5, 'your-turn', 'amber'), line(6, 'running', 'grey')];
  await after(3_000);
  expect(sent).toEqual([]);
  await after(20_000);
  await after(60_000);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ url: device.endpoint, headers: { topic: 'task-5', 'content-encoding': 'aes128gcm' } });
  const message = open(sent[0]!.body);
  expect(message).toMatchObject({ body: 'Task 5 is ready for you to check', navigate: `${PAGE}/#/task/5`, app_badge: '1' });
  expect(JSON.stringify(message)).not.toContain('Secret');
});

test('what you handled at once sends nothing, and what waited before the start sends nothing', async () => {
  messages.add(device, PAGE);
  tasks = [line(1, 'needs-you', 'red')];
  await after(0);
  await after(60_000);
  tasks = [line(1, 'needs-you', 'red'), line(2, 'your-turn', 'amber')];
  await after(3_000);
  tasks = [line(1, 'needs-you', 'red')];
  await after(60_000);
  expect(sent).toEqual([]);
});

test('another reason, or the same one a second time, is a new message', async () => {
  messages.add(device, PAGE);
  await after(0);
  const step = async (one: TaskLine) => {
    tasks = [one];
    await after(3_000);
    await after(20_000);
  };
  await step(line(5, 'running', 'amber', true));
  await step(line(5, 'your-turn', 'amber'));
  await step(line(5, 'running', 'grey'));
  await step(line(5, 'your-turn', 'amber'));
  expect(sent.map(({ body }) => open(body).body)).toEqual(['Task 5 has a question for you', 'Task 5 is ready for you to check', 'Task 5 is ready for you to check']);
});

test('each question of an agent is a new message, also in place of one of your chat', async () => {
  messages.add(device, PAGE);
  await after(0);
  const asks = (questionNumber?: number) => ({ ...line(5, 'running', 'amber', true), ...(questionNumber && { asker: 'builder', questionNumber }) });
  for (const one of [asks(), asks(1), asks(1), asks(2)]) {
    tasks = [one];
    await after(3_000);
    await after(20_000);
  }
  expect(sent).toHaveLength(3);
});

test('a phone that is gone is forgotten', async () => {
  messages.add(device, PAGE);
  status = 410;
  await expect(messages.test(device.endpoint)).rejects.toThrow('code 410');
  expect(phones.all()).toEqual([]);
  await expect(messages.test(device.endpoint)).rejects.toThrow('Turn them on first');
});

test('lgtm sends only to the message services of browsers', () => {
  for (const endpoint of ['https://evil.example/push.apple.com/', 'http://web.push.apple.com/a', 'https://push.apple.com.evil.example/a', 'http://127.0.0.1:4517/api/command', 'https://evilpush.apple.com@evil.example/']) {
    expect(() => messages.add({ ...device, endpoint }, PAGE)).toThrow('does not know');
  }
  messages.add(device, PAGE);
  expect(phones.all()).toHaveLength(1);
});

test('the keys stay the same after a restart', () => {
  const home = mkdtempSync(join(tmpdir(), 'lgtm-keys-'));
  expect(loadSenderKeys(home)).toEqual(loadSenderKeys(home));
});

test('a contest sends one message for all its attempts, and a question names the attempt', async () => {
  const contest = (letter: 'A' | 'B') => ({ contest: { id: 5, letter, of: 2, way: '', alone: false, attempts: [] } });
  messages.add(device, PAGE);
  await after(0);
  tasks = [{ ...line(5, 'running', 'amber', true), ...contest('B') }];
  await after(0);
  await after(30_000);
  tasks = [{ ...line(5, 'your-turn', 'amber'), ...contest('A') }];
  await after(0);
  await after(30_000);
  await after(30_000);
  expect(sent.map(({ body }) => open(body)).map(({ body, navigate }) => [body, navigate])).toEqual([
    ['Attempt B of contest 5 has a question for you', `${PAGE}/#/contest/5`],
    ['Contest 5 is ready for you to pick one', `${PAGE}/#/contest/5`],
  ]);
});
