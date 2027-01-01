import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { APP_HEADER, STARTS_HEADER } from '../address.ts';
import { serverEnvironment } from '../start-server.ts';
import { startLgtm, watchLgtm } from './worker.ts';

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
  const starting = await serverWith({ [STARTS_HEADER]: '1' });
  expect(await startLgtm({ home, port: live, start })).toBe(false);
  expect(await startLgtm({ home, port: starting, start })).toBe(false);
  expect(await startLgtm({ home: join(home, 'none'), port: off, start })).toBe(false);
  expect(started).toEqual([]);
  expect(await startLgtm({ home, port: off, start })).toBe(true);
  expect(started).toEqual([home]);
});

test('lgtm finds the orca command and not the program of Orca', () => {
  const app = homeWithToken();
  const bin = join(app, 'resources', 'bin');
  mkdirSync(bin, { recursive: true });
  expect(serverEnvironment({ PATH: 'a', ELECTRON_RUN_AS_NODE: '1', HOME: 'h' }, join(app, 'Orca.exe'))).toEqual({ PATH: `${bin}${delimiter}a`, HOME: 'h' });
});

test('after a sign-in lgtm finds the orca command too, behind your own programs', () => {
  const apps = homeWithToken();
  const bin = join(apps, 'Programs', 'orca', 'resources', 'bin');
  mkdirSync(bin, { recursive: true });
  const node = join(apps, 'node.exe');
  const once = serverEnvironment({ Path: 'a', LOCALAPPDATA: apps }, node);
  expect(once).toEqual({ PATH: `a${delimiter}${bin}`, LOCALAPPDATA: apps });
  expect(serverEnvironment(once, node)).toEqual(once);
});

test('the plugin has the version of lgtm', () => {
  const versionIn = (file: string) => JSON.parse(readFileSync(join(import.meta.dirname, '../..', file), 'utf8')).version;
  expect(versionIn('orca-plugin.json')).toBe(versionIn('package.json'));
});
