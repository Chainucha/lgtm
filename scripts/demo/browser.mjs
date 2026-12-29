import { chromium } from 'playwright-core';
import { demoPort, demoToken } from './demo.ts';

/** What a check may open. */
export async function openDemo(port) {
  const token = demoToken(demoPort(port));
  const browser = await chromium.launch({ channel: 'chrome' });
  return { base: `http://lgtm.localhost:${port}`, token, browser, close: () => browser.close() };
}

const READY_WITHIN_MS = 30_000;
/** A page that is not ready yet is asked again after this long. */
const ASK_AGAIN_MS = 25;

/** What the page itself still has to do, or '' when nothing moves any more. Runs inside the page. */
async function unsettled() {
  const frames = async (count) => {
    for (let i = 0; i < count; i++) await new Promise(requestAnimationFrame);
  };
  const isEndless = (one) => one.effect.getComputedTiming().endTime === Infinity;
  const boxes = () => {
    const endless = document.getAnimations().filter(isEndless).map((one) => one.effect.target);
    return [...document.body.querySelectorAll('*')].filter((element) => !element.closest('svg') && !endless.some((moving) => moving?.contains(element))).map((element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return [x, y, width, height].join();
    }).join(' ');
  };
  if (!document.querySelector('main')) return 'there is no main part';
  await frames(2);
  if ([...document.querySelectorAll('[role=status], .sr-only')].some((element) => element.textContent.trim() === 'Loading')) return 'it says Loading';
  if (document.fonts.status !== 'loaded') return 'a font is loading';
  // Chrome loads a lazy picture only when it comes near the window, and never behind a closed line.
  const isNear = (image) => image.loading !== 'lazy' || (image.checkVisibility() && image.getBoundingClientRect().top < innerHeight && image.getBoundingClientRect().bottom > 0);
  if ([...document.images].some((image) => !image.complete && isNear(image))) return 'a picture is loading';
  if (document.getAnimations().some((one) => one.playState === 'running' && !isEndless(one))) return 'something is still moving';
  const before = boxes();
  await frames(3);
  return boxes() === before ? '' : 'something changed its place';
}

/** Loads pages anew and waits until each one is ready: everything has arrived and nothing moves. A fixed wait is too long for most pages and too short for a slow one. */
function openerOf(page) {
  const open = new Set();
  let begun = 0;
  page.on('request', (request) => {
    begun++;
    open.add(request);
  });
  for (const end of ['requestfinished', 'requestfailed']) page.on(end, (request) => open.delete(request));

  async function ready() {
    const until = Date.now() + READY_WITHIN_MS;
    let why = '';
    while (Date.now() < until) {
      const before = begun;
      why = open.size ? `it waits for ${[...open].map((request) => request.url()).join(', ')}` : await page.evaluate(unsettled);
      if (!why && !open.size && begun === before) return;
      await page.waitForTimeout(ASK_AGAIN_MS);
    }
    throw new Error(`${page.url()} was not ready after ${READY_WITHIN_MS / 1000} s: ${why || 'it keeps asking for more'}`);
  }
  return async (url) => {
    // Nothing of the last page is left, also not a request that never got its answer.
    await page.goto('about:blank');
    open.clear();
    await page.goto(url);
    await ready();
  };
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
  const load = openerOf(page);
  const go = (hash) => load(`${base}/${hash}`);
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
  const load = openerOf(page);
  const go = (hash) => load(`${away}/${hash}`);
  return Object.assign(page, { go });
}

export const eachSize = (demo, sizes, work) =>
  Promise.all(Object.entries(sizes).map(async ([name, viewport]) => {
    const page = await openPage(demo, viewport);
    await work(page, name);
    if (page.errors.length) console.log(name, 'errors', [...new Set(page.errors)]);
    await page.context().close();
  }));
