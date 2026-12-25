import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openDemo, openPage } from './demo/browser.mjs';

/** Opens a running demo in Chrome and checks what the specification asks of a slice: `node scripts/check-ui.mjs 5 [port]`. Without a number it runs all of them. */
const WEB = join(import.meta.dirname, '../src/web');
const PHONE = { width: 390, height: 844 };
const SHORT = { width: 390, height: 660 };
const MIDDLE = { width: 820, height: 1180 };
const DESK = { width: 1280, height: 800 };
const WIDE = { width: 1440, height: 900 };
const EVERY_PAGE = ['', '#/list', '#/board', '#/graph', '#/agents', '#/teams', '#/lessons', ...Array.from({ length: 13 }, (_, i) => `#/task/${i + 1}`)];
const FINGER = 44;

const failures = [];
const check = (ok, what) => {
  if (!ok) failures.push(what);
};

const sizeName = ({ width, height }) => `${width}x${height}`;
/** Everything you can press that is smaller than a finger. A link inside a sentence may be small. */
const smallTargets = (page) =>
  page.evaluate((finger) =>
    [...document.querySelectorAll('a, button, summary, input, select, textarea, [role=radio]')].flatMap((element) => {
      const { width, height } = element.getBoundingClientRect();
      if (!width || !height || element.closest('.sr-only, [inert], .react-flow')) return [];
      // The whole row or card is the target of its link.
      const after = getComputedStyle(element, '::after');
      if (after.position === 'absolute' && after.content !== 'none' && after.inset === '0px') return [];
      const inSentence = getComputedStyle(element).display === 'inline' && element.closest('p, dd, li');
      return inSentence || Math.min(width, height) >= finger - 0.5 ? [] : [`${element.getAttribute('aria-label') ?? element.textContent.trim().slice(0, 40)} ${Math.round(width)}x${Math.round(height)}`];
    }), FINGER);

/** Asked on every page and size, whatever the slice. */
async function everyPage(demo) {
  await Promise.all([PHONE, MIDDLE, DESK, WIDE].map(async (size) => {
    const page = await openPage(demo, size);
    for (const hash of EVERY_PAGE) {
      await page.go(hash);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      check(over <= 0, `${sizeName(size)} ${hash} scrolls sideways by ${over}`);
      const thin = await page.evaluate(() => {
        const found = new Set();
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const parent = walker.currentNode.parentElement;
          if (!walker.currentNode.data.trim() || parent.closest('option')) continue;
          const { fontSize, fontWeight, fontFamily } = getComputedStyle(parent);
          if (fontFamily.includes('Anakotmai') && parseFloat(fontSize) < 16 && Number(fontWeight) < 500) found.add(walker.currentNode.data.trim().slice(0, 40));
        }
        return [...found];
      });
      check(!thin.length, `${sizeName(size)} ${hash} has thin small text: ${thin.join(' | ')}`);
    }
    check(!page.errors.length, `${sizeName(size)} errors: ${[...new Set(page.errors)].join(' | ')}`);
    await page.context().close();
  }));
}

