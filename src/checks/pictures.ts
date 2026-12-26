import { once } from 'node:events';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, type Page } from 'playwright-core';
import { closeTree, startCommand } from './run-command.ts';

const SIZES = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'desktop', width: 1440, height: 900 },
];
/** Phones and good screens show at least two dots for each pixel of a page. */
const SHARP = 2;
/** Chrome can't make a sharp picture that is taller than this. */
const TALLEST_SHARP = 8_000;
const START_LIMIT_MS = 90_000;
const PAGE_LIMIT_MS = 45_000;
const CLOSE_LIMIT_MS = 5_000;
const CHANNELS = ['chrome', 'msedge'];

// Browsers open task-3.localhost by themselves. Node on Windows only knows plain localhost.
const forNode = (address: string) => {
  const url = new URL(address);
  if (url.hostname.endsWith('.localhost')) url.hostname = 'localhost';
  return url;
};

export const answers = (address: string, signal: AbortSignal) =>
  fetch(forNode(address), { signal: AbortSignal.any([signal, AbortSignal.timeout(5_000)]), redirect: 'manual' }).then(() => true, () => false);

/** A port that nothing uses now, on any address of this computer. */
export async function freePort(): Promise<number> {
  const server = createServer().listen(0);
  await once(server, 'listening');
  const { port } = server.address() as { port: number };
  server.close();
  await once(server, 'close');
  return port;
}

type SiteRun = { run: string; address: string; folder: string; signal: AbortSignal; env?: Record<string, string> };

/** Starts the site for as long as the work takes, and never uses one that runs already. */
export async function withSite<T>({ run, address, folder, signal, env }: SiteRun, work: () => Promise<T>): Promise<T> {
  if (await answers(address, signal)) throw new Error(`Something else answers on ${address}`);
  signal.throwIfAborted();
  const { port } = new URL(address);
  const child = startCommand(run.replaceAll('{port}', port), folder, { PORT: port, CI: '', ...env });
  // It ends when every program that writes to it has ended, and not only the shell.
  const closed = once(child, 'close').catch(() => {});
  let output = '';
  const keep = (piece: Buffer) => {
    output = (output + piece.toString('utf8')).slice(-2_000);
  };
  child.stdout!.on('data', keep);
  child.stderr!.on('data', keep);
  try {
    const until = Date.now() + START_LIMIT_MS;
    while (!(await answers(address, signal))) {
      signal.throwIfAborted();
      if (child.exitCode !== null) throw new Error(`The site stopped while starting:\n${output}`);
      if (Date.now() > until) throw new Error(`The site did not answer on ${address}:\n${output}`);
      await sleep(300);
    }
    return await work();
  } finally {
    await closeTree(child);
    await Promise.race([closed, sleep(CLOSE_LIMIT_MS, null, { ref: false })]);
  }
}

async function openBrowser() {
  let last: unknown;
  for (const channel of CHANNELS) {
    try {
      return await chromium.launch({ channel });
    } catch (error) {
      last = error;
    }
  }
  throw new Error(`Chrome or Edge is needed for pictures: ${last instanceof Error ? last.message.split('\n')[0] : last}`);
}

/** `status` is what the page answered with, and is missing when it did not answer. `cutOff` means that a part of the page scrolls on its own, so the picture does not show all of it. */
export type Picture = { ok: boolean; note: string; files: string[]; status?: number; cutOff?: true };

/** Chrome shrinks a picture until all of it fits in the window. In a review it needs the whole width. */
const showPictureFile = (page: Page) => page.addStyleTag({ content: 'body { display: block !important; } img { display: block !important; width: auto !important; max-width: 100% !important; height: auto !important; margin: 0 auto !important; }' });

/** Small boxes that scroll are normal, for example a long list to choose from. */
const partScrolls = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    // The browser scrolls the whole page for these two, unless both have a scroll bar of their own.
    const isPage = (element: Element) => element === root || (element === document.body && getComputedStyle(root).overflowY === 'visible');
    return [...document.querySelectorAll('*')].some(
      (element) =>
        element.scrollHeight - element.clientHeight > 40 &&
        element.clientWidth * element.clientHeight > (innerWidth * innerHeight) / 4 &&
        /auto|scroll/.test(getComputedStyle(element).overflowY) &&
        !isPage(element) &&
        element.checkVisibility({ visibilityProperty: true }),
    );
  });

/** One picture of each address at phone width and one at desktop width. With `frozenAt` the page thinks it is that time, and nothing in it moves. */
export async function takePictures(addresses: string[], prefix: string, folder: string, signal: AbortSignal, frozenAt?: Date): Promise<Picture[]> {
  const browser = await openBrowser();
  const close = () => void browser.close();
  signal.addEventListener('abort', close, { once: true });
  try {
    signal.throwIfAborted();
    const all: Picture[] = [];
    for (const [i, address] of addresses.entries()) {
      const picture: Picture = { ok: true, note: '', files: [] };
      for (const { name, ...viewport } of SIZES) {
        const page = await browser.newPage({ viewport, deviceScaleFactor: SHARP });
        const crashes: string[] = [];
        page.on('pageerror', (error) => crashes.push(error.message));
        try {
          if (frozenAt) await page.clock.setFixedTime(frozenAt);
          const response = await page.goto(address, { timeout: PAGE_LIMIT_MS, waitUntil: 'load' });
          await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
          if (await page.evaluate('/^image\\/(?!svg)/.test(document.contentType)')) await showPictureFile(page);
          const sharp = (await page.evaluate('document.documentElement.scrollHeight') as number) <= TALLEST_SHARP;
          const file = `${prefix}-${i + 1}-${name}${sharp ? '-2x' : ''}.png`;
          await page.screenshot({ path: join(folder, file), fullPage: true, scale: sharp ? 'device' : 'css', ...(frozenAt && { animations: 'disabled' }) });
          picture.files.push(file);
          if (await partScrolls(page)) picture.cutOff = true;
          const status = response?.status() ?? 0;
          if (status) picture.status = status;
          if (status >= 400) Object.assign(picture, { ok: false, note: `The page answered with ${status}` });
          else if (crashes.length) Object.assign(picture, { ok: false, note: `Error on the page: ${crashes[0]}` });
          else if (new URL(page.url()).pathname !== new URL(address).pathname) picture.note = `The site moved on to ${new URL(page.url()).pathname}`;
        } catch (error) {
          signal.throwIfAborted();
          Object.assign(picture, { ok: false, note: (error as Error).message.split('\n')[0] });
        } finally {
          await page.close().catch(() => {});
        }
      }
      all.push(picture);
    }
    return all;
  } finally {
    signal.removeEventListener('abort', close);
    await browser.close();
  }
}
