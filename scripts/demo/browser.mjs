import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

/** What a check may open. Port 4517 is the real lgtm. */
export async function openDemo(port) {
  if (!Number.isInteger(port) || port === 4517) throw new Error('Say the port of a demo, for example 4543');
  const token = readFileSync(join(tmpdir(), `lgtm-demo-${port}`, 'home', 'token'), 'utf8').trim();
  const browser = await chromium.launch({ channel: 'chrome' });
  return { base: `http://lgtm.localhost:${port}`, token, browser, close: () => browser.close() };
}

/** The name under which a phone finds the computer. Nothing on the network answers to it, so the demo does. */
const AWAY = 'https://my-computer.example';

/** A page of its own, signed in, that remembers every error it saw. `away` opens it as from another device. */
export async function openPage({ base: here, token, browser }, viewport, { away = false } = {}) {
  const base = away ? AWAY : here;
  const phone = viewport.width < 640;
  const context = await browser.newContext({ viewport, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (line) => line.type() === 'error' && errors.push(line.text()));
  page.on('pageerror', (error) => errors.push(String(error)));
  if (away) {
    await context.route(`${AWAY}/**`, async (route) => {
      const { origin: _, ...headers } = route.request().headers();
      const answer = await route.fetch({ url: route.request().url().replace(AWAY, `http://127.0.0.1:${new URL(here).port}`), headers: { ...headers, authorization: `Bearer ${token}` } });
      await route.fulfill({ response: answer });
    });
  } else await page.goto(`${base}/?token=${token}`);
  /** Loads the page anew, so nothing of the last one is left. */
  const go = async (hash) => {
    await page.goto('about:blank');
    await page.goto(`${base}/${hash}`);
    await page.locator('main').first().waitFor();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
  };
  /** Answers a path of the server with something made from its real answer. `change` can be called with another function later. */
  const answer = async (path, change) => {
    const real = await page.evaluate((from) => fetch(from).then((got) => got.json()), path);
    let now = change;
    await page.route(`**${path}`, (route) => route.fulfill({ json: now(structuredClone(real)) }));
    return (next) => void (now = next);
  };
  return Object.assign(page, { errors, go, answer });
}

/** The same page under another name, as a phone sees it. Nothing leaves this computer, because every request is answered here. */
export async function openElsewhere(demo, viewport) {
  const page = await openPage(demo, viewport);
  const away = 'http://phone.example';
  await page.route(`${away}/**`, async (route) => {
    const path = route.request().url().slice(away.length);
    const got = await fetch(`http://127.0.0.1:${new URL(demo.base).port}${path}`, { headers: { authorization: `Bearer ${demo.token}` } });
    await route.fulfill({ status: got.status, contentType: got.headers.get('content-type') ?? 'text/plain', body: Buffer.from(await got.arrayBuffer()) });
  });
  const go = async (hash) => {
    await page.goto('about:blank');
    await page.goto(`${away}/${hash}`);
    await page.locator('main').first().waitFor();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
  };
  return Object.assign(page, { go });
}

export const eachSize = (demo, sizes, work) =>
  Promise.all(Object.entries(sizes).map(async ([name, viewport]) => {
    const page = await openPage(demo, viewport);
    await work(page, name);
    if (page.errors.length) console.log(name, 'errors', [...new Set(page.errors)]);
    await page.context().close();
  }));
