import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { APP_HEADER } from '../address.ts';
import { openPage } from './worker.ts';

const undo: (() => unknown)[] = [];
afterEach(async () => {
  for (const step of undo.splice(0)) await step();
});

async function serverWith(headers: Record<string, string>): Promise<number> {
  const server = createServer((_, res) => res.writeHead(403, headers).end());
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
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
  expect(await openPage({ home: homeWithToken(), port, open })).toBe('lgtm is open in your browser.');
  expect(opened).toEqual([`http://lgtm.localhost:${port}/?token=secret`]);
});

test('the button never gives the token to another program on the port', async () => {
  const port = await serverWith({});
  const { opened, open } = browser();
  expect(await openPage({ home: homeWithToken(), port, open })).toMatch('lgtm is not running');
  expect(opened).toEqual([]);
});

test('a browser that fails never shows the token', async () => {
  const port = await serverWith({ [APP_HEADER]: '1' });
  const open = (url: string) => Promise.reject(new Error(`Command failed: ${url}`));
  expect(await openPage({ home: homeWithToken(), port, open })).toBe('Your browser did not open.');
});

test('the plugin has the version of lgtm', () => {
  const versionIn = (file: string) => JSON.parse(readFileSync(join(import.meta.dirname, '../..', file), 'utf8')).version;
  expect(versionIn('orca-plugin.json')).toBe(versionIn('package.json'));
});
