import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { APP_HEADER } from '../address.ts';
import { askToStart, serverEnvironment, takeAsk } from '../start-server.ts';
import { openPage, startLgtm, watchLgtm } from './worker.ts';

const undo: (() => unknown)[] = [];
afterEach(async () => {
  for (const step of undo.splice(0)) await step();
});

async function serverWith(headers: Record<string, string>, at = 0): Promise<number> {
  const server = createServer((_, res) => res.writeHead(403, headers).end());
  await new Promise<void>((ready) => server.listen(at, '127.0.0.1', ready));
  undo.push(() => new Promise((closed) => server.close(closed)));
  return (server.address() as AddressInfo).port;
}

function homeWithToken(): string {
  const home = mkdtempSync(join(tmpdir(), 'lgtm-plugin-'));
  undo.push(() => rmSync(home, { recursive: true }));
  writeFileSync(join(home, 'token'), 'secret\n');
  return home;
}

function browser() {
  const opened: string[] = [];
  return { opened, open: async (url: string) => void opened.push(url) };
}

test('the button opens the page of a running lgtm, signed in', async () => {
  const port = await serverWith({ [APP_HEADER]: '1' });
  const { opened, open } = browser();
  expect(await openPage({ home: homeWithToken(), port, open })).toBe(true);
  expect(opened).toEqual([`http://lgtm.localhost:${port}/?token=secret`]);
});

test('the button never gives the token to another program on the port', async () => {
  const port = await serverWith({});
  const { opened, open } = browser();
  expect(await openPage({ home: homeWithToken(), port, open })).toBe(false);
  expect(opened).toEqual([]);
});

test('a browser that fails throws nothing, because the error holds the token', async () => {
  const port = await serverWith({ [APP_HEADER]: '1' });
  const open = (url: string) => Promise.reject(new Error(`Command failed: ${url}`));
  expect(await openPage({ home: homeWithToken(), port, open })).toBe(false);
});

test('the status follows lgtm, and says each change once', async () => {
  const seen: boolean[] = [];
  const show = async (live: boolean) => void seen.push(live);
  const port = await serverWith({ [APP_HEADER]: '1' });
  undo.push(watchLgtm(port, show, 20));
  await expect.poll(() => seen).toEqual([true]);
  await undo.shift()!();
  await expect.poll(() => seen).toEqual([true, false]);
  await serverWith({ [APP_HEADER]: '1' }, port);
  await expect.poll(() => seen).toEqual([true, false, true]);
});

test('the status is tried again when Orca refuses it', async () => {
  let calls = 0;
  const show = async () => {
    if (++calls === 1) throw new Error('not now');
  };
  undo.push(watchLgtm(await serverWith({ [APP_HEADER]: '1' }), show, 20));
  await expect.poll(() => calls).toBe(2);
});

test('Orca starts lgtm only when it is set up and off', async () => {
  const started: string[] = [];
  const start = (home: string) => void started.push(home);
  const home = homeWithToken();
  const off = await serverWith({});
  const live = await serverWith({ [APP_HEADER]: '1' });
  expect(await startLgtm({ home, port: live, start })).toBe(false);
  expect(await startLgtm({ home: join(home, 'none'), port: off, start })).toBe(false);
  expect(started).toEqual([]);
  expect(await startLgtm({ home, port: off, start })).toBe(true);
  expect(started).toEqual([home]);
});

test('one restart asks for one start', () => {
  const home = homeWithToken();
  expect(takeAsk(home)).toBe(false);
  askToStart(home);
  expect([takeAsk(home), takeAsk(home)]).toEqual([true, false]);
});

test('lgtm finds the orca command and not the program of Orca', () => {
  const app = homeWithToken();
  const bin = join(app, 'resources', 'bin');
  mkdirSync(bin, { recursive: true });
  expect(serverEnvironment({ PATH: 'a', ELECTRON_RUN_AS_NODE: '1', HOME: 'h' }, join(app, 'Orca.exe'))).toEqual({ PATH: `${bin}${delimiter}a`, HOME: 'h' });
});

test('the plugin has the version of lgtm', () => {
  const versionIn = (file: string) => JSON.parse(readFileSync(join(import.meta.dirname, '../..', file), 'utf8')).version;
  expect(versionIn('orca-plugin.json')).toBe(versionIn('package.json'));
});
