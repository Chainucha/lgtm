import { join } from 'node:path';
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
const CHANNELS = ['chrome', 'msedge'];

// Browsers open task-3.localhost by themselves. Node on Windows only knows plain localhost.
const forNode = (address: string) => {
  const url = new URL(address);
  if (url.hostname.endsWith('.localhost')) url.hostname = 'localhost';
  return url;
};

const answers = (address: string) =>
  fetch(forNode(address), { signal: AbortSignal.timeout(5_000), redirect: 'manual' }).then(() => true, () => false);

/** Uses the site when it is already running, and otherwise starts it for as long as the work takes. */
export async function withSite<T>(
  { run, address, folder, signal }: { run: string; address: string; folder: string; signal: AbortSignal },
  work: () => Promise<T>,
): Promise<T> {
  if (await answers(address)) return work();
  const { port } = new URL(address);
  const child = startCommand(run.replaceAll('{port}', port), folder, { PORT: port, CI: '' });
  let output = '';
  const keep = (piece: Buffer) => {
    output = (output + piece.toString('utf8')).slice(-2_000);
  };
  child.stdout!.on('data', keep);
  child.stderr!.on('data', keep);
  try {
    const until = Date.now() + START_LIMIT_MS;
    while (!(await answers(address))) {
      signal.throwIfAborted();
      if (child.exitCode !== null) throw new Error(`The site stopped while starting:\n${output}`);
      if (Date.now() > until) throw new Error(`The site did not answer on ${address}:\n${output}`);
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    return await work();
  } finally {
    await closeTree(child);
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

export type Picture = { ok: boolean; note: string; files: string[] };

/** Chrome shrinks a picture until all of it fits in the window. In a review it needs the whole width. */
const showPictureFile = (page: Page) => page.addStyleTag({ content: 'body { display: block !important; } img { display: block !important; width: auto !important; max-width: 100% !important; height: auto !important; margin: 0 auto !important; }' });

/** One picture of each address at phone width and one at desktop width. */
export async function takePictures(addresses: string[], prefix: string, folder: string, signal: AbortSignal): Promise<Picture[]> {
  const browser = await openBrowser();
  const close = () => void browser.close();
  signal.addEventListener('abort', close, { once: true });
  try {
    const all: Picture[] = [];
    for (const [i, address] of addresses.entries()) {
      const picture: Picture = { ok: true, note: '', files: [] };
      for (const { name, ...viewport } of SIZES) {
        const page = await browser.newPage({ viewport, deviceScaleFactor: SHARP });
        const crashes: string[] = [];
        page.on('pageerror', (error) => crashes.push(error.message));
        try {
          const response = await page.goto(address, { timeout: PAGE_LIMIT_MS, waitUntil: 'load' });
          await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
          if (await page.evaluate('/^image\\/(?!svg)/.test(document.contentType)')) await showPictureFile(page);
          const sharp = (await page.evaluate('document.documentElement.scrollHeight') as number) <= TALLEST_SHARP;
          const file = `${prefix}-${i + 1}-${name}${sharp ? '-2x' : ''}.png`;
          await page.screenshot({ path: join(folder, file), fullPage: true, scale: sharp ? 'device' : 'css' });
          picture.files.push(file);
          const status = response?.status() ?? 0;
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