// Slice 1: the theme.
const filesIn = (folder) => readdirSync(folder, { recursive: true, withFileTypes: true }).filter((one) => one.isFile() && one.name.endsWith('.tsx')).map((one) => join(one.parentPath, one.name));

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(one, other) {
  const [light, dark] = [luminance(one), luminance(other)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}
const GROUNDS = ['header', 'well', 'page', 'quiet', 'panel', 'raised', 'lift', 'secondary'];
/** The text colours that each ground may carry. */
const ALLOWED = { text: GROUNDS, soft: GROUNDS.slice(0, -1), dim: ['header', 'well', 'page'], amber: GROUNDS, red: GROUNDS.slice(0, -1), primary: GROUNDS };

async function theme(demo) {
  for (const file of filesIn(WEB)) {
    const text = readFileSync(file, 'utf8');
    if (!/[\\/](board|graph)[\\/]/.test(file)) check(!/\b(text|leading)-\[\d/.test(text), `${file} sets its own text size`);
    check(!/transition-all|shadow-card/.test(text), `${file} uses transition-all or shadow-card`);
  }
  const css = readFileSync(join(WEB, 'theme.css'), 'utf8');
  const colour = (name) => new RegExp(`--color-${name}: (#[0-9a-f]{6})`).exec(css)[1];
  for (const [name, grounds] of Object.entries(ALLOWED)) {
    for (const ground of grounds) check(contrast(colour(name), colour(ground)) >= 4.5, `${name} on ${ground} has too little contrast`);
  }
  for (const ground of ['primary', 'amber', 'red']) check(contrast(colour('primary-foreground'), colour(ground)) >= 4.5, `dark text on ${ground} has too little contrast`);
  const page = await openPage(demo, PHONE);
  for (const hash of ['#/task/7', '#/task/6', '#/teams']) {
    await page.go(hash);
    const small = await page.evaluate(() => [...document.querySelectorAll('input, textarea, select')].filter((field) => parseFloat(getComputedStyle(field).fontSize) < 16).length);
    check(!small, `${hash} has ${small} fields below 16 px, and an iPhone zooms into them`);
  }
  await page.context().close();
}

// Slice 2: the shell.
async function shell(demo) {
  const phone = await openPage(demo, PHONE);
  for (const hash of ['', '#/board', '#/graph', '#/agents', '#/teams', '#/lessons', '#/task/8']) {
    await phone.go(hash);
    const tabs = await phone.locator('[data-bar=tab] a').evaluateAll((all) => all.map((tab) => tab.getBoundingClientRect()).map(({ width, height, bottom }) => ({ width, height, bottom })));
    check(tabs.length === 4 && tabs.every(({ width, height, bottom }) => Math.min(width, height) >= FINGER && Math.round(bottom) === PHONE.height), `${hash} on a phone has no 4 tabs at the bottom: ${JSON.stringify(tabs)}`);
    check(!(await phone.getByRole('link', { name: 'lgtm', exact: true }).isVisible()), `${hash} on a phone has the name of the app in it`);
    if (hash === '#/board' || hash === '#/graph') check(!(await phone.locator('.react-flow').count()), `${hash} on a phone is not Home`);
  }
  await phone.go('#/graph/6');
  check(phone.url().endsWith('#/task/6'), 'On a phone a link to a task in Order does not open the task');
  await phone.route('**/api/**', (route) => route.abort());
  await phone.getByText('lgtm is not running.').first().waitFor({ timeout: 10_000 });
  await phone.context().close();

  const wide = await openPage(demo, WIDE);
  await wide.go('');
  check(!(await wide.getByRole('button', { name: 'More', exact: true }).count()), 'The menu More is still there');
  check((await wide.getByRole('navigation', { name: 'Pages' }).getByRole('link').count()) === 4, 'The header has no 4 pages');
  await wide.getByRole('button', { name: 'View' }).click();
  await wide.getByRole('menuitemcheckbox', { name: 'Show as list' }).click();
  check(wide.url().endsWith('#/list') && !(await wide.locator('.react-flow').count()), 'Show as list does not show the list');
  await wide.context().close();
}

/** The rows and the card that show open work, each with what its picture draws. */
async function openAll(page) {
  await page.evaluate(() => document.querySelectorAll('details').forEach((fold) => (fold.open = true)));
  const more = page.getByRole('button', { name: /^Show \d+ more$/ });
  if (await more.count()) await more.click();
}

// Slice 3: pictures of work.
async function pictures(demo) {
  const phone = await openPage(demo, PHONE);
  await phone.go('');
  await openAll(phone);
  const empty = await phone.locator('[data-picture]').evaluateAll((all) => all.filter((one) => !(one instanceof HTMLImageElement) && !one.querySelector('[data-step-block], svg')).length);
  check(!empty, `${empty} pictures of work are empty`);
  const linked = await phone.locator('main a[href^="#/task/"]').evaluateAll((all) => all.map((link) => [link.hash, !!link.closest('li, article')?.querySelector('[data-picture]')]));
  check(linked.length === 13 && linked.every(([, drawn]) => drawn), `Not every task has a picture: ${JSON.stringify(linked)}`);
  await phone.context().close();
}

// Slice 4: Home.
const CARD = '[data-now-card]';
async function home(demo) {
  for (const size of [PHONE, SHORT]) {
    const phone = await openPage(demo, size);
    await phone.go('');
    check(/^\d+ needs? you$/.test(await phone.getByRole('heading', { level: 1 }).textContent()), 'Home does not begin with how many need you');
    check((await phone.locator(CARD).count()) === 1, 'Home has not one card');
    const button = await phone.locator(`${CARD} a`).boundingBox();
    const tab = await phone.locator('[data-bar=tab]').boundingBox();
    check(button && button.y + button.height <= tab.y, `${sizeName(size)} the button of the card is under the tab bar`);
    await openAll(phone);
    const small = await smallTargets(phone);
    check(!small.length, `${sizeName(size)} Home has small targets: ${small.join(' | ')}`);
    await phone.locator('main button[aria-haspopup=dialog]').first().click();
    await phone.getByRole('dialog').getByText('It said').waitFor();
    await phone.keyboard.press('Escape');
    check(!(await phone.getByRole('dialog').count()), 'Escape does not close what a chat said');
    await phone.context().close();
  }

  // New work must not move what is under your finger.
  const phone = await openPage(demo, PHONE);
  const change = await phone.answer('/api/tasks', (all) => all.filter(({ id }) => id !== 6));
  await phone.go('');
  const where = () => phone.locator(`${CARD}, main li`).evaluateAll((all) => all.map((one) => `${one.querySelector('a, button').textContent} ${Math.round(one.getBoundingClientRect().y)}`).join());
  const before = await where();
  change((all) => all);
  await phone.getByRole('button', { name: '1 new' }).waitFor({ timeout: 10_000 });
  check((await where()) === before, 'New work moves the rows');
  await phone.getByRole('button', { name: '1 new' }).click();
  await phone.locator(CARD).getByRole('heading', { name: 'Import the scores from the old site' }).waitFor();
  await phone.context().close();
}

const SLICES = { 1: theme, 2: shell, 3: pictures, 4: home };

const [slice, port = '4543'] = process.argv.slice(2);
const demo = await openDemo(Number(port));
for (const one of slice ? [slice] : Object.keys(SLICES)) await SLICES[one](demo);
await everyPage(demo);
await demo.close();
for (const failure of failures) console.log(`FAILED ${failure}`);
console.log(failures.length ? `${failures.length} checks failed` : 'All checks passed');
process.exitCode = failures.length ? 1 : 0;
