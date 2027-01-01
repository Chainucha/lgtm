import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { APP_HEADER } from '../address.ts';
import { notOpened, openPage } from './browser.ts';

const undo: (() => unknown)[] = [];
afterEach(async () => {
  vi.unstubAllEnvs();
  for (const step of undo.splice(0)) await step();
});

async function place(headers: Record<string, string> = { [APP_HEADER]: '1' }) {
  const server = createServer((_, res) => res.writeHead(403, headers).end());
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  undo.push(() => new Promise((closed) => server.close(closed)));
  const home = mkdtempSync(join(tmpdir(), 'lgtm-browser-'));
  writeFileSync(join(home, 'token'), 'secret\n');
  return { home, port: (server.address() as AddressInfo).port };
}

function browser() {
  const opened: string[] = [];
  return { opened, open: async (url: string) => void opened.push(url) };
}

test('opens the page of a running lgtm, signed in', async () => {
  const { opened, open } = browser();
  const at = await place();
  expect(await openPage(at, open)).toBe(true);
  expect(opened).toEqual([`http://lgtm.localhost:${at.port}/?token=secret`]);
});

test('never gives the token to another program on the port', async () => {
  const { opened, open } = browser();
  expect(await openPage(await place({}), open)).toBe(false);
  expect(opened).toEqual([]);
});

test('a browser that fails throws nothing, because the error holds the token', async () => {
  vi.stubEnv('LGTM_BROWSER', join(tmpdir(), 'no such file.mjs'));
  expect(await openPage(await place())).toBe(false);
});

test('without a browser you read where the page is and how to sign in, and never the token', async () => {
  const at = await place();
  const said = notOpened(at);
  expect(said).toContain(`http://lgtm.localhost:${at.port}`);
  expect(said).toContain(join(at.home, 'token'));
  expect(said).not.toContain('secret');
});
