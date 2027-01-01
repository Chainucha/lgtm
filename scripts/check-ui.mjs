import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { freePort } from '../src/checks/pictures.ts';
import { openDemo, openElsewhere, openPage } from './demo/browser.mjs';
import { clearLeftDemos, startDemo, stopDemo } from './demo/demo.ts';
import { viewMessage } from '../src/core/message.ts';

/**
 * Opens a demo in Chrome and checks what the specification asks of a slice: `node scripts/check-ui.mjs 5`, or `5,12` for two.
 * Without a number it runs all of them, and `pages` opens every page. It starts a demo of its own and stops it again.
 * Name the port of one that runs already to use that: `node scripts/check-ui.mjs 5 4543`.
 */
const WEB = join(import.meta.dirname, '../src/web');
/** The narrowest phone, and a page made four times as large on a computer. */
const THIN = { width: 320, height: 640 };
const PHONE = { width: 390, height: 844 };
const SHORT = { width: 390, height: 660 };
const MIDDLE = { width: 820, height: 1180 };
/** Here the sidebar is only icons. */
const NARROW = { width: 1100, height: 800 };
const DESK = { width: 1280, height: 800 };
const WIDE = { width: 1440, height: 900 };
const EVERY_PAGE = ['', '#/list', '#/board', '#/graph', '#/queue', '#/agents', '#/teams', '#/lessons', '#/statistics', '#/settings', '#/settings/shop', '#/database', ...Array.from({ length: 27 }, (_, i) => `#/task/${i + 1}`), '#/contest/23', ...[2, 5, 7, 9, 13, 16, 17].map((id) => `#/task/${id}/parts`)];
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
      if (!width || !height || element.closest('.sr-only, [inert], .react-flow, input[aria-hidden]')) return [];
      // The whole row or card is the target of its link.
      const after = getComputedStyle(element, '::after');
      if (after.position === 'absolute' && after.content !== 'none' && after.inset === '0px') return [];
      const inSentence = getComputedStyle(element).display === 'inline' && element.closest('p, dd, li');
      return inSentence || Math.min(width, height) >= finger - 0.5 ? [] : [`${element.getAttribute('aria-label') ?? element.textContent.trim().slice(0, 40)} ${Math.round(width)}x${Math.round(height)}`];
    }), FINGER);

/** What is wrong with the way to Settings, or ''. It is one press away on every page, however much work there is. Only a bar with something to do takes the place of the tabs, and a sheet lies over them until you close it. */
async function wayToSettings(page) {
  if (await page.locator('[data-bar=action], dialog[open]').count()) return '';
  const link = page.getByRole('link', { name: 'Settings', exact: true });
  if ((await link.count()) !== 1) return `there are ${await link.count()} links`;
  return link.evaluate((one) => {
    const { left, top, right, bottom } = one.getBoundingClientRect();
    if (left < 0 || top < 0 || right > innerWidth || bottom > innerHeight) return `it stands at ${[left, top, right, bottom].map(Math.round)}`;
    if (Math.min(right - left, bottom - top) < 24) return 'it is smaller than 24 px';
    if (!one.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2))) return 'something covers it';
    const isHere = location.hash.startsWith('#/settings');
    return (one.getAttribute('aria-current') === 'page') === isHere ? '' : `its aria-current is ${one.getAttribute('aria-current')}`;
  });
}

/** Asked on every page and size. */
async function everyPage(demo) {
  // The server works long on the answer about a task, and it is the same at every size.
  const tasks = new Map();
  const ask = async (path) => {
    // Only Chrome knows the name of the page.
    const got = await fetch(`http://127.0.0.1:${new URL(demo.base).port}${path}`, { headers: { authorization: `Bearer ${demo.token}` } });
    return { status: got.status, contentType: got.headers.get('content-type') ?? 'text/plain', body: await got.text() };
  };
  const taskOnce = async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (!tasks.has(path)) tasks.set(path, ask(path));
    await tasks.get(path).then((answer) => route.fulfill(answer), () => route.abort());
  };
  await Promise.all([PHONE, MIDDLE, NARROW, DESK, WIDE].map(async (size) => {
    const page = await openPage(demo, size);
    await page.route(/\/api\/tasks\/\d+$/, taskOnce);
    for (const hash of EVERY_PAGE) {
      await page.go(hash);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      check(over <= 0, `${sizeName(size)} ${hash} scrolls sideways by ${over}`);
      const way = await wayToSettings(page);
      check(!way, `${sizeName(size)} ${hash} has no way to Settings: ${way}`);
      if (size.width < 1024) continue;
      // The list of work is longer than this window.
      await page.setViewportSize({ ...size, height: 400 });
      const lowWay = await wayToSettings(page);
      check(!lowWay, `${size.width}x400 ${hash} has no way to Settings: ${lowWay}`);
      await page.setViewportSize(size);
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
const GROUNDS = ['header', 'well', 'page', 'quiet', 'panel', 'raised', 'lift', 'frame', 'frame-lift', 'secondary'];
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
  for (const hash of ['#/task/7', '#/task/6', '#/teams', '#/settings', '#/settings/shop']) {
    await page.go(hash);
    const small = await page.evaluate(() => [...document.querySelectorAll('input, textarea, select')].filter((field) => parseFloat(getComputedStyle(field).fontSize) < 16).length);
    check(!small, `${hash} has ${small} fields below 16 px, and an iPhone zooms into them`);
  }
  await page.context().close();
}

// Slice 2: the shell.
async function shell(demo) {
  const phone = await openPage(demo, PHONE);
  for (const hash of ['', '#/board', '#/graph', '#/queue', '#/agents', '#/teams', '#/lessons', '#/statistics', '#/settings', '#/settings/shop', '#/database', '#/task/8']) {
    await phone.go(hash);
    const tabs = await phone.locator('[data-bar=tab] a').evaluateAll((all) => all.map((tab) => tab.getBoundingClientRect()).map(({ width, height, bottom }) => ({ width, height, bottom })));
    check(tabs.length === 6 && tabs.every(({ width, height, bottom }) => Math.min(width, height) >= FINGER && Math.round(bottom) === PHONE.height), `${hash} on a phone has no 6 tabs at the bottom: ${JSON.stringify(tabs)}`);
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
  check((await wide.getByRole('navigation', { name: 'Pages' }).getByRole('link').count()) === 6, 'The sidebar has no 6 pages above your work');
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
  const linked = await phone.locator('main :is(a[href^="#/task/"], a[href^="#/contest/"])').evaluateAll((all) => all.map((link) => [link.hash, !!link.closest('li, article')?.querySelector('[data-picture]')]));
  check(linked.length === 23 && linked.every(([, drawn]) => drawn), `Not every task has a picture: ${JSON.stringify(linked)}`);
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

// Slice 5: the walk through a review. No press reaches the demo, so its work stays as it is.
const STOPS = { 4: 3, 5: 5, 12: 1, 13: 5 };
/** Tests and "No proof" begin here or higher. Above a picture stand what you asked and what lgtm says about it, so there it counts how much of the picture you see. */
const HIGHEST = 364;
const IN_SIGHT = 200;
/** With the bars of Safari, when all the words above a picture take two lines. */
const IN_SIGHT_SHORT = 100;
/** The first proof of a stop, or null. `shown` is how much of it stands above the bar or the end of the window. */
const firstProof = (page) =>
  page.evaluate(() => {
    const proof = document.querySelector('[data-proof]');
    if (!proof) return null;
    const { top } = proof.getBoundingClientRect();
    const bar = document.querySelector('[data-bar=action]').getBoundingClientRect();
    const end = bar.left < innerWidth / 2 ? bar.top : innerHeight;
    return { top: Math.round(top), shown: Math.round(end - top), hasWords: !!document.querySelector('[data-says]') };
  });
const bar = (page) => page.locator('[data-bar=action]');
async function sentBy(page) {
  const sent = [];
  await page.route(/\/api\/tasks\/\d+\/.+/, (route) => {
    if (route.request().method() === 'GET') return route.continue();
    sent.push(`${new URL(route.request().url()).pathname} ${route.request().postData()}`);
    return route.fulfill({ status: 200, body: '{}' });
  });
  return sent;
}

async function walk(demo) {
  for (const size of [PHONE, SHORT, MIDDLE]) {
    const page = await openPage(demo, size);
    const sent = await sentBy(page);
    for (const [task, stops] of Object.entries(STOPS)) {
      await page.go(`#/task/${task}`);
      if (stops > 1) check((await page.getByRole('button', { name: new RegExp(`^Stop 1 of ${stops}\\.`) }).count()) === 1, `Task ${task} has not ${stops} stops`);
      for (let at = 1; at <= stops; at++) {
        const where = `${sizeName(size)} task ${task}, stop ${at}`;
        const seen = await firstProof(page);
        const isYes = at > 1 && at === stops;
        const isHigh = seen && (seen.hasWords || seen.top <= (size === MIDDLE ? HIGHEST + 56 : HIGHEST));
        check(isYes || (isHigh && seen.shown >= (seen.hasWords && size === SHORT ? IN_SIGHT_SHORT : IN_SIGHT)), `${where}: the proof is at ${JSON.stringify(seen)}`);
        if (seen) console.log(`${where}: proof at ${seen.top}`);
        if (size !== MIDDLE) {
          const small = await smallTargets(page);
          check(!small.length, `${where} has small targets: ${small.join(' | ')}`);
        }
        const next = bar(page).getByRole('button', { name: /^Next/ });
        if (!(await next.count())) break;
        await page.waitForTimeout(850);
        // The second press of a double click must not count for the stop that has just come.
        const before = await page.locator('[data-stop]').getAttribute('data-stop');
        await next.dblclick();
        await page.waitForTimeout(100);
        const now = await page.getByRole('button', { name: /^Stop \d/ }).getAttribute('aria-label');
        check(now.startsWith(`Stop ${at + 1} `), `${where}: a double click went from ${before} to ${now}`);
      }
      check(!(await page.locator('[data-bar=tab]').isVisible()), `${sizeName(size)} task ${task} has two bars`);
    }
    check(sent.every((one) => one.includes('/looks ')), `${sizeName(size)}: going on sent more than looks: ${sent.join(' | ')}`);
    await page.context().close();
  }

  // A yes waits for all stops before it, and a high-risk part has its own.
  const page = await openPage(demo, PHONE);
  const sent = await sentBy(page);
  const jump = async (block) => {
    await page.getByRole('button', { name: /^Stop \d/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: block }).click();
    await page.waitForTimeout(850);
  };
  await page.go('#/task/5');
  await jump('Everything else');
  check(!(await bar(page).getByRole('button', { name: /^Approve/ }).count()) && (await bar(page).getByRole('button', { name: 'Look at 4 more first' }).count()) === 1, 'The yes does not wait for the stops before it');
  await page.go('#/task/12');
  await page.waitForTimeout(850);
  await bar(page).getByRole('button', { name: 'Approve and merge' }).dblclick();
  await page.waitForTimeout(300);
  check(sent.filter((one) => one.includes('/approve ')).length === 1, 'A double click says yes twice');

  // What you type is kept, and takes the place of the yes.
  await page.go('#/task/12');
  await page.waitForTimeout(850);
  await bar(page).getByRole('button', { name: 'Ask for a change' }).click();
  await page.getByRole('dialog').getByRole('textbox').fill('Larger still');
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  check((await bar(page).getByRole('button', { name: 'Send this change' }).count()) === 1 && !(await bar(page).getByRole('button', { name: /^Approve/ }).count()), 'With a change to send there is still a yes');
  await page.context().close();
}

// Slice 6: the yes. The server is made up here, so it can be slow, and no yes reaches the demo.
const AWAKE = 850;
const isFor = (what) => (one) => one.includes(what);
/** Task 5 with two high-risk parts and all its proof looked at. A yes takes `slow` ms. */
async function twoRisks(page, slow) {
  const seen = (review) => ({
    ...review,
    decisions: review.decisions.map((one) => ({ ...one, looked: true })),
    parts: review.parts.map((part, i) => ({ ...part, risk: i < 2 ? 'high' : 'low', approved: approved.has(part.id) })),
  });
  const approved = new Set();
  await page.answer('/api/tasks/5', seen);
  const sent = [];
  await page.route('**/api/tasks/5/approve', async (route) => {
    const { parts } = route.request().postDataJSON();
    sent.push(parts.join());
    await new Promise((done) => setTimeout(done, slow));
    for (const part of parts) approved.add(part);
    await route.fulfill({ status: 200, body: '{}' });
  });
  await page.go('#/task/5');
  return sent;
}

async function theYes(demo) {
  const page = await openPage(demo, PHONE);
  const sent = await twoRisks(page, 1200);
  const stopAt = () => page.locator('[data-stop]').getAttribute('data-stop');
  const approve = bar(page).getByRole('button', { name: /^Approve/ });
  check((await stopAt()) === 'part p1', `With all proof seen the walk does not begin at the first high-risk part, but at ${await stopAt()}`);
  check((await page.locator('[data-proof]').first().locator('> li').count()) === 2 && !(await page.getByText('lgtm does not know').count()), 'A part that names its decisions does not show their proof');
  await page.waitForTimeout(AWAKE);
  await approve.dblclick();
  for (let i = 0; i < 4; i++) await approve.click({ timeout: 200 }).catch(() => {});
  check(sent.join(' ') === 'p1', `A double click, and more while the server is slow, approved ${sent.join(' ')}`);
  await page.locator('[data-stop="part p2"]').waitFor();
  const onHeading = () => page.evaluate(() => document.activeElement?.tagName === 'H2');
  check(await onHeading(), 'After a yes the focus is not on the next heading');
  await approve.dblclick();
  check(sent.join(' ') === 'p1', `A press right after the next part came approved ${sent.join(' ')}`);
  await page.waitForTimeout(AWAKE);
  await page.locator('[data-stop] h2').focus();
  for (const key of ['j', 'k', 'y', 'a', 'Enter', ' ']) await page.keyboard.press(key);
  check(sent.join(' ') === 'p1', `A key approved ${sent.join(' ')}`);
  await approve.focus();
  for (let i = 0; i < 6; i++) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  check(sent.join(' ') === 'p1 p2', `Holding Enter approved ${sent.join(' ')}`);
  await page.locator('[data-stop=yes]').waitFor();
  check((await page.getByRole('status').allTextContents()).some(isFor('Approved: ')), 'Nobody who hears the page knows what was approved');
  await page.waitForTimeout(AWAKE);
  await approve.click();
  await page.waitForTimeout(100);
  check(sent.join(' ') === 'p1 p2 p3,p4', `The last yes approved ${sent.join(' ')}`);
  await page.context().close();

  // A risky change that nobody planned comes after the planned parts, with its code, and has a yes of its own.
  const risky = await openPage(demo, PHONE);
  const yeses = await sentBy(risky);
  await risky.answer('/api/tasks/5', (review) => ({
    ...review,
    decisions: review.decisions.map((one) => ({ ...one, looked: true })),
    parts: review.parts.map((part) => ({ ...part, approved: part.risk === 'high' })),
    found: [{ id: 'found: Sign-in', name: 'Sign-in', risk: 'high', changesDatabase: false, files: review.files.filter(({ path }) => path === 'src/history.js'), approved: false }],
  }));
  await risky.go('#/task/5');
  check((await risky.locator('[data-stop]').getAttribute('data-stop')) === 'part found: Sign-in', 'A risky change that nobody planned has no stop of its own');
  check((await risky.locator('[data-proof] details').count()) === 1 && (await risky.locator('[data-proof]').getByText('genre_history').first().isVisible()), 'A risky change does not show its code, and only that');
  await risky.waitForTimeout(AWAKE);
  await bar(risky).getByRole('button', { name: 'Approve this part: Sign-in' }).click();
  await risky.waitForTimeout(200);
  check(yeses.filter(isFor('/approve ')).length === 1 && yeses.some(isFor('"parts":["found: Sign-in"]')), `The yes to a risky change sent ${yeses.join(' | ')}`);
  await risky.context().close();

  // New proof under your finger needs a look first.
  const small = await openPage(demo, PHONE);
  const said = await sentBy(small);
  const change = await small.answer('/api/tasks/12', (review) => review);
  await small.go('#/task/12');
  await small.waitForTimeout(AWAKE);
  change((review) => ({ ...review, version: 'new', decisions: review.decisions.map((one) => ({ ...one, look: 'new', decision: { ...one.decision, text: 'Another decision' } })) }));
  await small.evaluate(() => window.dispatchEvent(new Event('focus')));
  await small.getByText('Another decision').waitFor();
  await bar(small).getByRole('button', { name: 'Approve and merge' }).click();
  check(!said.some(isFor('/approve ')), 'A press on proof that changed a moment ago says yes');

  // Unsaved work was in the way, and it goes just as you press "Look again". The yes takes that place.
  change((review) => ({ ...review, mergeTrouble: { into: 'main', clash: [], unsaved: ['src/list.ts'], folder: 'C:/shop' } }));
  await small.go('#/task/12');
  await bar(small).getByRole('button', { name: 'Look again' }).waitFor();
  await small.waitForTimeout(AWAKE);
  change((review) => ({ ...review, mergeTrouble: null }));
  await small.evaluate(() => window.dispatchEvent(new Event('focus')));
  await bar(small).getByRole('button', { name: 'Approve and merge' }).click();
  check(!said.some(isFor('/approve ')), 'A tap on "Look again" says yes when the trouble goes at that moment');

  // What stops the merge takes the green button.
  change((review) => ({ ...review, mergeTrouble: { into: 'main', clash: ['src/list.ts'], unsaved: [], folder: 'C:/shop' } }));
  await small.go('#/task/12');
  await small.waitForTimeout(AWAKE);
  check((await bar(small).getByRole('button', { name: 'Approve anyway' }).getAttribute('data-variant')) === 'outline', 'With a clash the yes is still the green button');
  await small.getByRole('button', { name: 'This would not merge' }).click();
  check(await small.getByRole('dialog').getByText('src/list.ts').isVisible(), 'A clash does not name its files');
  await small.keyboard.press('Escape');
  await bar(small).getByRole('button', { name: 'Ask to solve it' }).click();
  await small.waitForTimeout(200);
  check(said.some((one) => one.includes('/comments ') && one.includes('These files clash: src/list.ts.')), 'The green button does not ask to solve the clash');
  change((review) => ({ ...review, comments: [{ id: 1, at: 1, decision: null, text: 'Larger', sent: false }] }));
  await small.go('#/task/12');
  check(!(await bar(small).getByRole('button', { name: /^Approve/ }).count()) && (await bar(small).getByRole('button', { name: 'Send this change' }).count()) === 1, 'A change that waits does not take the place of the yes');
  check(!small.errors.length, `Slice 6 errors: ${small.errors.join(' | ')}`);
  await small.context().close();
}

/** The time of each step, in the sheet that shows all steps. */
async function stepTimes(demo) {
  for (const size of [PHONE, WIDE]) {
    const page = await openPage(demo, size);
    const name = sizeName(size);
    for (const [hash, rows, yours] of [['#/task/1', ['Plan', 'Do', 'Check', 'You check', 'Code review', 'Test together'], 'You check'], ['#/task/6', ['Plan', 'Do', 'Check'], 'Check']]) {
      await page.go(hash);
      await page.getByRole('button', { name: /Show all steps$/ }).filter({ visible: true }).first().click();
      const part = page.getByRole('dialog').locator('section', { has: page.getByRole('heading', { name: 'Time per step' }) });
      await part.scrollIntoViewIfNeeded();
      const shown = await part.getByRole('listitem').evaluateAll((all) => all.map((row) => ({ step: row.firstElementChild.textContent, says: row.querySelector('p').textContent, out: row.scrollWidth > row.clientWidth })));
      check(shown.map(({ step }) => step).join() === rows.join(), `${name} ${hash} has the times of other steps: ${JSON.stringify(shown)}`);
      check(/you \d/.test(shown.find(({ step }) => step === yours)?.says ?? ''), `${name} ${hash} does not say how long ${yours} waited for you`);
      check(/agent \d/.test(shown.find(({ step }) => step === 'Do')?.says ?? '') && /checks \d/.test(shown.find(({ step }) => step === 'Check')?.says ?? ''), `${name} ${hash} does not tell the agent from the checks`);
      check(!shown.some(({ out }) => out), `${name} ${hash} has a time that is cut off`);
    }
    await page.context().close();
  }
}

// Slice 7: a question, a task that stopped, and how the others stand.
async function states(demo) {
  await stepTimes(demo);
  const page = await openPage(demo, PHONE);
  const sent = [];
  // How far the message about the answer got, in lgtm's own words.
  let message = {};
  const says = (more) => viewMessage({ id: 7, chat: { id: 'abc-123', pid: 1 }, message: { subject: '', body: '', at: 1, ...more } });
  await page.route('**/api/tasks/7/answer', async (route) => {
    sent.push(route.request().postDataJSON().text);
    await new Promise((done) => setTimeout(done, 400));
    await route.fulfill({ status: 204 });
  });
  const asks = (review) => (sent.length ? { ...review, question: null, asks: false, alert: message.problem ? 'amber' : 'grey', untold: !!message.problem, message: says(message) } : review);
  const change = await page.answer('/api/tasks/7', asks);
  const button = bar(page).getByRole('button', { name: 'Send answer' });
  await page.go('#/task/7');
  await button.click({ force: true });
  await page.getByRole('radio', { name: 'No prices' }).click();
  await page.waitForTimeout(200);
  check(!sent.length, 'One press on an answer sends it');
  await page.keyboard.press('ArrowUp');
  check(await page.getByRole('radio', { name: 'The last prices, with their time' }).isChecked(), 'The arrow keys do not move between the answers');
  const small = await smallTargets(page);
  check(!small.length, `The question has small targets: ${small.join(' | ')}`);
  await button.dblclick();
  await bar(page).getByText('Saved. lgtm is telling your chat.').waitFor();
  check(sent.join('|') === 'The last prices, with their time', `The answer that went out is ${sent.join('|')}`);
  check(await bar(page).getByRole('link', { name: /^Next: / }).isVisible(), 'After an answer there is no way on');

  const again = () => page.evaluate(() => window.dispatchEvent(new Event('focus')));
  const wentOut = { taken: { by: 'l1', pid: 1, at: 1, times: 1 } };
  const rows = [[wentOut, 'Saved. Your chat gets it when it is free.'], [{ problem: 'closed' }, 'Saved, but your chat is not open. Open it with claude --resume abc-123, and lgtm tells it by itself.'],
    [{ problem: 'unsure' }, "Saved, but lgtm can't tell which chat works on this. Tell the right chat to run lgtm here 7."],
    [{ ...wentOut, problem: 'held' }, 'Saved, but your chat got the message and did not act on it. Type anything in that chat.'],
    [{ problem: 'not listening' }, 'Saved, but your chat is open and does not hear lgtm. Type anything in that chat. If that does not help, run npm run setup in the folder of lgtm, close the window of that chat, and then open the chat again.'], [{ ...wentOut, readAt: 1 }, 'Your chat got your answer.']];
  const line = page.locator('main p[role=status]', { hasText: /Saved|Your chat got/ });
  for (const [now, words] of rows) {
    message = now;
    await again();
    await bar(page).getByText(words).waitFor({ timeout: 5_000 }).catch(() => check(false, `Right after the answer the bar does not say: ${words}`));
    check(!(await line.count()), `Right after the answer it stands on the page twice: ${words}`);
  }
  // Somebody who comes back later has no bar.
  for (const size of [PHONE, DESK]) {
    const back = await openPage(demo, size);
    await back.answer('/api/tasks/7', asks);
    for (const [now, words] of rows) {
      message = now;
      await back.go('#/task/7');
      const there = back.locator('main p[role=status]', { hasText: /Saved|Your chat got/ });
      if (now.readAt) check(!(await there.count()), 'A message that arrived still has a line');
      else check((await there.textContent({ timeout: 5_000 }).catch(() => '')) === words, `${sizeName(size)} the page does not say: ${words}`);
      if (now.problem) check(await back.getByText('Your chat did not read the message yet').first().isVisible(), `${sizeName(size)} "${now.problem}" does not stand out`);
      if (process.env.PICTURES && now.problem) await back.screenshot({ path: join(process.env.PICTURES, `${now.problem.replace(' ', '-')}-${sizeName(size)}.png`) });
      check(await back.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${sizeName(size)} "${words}" is wider than the page`);
    }
    check(!back.errors.length, `Message errors: ${back.errors.join(' | ')}`);
    await back.context().close();
  }

  // Where the bar has other buttons, the page has to say it right away.
  for (const [id, what] of [[6, 'stopped'], [12, 'waits for your check'], [18, 'would fix something first']]) {
    for (const size of [PHONE, DESK]) {
      const other = await openPage(demo, size);
      let isAnswered = false;
      await other.route(`**/api/tasks/${id}/answer`, async (route) => {
        isAnswered = true;
        await route.fulfill({ status: 204 });
      });
      await other.answer(`/api/tasks/${id}`, (review) => (isAnswered ? { ...review, message: says({ problem: 'closed' }) } : { ...review, question: 'Which one?', options: ['This one', 'That one'], asks: true }));
      await other.go(`#/task/${id}`);
      await other.getByRole('radio', { name: 'This one' }).click();
      await bar(other).getByRole('button', { name: 'Send answer' }).click();
      await other.getByText('Saved, but your chat is not open.').waitFor({ timeout: 5_000 }).catch(() => check(false, `${sizeName(size)} a task that ${what} does not say that the answer did not arrive`));
      check((await other.getByText('Saved, but your chat is not open.').count()) === 1, `${sizeName(size)} a task that ${what} says it more than once`);
      await other.context().close();
    }
  }

  // Changes that your chat was not told of never say that they were sent.
  for (const size of [PHONE, DESK]) {
    const asked = await openPage(demo, size);
    let isSent = false;
    let problem;
    await asked.route(/\/api\/tasks\/12\/(comments|changes)$/, async (route) => {
      isSent ||= route.request().url().endsWith('/changes');
      await route.fulfill({ status: 200, body: '{}' });
    });
    const back = (review) => {
      const at = review.steps.findIndex(({ who }) => who === 'main');
      return { ...review, yourTurn: false, state: 'running', alert: problem ? 'amber' : 'grey', untold: !!problem, waitsForChat: true, now: 'Do waits until your chat is free',
        steps: review.steps.map((step, i) => ({ ...step, state: i < at ? 'past' : i === at ? 'now' : 'next' })), message: problem ? { state: 'problem', text: 'Your chat is not open.' } : null };
    };
    await asked.answer('/api/tasks/12', (review) => (isSent ? back(review) : review));
    await asked.go('#/task/12');
    await asked.waitForTimeout(850);
    await bar(asked).getByRole('button', { name: 'Ask for a change' }).click();
    await asked.getByRole('dialog').getByRole('textbox').fill('Larger still');
    await asked.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
    // Long enough on the screen, or the press counts for nothing.
    await asked.waitForTimeout(900);
    await bar(asked).getByRole('button', { name: 'Send this change' }).click();
    await bar(asked).getByText('Saved. Your changes go to your chat.').waitFor({ timeout: 5_000 }).catch(() => check(false, `${sizeName(size)} the bar does not say that your changes are saved`));
    check(await asked.getByText('Your chat gets this step when it is free').first().isVisible(), `${sizeName(size)} a step that your chat did not read yet says that it is at work`);
    problem = 'closed';
    await asked.evaluate(() => window.dispatchEvent(new Event('focus')));
    await bar(asked).getByText('Your chat is not open.').waitFor({ timeout: 5_000 }).catch(() => check(false, `${sizeName(size)} the bar hides that your changes did not arrive`));
    check((await asked.getByText('Your chat is not open.').count()) === 1, `${sizeName(size)} that your changes did not arrive stands there twice`);
    await asked.context().close();
  }

  // lgtm can't bring a chat outside Orca to the front, so the button gives the command that opens it.
  for (const size of [PHONE, DESK]) {
    const outside = await openPage(demo, size);
    await outside.answer('/api/sessions', (all) => ({ ...all, sessions: all.sessions.map((one) => (one.task === 7 ? { ...one, where: 'terminal', open: false } : one)) }));
    const command = 'claude --resume 1b9e4f0c-7a52-4c1e-9d0b-3f6a2c8e5d71';
    await outside.route('**/api/tasks/7/show', (route) =>
      route.fulfill({ contentType: 'application/json', body: JSON.stringify({ command, says: "lgtm can't show this chat. Look for its window. If it is closed, run this in the folder of the project:" }) }));
    await outside.go('#/task/7');
    await outside.getByRole('button', { name: 'Show terminal' }).first().click({ timeout: 5_000 }).catch(() => check(false, `${sizeName(size)} a chat outside Orca has no Show terminal`));
    const note = outside.getByRole('alert').filter({ hasText: "lgtm can't show this chat." });
    await note.getByText(command).waitFor({ timeout: 5_000 }).catch(() => check(false, `${sizeName(size)} Show terminal does not give the command for a chat outside Orca`));
    check(await note.getByRole('button', { name: 'Copy command' }).isVisible(), `${sizeName(size)} the command for a chat outside Orca can not be copied`);
    check(await outside.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${sizeName(size)} the command for a chat outside Orca is wider than the page`);
    check(!outside.errors.length, `Show terminal errors: ${outside.errors.join(' | ')}`);
    if (process.env.PICTURES) await outside.screenshot({ path: join(process.env.PICTURES, `outside-${sizeName(size)}.png`) });
    await outside.context().close();
  }

  sent.length = 0;
  message = { problem: 'closed' };
  await page.go('#/task/7');
  await page.getByRole('radio', { name: 'Something else' }).click();
  await page.getByRole('textbox').fill('An empty page');
  await button.click();
  await bar(page).getByText('Saved, but your chat is not open.').waitFor();
  check(sent.join('|') === 'An empty page', `Your own words went out as ${sent.join('|')}`);

  sent.length = 0;
  await page.go('#/task/7');
  change((review) => ({ ...review, question: null, asks: false }));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.getByText('This question was already answered.').waitFor();
  await page.context().close();

  for (const size of [PHONE, SHORT]) {
    const stopped = await openPage(demo, size);
    const tries = await sentBy(stopped);
    await stopped.go('#/task/6');
    const end = await stopped.getByText('got 19').boundingBox();
    check(end.y + end.height <= (await bar(stopped).boundingBox()).y, `${sizeName(size)} you have to scroll to what failed`);
    await bar(stopped).getByRole('button', { name: 'Add a hint' }).click();
    await stopped.getByRole('dialog').getByRole('textbox').fill('Skip the header');
    await stopped.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
    check(!tries.length, 'A hint starts another try');
    await bar(stopped).getByRole('button', { name: 'Try again with advice' }).dblclick();
    await stopped.waitForTimeout(300);
    check(tries.length === 1 && tries[0].includes('Follow the adviser.') && tries[0].includes('Skip the header'), `Another try sent ${tries.join(' | ')}`);
    await stopped.context().close();
  }

  // What a review found after your yes stops the task before the merge.
  for (const size of [PHONE, SHORT, DESK]) {
    const found = await openPage(demo, size);
    const choices = await sentBy(found);
    await found.go('#/task/18');
    const last = await found.getByText('two players with the same name').boundingBox();
    check(last.y + last.height <= (await bar(found).boundingBox()).y, `${sizeName(size)} you have to scroll to what the review found`);
    check(await found.getByText('Code review passed, but would fix 2 things first').first().isVisible(), `${sizeName(size)} the page does not say that the review passed`);
    const [fix, leave] = ['Fix these first', 'Merge anyway'].map((name) => bar(found).getByRole('button', { name }));
    check(size === DESK || !(await smallTargets(found)).length, `${sizeName(size)} the choice has small targets`);
    // Long enough on the screen, or the press counts for nothing.
    await found.waitForTimeout(900);
    await leave.dblclick();
    await found.waitForTimeout(300);
    check(choices.join() === '/api/tasks/18/remarks {"run":4,"fix":false}', `${sizeName(size)} going on sent ${choices.join(' | ')}`);
    choices.length = 0;
    await found.go('');
    await found.evaluate(() => (location.hash = '#/task/18'));
    await fix.click();
    check(!choices.length, `${sizeName(size)} a press counts before you can have read it`);
    await found.waitForTimeout(900);
    await fix.dblclick();
    await found.waitForTimeout(300);
    check(choices.join() === '/api/tasks/18/remarks {"run":4,"fix":true}', `${sizeName(size)} fixing first sent ${choices.join(' | ')}`);
    await found.context().close();
  }

  // On another device nothing offers what only the computer can do.
  const away = await openElsewhere(demo, PHONE);
  for (const [task, says] of [[6, 'Stopped at Check'], [7, 'Question'], [8, 'Your terminal is at work'], [10, 'Answer it in the terminal on your computer.'], [11, 'Do waits for task 6'], [11, 'Why: reads the list of skipped scores'], [5, '1 of 5']]) {
    await away.go(`#/task/${task}`);
    check(await away.getByText(says).first().isVisible(), `Away from the computer task ${task} does not say "${says}"`);
    check(!(await away.getByRole('button', { name: 'Show terminal' }).count()) && !(await away.locator('a[href*="localhost"]').count()), `Away from the computer task ${task} has a button or link that does nothing there`);
  }
  await away.context().close();
}

// Slice 8: the second look, after you asked for a change.
async function secondLook(demo) {
  const page = await openPage(demo, PHONE);
  const sent = await sentBy(page);
  const change = await page.answer('/api/tasks/5', (review) => ({ ...review, decisions: review.decisions.map((one) => ({ ...one, same: one.decision.id !== 'd1' })) }));
  await page.go('#/task/5');
  const stops = [];
  for (let i = 0; i < 6; i++) {
    stops.push(await page.locator('[data-stop]').getAttribute('data-stop'));
    const next = bar(page).getByRole('button', { name: /^(Next|Look at)/ });
    if (stops.at(-1).startsWith('part')) break;
    const seen = await firstProof(page);
    check((seen.hasWords || seen.top <= HIGHEST) && seen.shown >= IN_SIGHT, `On a second look the proof of ${stops.at(-1)} is at ${JSON.stringify(seen)}`);
    await page.waitForTimeout(AWAKE);
    await next.click();
    await page.waitForTimeout(100);
  }
  check(stops.join(', ') === 'decision d1, same, part p1', `On a second look the stops are ${stops.join(', ')}`);
  check(!sent.some(isFor('/approve ')), 'On a second look something is approved by going on');

  await page.go('#/task/5');
  check(await page.getByRole('radio', { name: 'Last try' }).isVisible(), 'The last try is not named');
  const asked = page.getByRole('button', { name: /^You asked for 1 change/ });
  check(!(await asked.count()) && (await page.locator('[data-stop]').textContent()).includes('Then you saidPut the menu beside the name, not under it'), 'The decision does not say what you asked for last, or it is said twice');
  await page.waitForTimeout(AWAKE);
  await bar(page).getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: 'You asked for 1 change 1 of 5 to look at' }).click();
  check(await page.getByRole('dialog').getByText('Put the menu beside the name, not under it').isVisible(), 'You can not read all of what you asked for');
  await page.keyboard.press('Escape');
  await page.getByText(/^Code, 5 files/).click();
  check(await page.getByRole('radio', { name: 'New, 1 file' }).isChecked() && (await page.locator('details details').count()) === 1, 'The code does not start with what is new');
  await page.getByRole('radio', { name: 'All, 5 files' }).click();
  check((await page.locator('details details').count()) === 5, 'You can not see all of the code on a second look');
  check(!(await smallTargets(page)).length, `The second look has small targets: ${(await smallTargets(page)).join(' | ')}`);

  // Another device goes on where you stopped.
  change((review) => ({ ...review, decisions: review.decisions.map((one) => ({ ...one, same: one.decision.id !== 'd1', looked: true })) }));
  await page.go('#/task/5');
  check((await page.locator('[data-stop]').getAttribute('data-stop')) === 'part p1', 'Another device starts again from the first stop');

  // The page stays open while the work goes on, and then it is your turn again.
  const round = (yourTurn, at) => (review) => ({ ...review, yourTurn, since: { ...review.since, at }, decisions: review.decisions.map((one) => ({ ...one, same: yourTurn && one.decision.id !== 'd1', looked: !yourTurn })) });
  for (const next of [round(false, 1), round(true, 2)]) {
    change(next);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForTimeout(600);
  }
  check((await page.locator('[data-stop]').getAttribute('data-stop')) === 'decision d1', 'A page that stayed open does not start again on a second look');
  await page.context().close();
  const [one, two] = await Promise.all([openPage(demo, PHONE), openPage(demo, DESK)]);
  const looked = (from) => from.evaluate(() => fetch('/api/tasks/12').then((got) => got.json()).then(({ decisions: [first] }) => first));
  const { look } = await looked(one);
  await one.evaluate((seen) => fetch('/api/tasks/12/looks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision: 'd1', look: seen }) }), look);
  check((await looked(two)).looked, 'A second browser does not know what you looked at in the first');
  await two.go('#/task/12');
  check(await bar(two).getByRole('button', { name: 'Approve and merge' }).isVisible(), 'A look on one device takes the yes away on another');
  await Promise.all([one, two].map((each) => each.context().close()));
}

// Slice 9: the review on the desk.
async function reviewDesk(demo) {
  await Promise.all([DESK, WIDE].map(async (size) => {
    const page = await openPage(demo, size);
    const sent = await sentBy(page);
    const stopAt = () => page.locator('[data-stop]').getAttribute('data-stop');
    for (const [task, stops] of Object.entries(STOPS)) {
      await page.go(`#/task/${task}`);
      const where = `${sizeName(size)} task ${task}`;
      const parts = await page.evaluate(() => [...document.querySelectorAll('nav[aria-label="Your work"], main, aside')].filter((part) => part.getBoundingClientRect().width > 200).length);
      check(parts === 3, `${where} has ${parts} parts`);
      const aside = page.getByRole('complementary', { name: 'This task' });
      const title = await aside.getByRole('heading', { level: 1 }).textContent();
      check((await aside.getByText(title, { exact: true }).count()) === 1, `${where} says its title more than once at the right`);
      const highest = await aside.locator('li button').first().evaluate((one) => one.getBoundingClientRect().top);
      check(highest < 300, `${where}: the first decision begins at ${highest}`);
      const seen = [];
      for (let i = 0; i < stops + 3; i++) {
        const proof = await firstProof(page);
        const over = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
        const now = await stopAt();
        if (now !== seen.at(-1)) {
          seen.push(now);
          check(over <= 0 && (!proof || (proof.hasWords ? proof.shown >= size.height / 2 : proof.top <= 220)), `${where}, ${now}: the proof is at ${JSON.stringify(proof)}, and the page scrolls by ${over}`);
          if (proof) console.log(`${where}, ${now}: proof at ${proof.top}`);
        }
        await page.waitForTimeout(AWAKE);
        await page.keyboard.down('j');
        await page.keyboard.down('j');
        await page.keyboard.up('j');
        await page.waitForTimeout(100);
      }
      check(!sent.some(isFor('/approve ')), `${where}: J says yes`);
      check(seen.length === (task === '5' ? 4 : stops), `${where}: J went through ${seen.join(', ')}`);
    }

    await page.go('#/task/5');
    const chosen = () => page.getByRole('radio', { name: 'Now' }).isChecked();
    await page.keyboard.press('ArrowLeft');
    check(!(await chosen()), `${sizeName(size)}: an arrow does not show the last try`);
    await page.waitForTimeout(AWAKE);
    await page.getByRole('tab', { name: /^Code/ }).click();
    await page.keyboard.press('j');
    await page.waitForTimeout(100);
    const second = await stopAt();
    await page.keyboard.press('k');
    await page.waitForTimeout(100);
    check((await stopAt()) === 'decision d1' && second !== 'decision d1', `${sizeName(size)}: K does not go back to the proof before`);
    await page.waitForTimeout(AWAKE);
    await bar(page).getByRole('button', { name: 'Ask for a change' }).click();
    await page.getByRole('dialog').getByRole('textbox').pressSequentially('jjk');
    await page.keyboard.press('Escape');
    check((await stopAt()) === 'decision d1', `${sizeName(size)}: writing moves the review`);

    await page.getByRole('button', { name: 'View' }).click();
    await page.getByRole('menuitemcheckbox', { name: /^Letter keys/ }).click();
    await page.go('#/task/13');
    await page.waitForTimeout(AWAKE);
    const before = await stopAt();
    await page.keyboard.press('j');
    await page.waitForTimeout(100);
    check((await stopAt()) === before, `${sizeName(size)}: J still works after it was turned off`);

    const rail = page.getByRole('navigation', { name: 'Your work' });
    await rail.evaluate((part) => part.scrollTo(0, 60));
    await rail.getByRole('link', { name: /^Home page designs/ }).click();
    await page.locator('[data-stop]').waitFor();
    check((await rail.evaluate((part) => part.scrollTop)) === 60 && (await rail.locator('[aria-current=true]').textContent()).includes('Home page designs'), `${sizeName(size)}: the list at the left jumps or does not mark the open task`);
    await page.getByRole('button', { name: 'Compare side by side' }).click();
    check(await page.getByRole('radio', { name: 'Side by side' }).isChecked(), 'Compare does not open side by side');
    await page.keyboard.press('w');
    check(await page.getByRole('dialog').getByRole('radio', { name: 'Desktop' }).isChecked(), 'W still works after it was turned off');
    check(!page.errors.length, `${sizeName(size)} errors: ${page.errors.join(' | ')}`);
    await page.context().close();
  }));

  // While the work goes on: who does it, and the steps only once.
  const busy = await openPage(demo, WIDE);
  await busy.go('#/task/8');
  const middle = busy.getByRole('region', { name: 'At work' });
  check((await middle.getByText('Your terminal, edits search.js').isVisible()) && (await middle.locator('[data-helper]').count()) === 2, 'A task at work does not show who works and what they do');
  check(!(await busy.getByText('Nothing handed over yet').count()) && (await busy.locator('[data-step-block]').count()) === 7, 'A task at work says that nothing is handed over, or draws its steps twice');
  await busy.go('#/task/9');
  check((await busy.getByRole('region', { name: 'At work' }).getByText('builder, searches the code').isVisible()), 'An agent that lgtm started is not named');
  check(await busy.getByText('Merges into newsletter', { exact: true }).isVisible(), 'The page of a task does not say into which branch it merges');
  const rounds = busy.getByRole('region', { name: 'Rounds' });
  const said = await rounds.textContent();
  const inOrder = ['Round 3 of 5', 'Round 1, Check failed', 'Round 2, Check failed'].map((words) => said.indexOf(words));
  check(inOrder.every((at, i) => at >= 0 && (!i || at > inOrder[i - 1])) && said.split('stops the mail with one click').length === 3, `The page of a loop does not show what failed in each round: ${said}`);
  await rounds.getByText('What it tried, and the advice after it').click();
  check(await rounds.getByText('Let the link carry a key of its own.').isVisible(), 'The round after which the adviser helped does not say what it said');
  await busy.go('#/');
  check(await busy.getByText('Round 3 of 5').first().isVisible(), 'The card of a task in a loop does not say its round');
  check(await busy.getByText('gamerank, into newsletter').first().isVisible(), 'The card of a task for another branch than main does not name that branch');
  // The agent asks, and your terminal started it. The question stands there once.
  await busy.go('#/task/10');
  const asking = busy.getByRole('region', { name: 'At work' });
  check((await asking.getByText('Waits for code-reviewer').isVisible()) && (await asking.getByRole('heading').allTextContents()).join() === 'Your terminal' && (await asking.locator('[data-helper]').count()) === 1, 'An agent that asks you seems to have started itself');
  check((await busy.getByText('May I run npm audit?').count()) === 1, 'What an agent asks you stands there more than once');
  // Another width is no other page. Nothing is saved, because the other checks need task 5 as it is.
  await sentBy(busy);
  await busy.go('#/task/5');
  await busy.waitForTimeout(AWAKE);
  await bar(busy).getByRole('button', { name: /^Next/ }).click();
  const second = await busy.locator('[data-stop]').getAttribute('data-stop');
  for (const width of [820, 1100, WIDE.width]) {
    await busy.setViewportSize({ width, height: WIDE.height });
    await busy.waitForTimeout(200);
    check((await busy.locator('[data-stop]').getAttribute('data-stop')) === second, `At a width of ${width} px the review starts again`);
  }
  await busy.context().close();
  const small = await openPage(demo, PHONE);
  await small.go('#/task/8');
  check((await small.getByRole('region', { name: 'At work' }).getByText('Your terminal, edits search.js').isVisible()) && !(await small.getByText('Nothing handed over yet').count()) && (await small.getByRole('link', { name: /^2 parts/ }).count()) === 1, 'A task at work on a phone does not show who works, or says that nothing is handed over');
  await small.context().close();

  const slow = await openPage(demo, WIDE);
  const sent = await twoRisks(slow, 1200);
  await slow.waitForTimeout(AWAKE);
  await bar(slow).getByRole('button', { name: /^Approve this part/ }).dblclick();
  await slow.keyboard.press('j');
  await slow.keyboard.press('Enter');
  await slow.locator('[data-stop="part p2"]').waitFor();
  check(sent.join(' ') === 'p1', `On the desk a double click approved ${sent.join(' ')}`);
  await slow.context().close();
}

// Slice 10: the pages beside the review.
const SPOT = { x: 1210, y: 730 };
/** The page stands in a frame of 6 px with a line of 1 px. */
const FRAME = 7;
async function board(demo) {
  const page = await openPage(demo, WIDE);
  await byProject(page);
  await page.answer('/api/board', () => ({ places: [{ view: 'project', card: 'task 8', ...SPOT }], notes: [] }));
  await page.go('');
  const list = page.getByRole('navigation', { name: 'Your work' });
  const waiting = await list.locator('[data-needs] li').count();
  check(waiting > 0 && (await list.getByRole('heading').first().textContent()) === `${waiting} need you`, 'The list beside the board does not say what needs you');
  const loudCards = () => page.locator('.react-flow__node-card article').evaluateAll((all) => all.filter((card) => /border-(red|amber)/.test(card.className)).length);
  check((await loudCards()) === 0, 'What needs you is in the list and on the board');
  await page.keyboard.press('n');
  await page.keyboard.press('n');
  check((await list.locator('[data-needs] li').nth(1).locator('a, button').first().evaluate((row) => row === document.activeElement)), 'N does not go from one that needs you to the next');
  const room = await page.locator('.react-flow').boundingBox();
  // Everything open stands in one place, either in the list or on the board.
  const once = async (where) => {
    const tasks = await page.evaluate(() => [...document.querySelectorAll('nav[aria-label="Your work"] a, .react-flow__node-card')].map((one) => (one.dataset.id ?? one.hash.replace(/^#\/(task|contest)\//, 'task '))));
    check(new Set(tasks).size === tasks.length && tasks.filter((one) => one.startsWith('task ')).length === 23, `${where} has these tasks, and not each of them once: ${tasks.sort().join(', ')}`);
  };
  await once('The board');
  check(await page.locator('[data-id="task 8"]').getByText('Edits search.js').isVisible(), 'A card at work does not say what is done right now');
  const boxes = await page.locator('.react-flow__node-lane').evaluateAll((all) => all.map((one) => one.getBoundingClientRect()).map(({ left, right, top, bottom }) => ({ left, right, top, bottom })));
  const filled = Math.max((Math.max(...boxes.map(({ right }) => right)) - Math.min(...boxes.map(({ left }) => left))) / (room.width - 40), (Math.max(...boxes.map(({ bottom }) => bottom)) - Math.min(...boxes.map(({ top }) => top))) / (room.height - 40));
  check(filled > 0.95, `The first look at the board fills only ${Math.round(filled * 100)} % of its room`);
  // Without the list the board is the only place that has them.
  await page.getByRole('button', { name: 'Hide the list' }).click();
  await page.waitForTimeout(500);
  check((await loudCards()) === waiting, `Without the list the board has ${await loudCards()} of the ${waiting} that need you`);
  for (const [key, level] of [['1', 'far'], ['2', 'middle'], ['3', 'close']]) {
    await page.keyboard.press(key);
    await page.waitForTimeout(500);
    const at = await page.locator('[data-id="task 8"]').evaluate((node) => ({ place: node.style.transform, size: `${node.offsetWidth}x${node.offsetHeight}` }));
    check(at.place === `translate(${SPOT.x}px, ${SPOT.y}px)` && at.size === '320x156', `${level}: a card you placed is at ${JSON.stringify(at)}`);
    const cut = await page.locator('.react-flow__node-card article').evaluateAll((all) => all.filter((card) => [card, ...card.querySelectorAll('div')].some((part) => part.scrollHeight > part.clientHeight + 1 || part.scrollWidth > part.clientWidth + 1) || [...card.querySelectorAll('button, p, img, [role=img]')].some((part) => part.getBoundingClientRect().bottom > card.getBoundingClientRect().bottom)).map((card) => card.textContent.slice(0, 40)));
    check(!cut.length, `${level}: the words of a card are cut off: ${cut.join(' | ')}`);
    const drawn = await page.locator('.react-flow__node-card article').evaluateAll((all) => all.filter((card) => /border-(red|amber)/.test(card.className) && !card.querySelector('[data-picture]')).length);
    check(!drawn, `${level}: ${drawn} cards that need you have no picture`);
    // At Far a card has no room for the steps.
    const still = await page.locator('[data-id="task 8"]').getByRole('img', { name: /^Step 2 of \d+, Do$/ }).count();
    check(still === (level === 'far' ? 0 : 1), `${level}: a card at work has ${still} drawings of its steps`);
    // A card is drawn in screen pixels at its level, whatever the zoom is.
    const tiny = await page.locator('.react-flow__node-card article').evaluateAll((all) => [...new Set(all.flatMap((card) => [...card.querySelectorAll('*')]).filter((one) => [...one.childNodes].some((node) => node.nodeType === 3 && node.data.trim())).filter((one) => parseFloat(getComputedStyle(one).fontSize) < 13).map((one) => one.textContent.slice(0, 30)))]);
    check(!tiny.length, `${level}: words on a card are smaller than 13 px: ${tiny.join(' | ')}`);
  }
  await page.go('');
  check((await loudCards()) === waiting, 'The page forgets that you hid the list');
  await page.getByRole('button', { name: 'Show the list' }).click();
  await list.waitFor();
  // The task you read begins to need you.
  const change = await page.answer('/api/tasks', (all) => all);
  await page.go('');
  await page.locator('[data-id="task 8"] button').first().click();
  await page.getByRole('dialog').waitFor();
  change((all) => all.map((task) => (task.id === 8 ? { ...task, alert: 'amber', state: 'your-turn' } : task)));
  await list.getByRole('link', { name: /^Search that forgives/ }).waitFor({ timeout: 10_000 });
  check(await page.getByRole('dialog').isVisible(), 'A card closes while you read it');
  // While you point at the list, a task that begins to need you stays where it is.
  change((all) => all);
  await page.go('#/agents');
  const own = list.getByRole('link', { name: /^Search that forgives/ });
  await own.hover();
  const before = await own.boundingBox();
  change((all) => all.map((task) => (task.id === 8 ? { ...task, alert: 'amber', state: 'your-turn' } : task)));
  await list.getByRole('link', { name: /^Search that forgives.*Ready for you/ }).waitFor({ timeout: 10_000 });
  const after = await own.boundingBox();
  check(before.y === after.y, `The row under the mouse went from ${before.y} to ${after.y}`);
  // On the board the list has no rows for what is at work, so the task gets one at once, below the others.
  const needsYou = (id) => change((all) => all.map((task) => (task.id === id ? { ...task, alert: 'amber', state: 'your-turn' } : task)));
  const counted = (n) => page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: new RegExp(`^Work\\s*${n}`) }).waitFor({ timeout: 10_000 });
  const rows = () => list.locator('[data-needs] a').evaluateAll((all) => all.map((one) => one.hash.replace(/^#\/(task|contest)\//, 'task ')));
  change((all) => all);
  await page.go('');
  await list.getByRole('link').first().hover();
  const rowsBefore = await rows();
  needsYou(8);
  await counted(waiting + 1);
  check((await rows()).join() === [...rowsBefore, 'task 8'].join(), `With the mouse on the list, a task that begins to need you is not at its end: ${(await rows()).join(', ')}`);
  // While you point at the board no card moves, and it lets the task go when you leave.
  change((all) => all);
  await page.go('');
  const places = () => page.locator('.react-flow__node-card').evaluateAll((all) => all.map((one) => `${one.dataset.id} ${one.style.transform}`).sort());
  await page.keyboard.press('0');
  await page.waitForTimeout(600);
  await page.locator('[data-id="task 11"]').hover();
  const placesBefore = await places();
  needsYou(9);
  await counted(waiting + 1);
  await page.waitForTimeout(600);
  const moved = (await places()).filter((one, i) => one !== placesBefore[i]);
  check(!moved.length, `Cards move under the mouse when a task begins to need you: ${moved.join(', ')}`);
  await page.getByRole('link', { name: 'Teams' }).hover();
  await page.locator('[data-id="task 9"]').waitFor({ state: 'detached', timeout: 3_000 }).catch(() => check(false, 'The board keeps a task that is in the list, also after the mouse left'));
  change((all) => all);
  await page.go('#/list');
  check(!(await list.count()), 'The page List has its tasks also at the left');
  await page.context().close();
}

/** More tasks that wait for each other than the demo has. */
const AFTER = { 8: [10], 9: [5], 10: [4, 5], 11: [6], 13: [6, 11] };
/** What changes while a page is open. Nothing may move under the mouse, and each open task has a place. */
async function changes(demo) {
  const page = await openPage(demo, WIDE);
  await byProject(page);
  await sentBy(page);
  const tasks = await page.answer('/api/tasks', (all) => all);
  const chats = await page.answer('/api/sessions', (all) => all);
  const set = (id, to) => tasks((all) => all.map((task) => (task.id === id ? { ...task, ...to } : task)));
  const NEEDS = { alert: 'amber', state: 'your-turn' };
  const WORKS = { alert: 'grey', state: 'running', asks: null };
  const list = page.getByRole('navigation', { name: 'Your work' });
  const card = (id) => page.locator(`.react-flow__node-card[data-id="task ${id}"]`);
  const row = (id) => list.locator(`[data-needs] a[href="#/task/${id}"]`);
  const places = () => page.locator('.react-flow__node-card, .react-flow__node-lane').evaluateAll((all) => Object.fromEntries(all.map((one) => [one.dataset.id, one.style.transform])));
  const still = async (what, change, done) => {
    const before = await places();
    change();
    await done().waitFor({ timeout: 10_000 });
    await page.waitForTimeout(600);
    const after = await places();
    const moved = Object.keys(before).filter((id) => before[id] !== after[id]);
    check(!moved.length, `${what}: these move under the mouse: ${moved.join(', ')}`);
    const spots = Object.values(after);
    check(new Set(spots).size === spots.length, `${what}: two cards are in one place`);
  };
  const settles = async (what) => {
    await page.getByRole('link', { name: 'Teams' }).hover();
    await page.waitForTimeout(600);
    const twice = await page.evaluate(() => {
      const listed = [...document.querySelectorAll('nav[aria-label="Your work"] a')].map((one) => one.hash.replace(/^#\/(task|contest)\//, 'task '));
      return [...document.querySelectorAll('.react-flow__node-card')].map((one) => one.dataset.id).filter((id) => listed.includes(id));
    });
    check(!twice.length, `${what}: also after the mouse left these are in both places: ${twice.join(', ')}`);
  };
  const fresh = async () => {
    tasks((all) => all);
    chats((all) => all);
    await page.mouse.move(5, 5);
    await page.go('');
    await page.keyboard.press('0');
    await page.waitForTimeout(500);
  };

  await fresh();
  await card(8).getByRole('button').first().click();
  await page.getByRole('dialog').getByRole('link').first().click();
  await page.waitForURL(/#\/agents/);
  await page.waitForTimeout(500);
  await page.goBack();
  await card(8).waitFor();
  await page.waitForTimeout(800);
  await still('After the way back', () => set(9, NEEDS), () => row(9));
  await settles('After the way back');

  await fresh();
  await card(11).hover();
  await still('A task goes on working', () => set(15, WORKS), () => card(15));
  await still('A second task goes on working', () => tasks((all) => all.map((task) => ([14, 15].includes(task.id) ? { ...task, ...WORKS } : task))), () => card(14));
  check(await page.getByText('2 new cards below.').isVisible(), 'Nothing says that new cards stand below');
  await settles('A task goes on working');
  check(!(await page.getByText(/new cards? below/).count()), 'The board still says that new cards stand below');

  // Orca goes silent, and its notice makes the board lower.
  await fresh();
  await card(11).hover();
  set(9, NEEDS);
  await row(9).waitFor({ timeout: 10_000 });
  await still('A notice', () => chats((all) => ({ ...all, orcaProblem: { why: 'silent', seenAt: Date.now() - 3_600_000 } })), () => page.getByText(/^Orca does not answer/).first());

  // Another window is in front, and the mouse still rests here.
  await fresh();
  await card(11).hover();
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  set(9, NEEDS);
  await card(9).waitFor({ state: 'detached', timeout: 10_000 }).catch(() => check(false, 'The board waits for a mouse that is in another window'));
  // Now other cards stand under the mouse.
  await page.waitForTimeout(800);
  tasks((all) => all.map((task) => ([9, 16, 17].includes(task.id) ? { ...task, ...NEEDS } : task)));
  await row(16).waitFor({ timeout: 10_000 });
  await page.waitForTimeout(600);
  check(!(await card(16).count()), 'The board waits again for a mouse that is in another window');

  await fresh();
  await page.getByRole('button', { name: 'View' }).click();
  await page.getByRole('menuitemradio', { name: 'Team' }).click();
  await page.waitForTimeout(800);
  await card(11).hover();
  await still('Team', () => set(9, NEEDS), () => row(9));
  await settles('Team');
  await page.getByRole('button', { name: 'View' }).click();
  await page.getByRole('menuitemradio', { name: 'Project' }).click();

  // A sheet that opened from the list closes, and the mouse is somewhere else then.
  await fresh();
  await list.getByRole('button').first().click();
  const sheet = page.getByRole('dialog');
  await sheet.hover();
  await page.keyboard.press('Escape');
  await sheet.waitFor({ state: 'detached' });
  await card(11).hover();
  set(7, WORKS);
  await row(7).waitFor({ state: 'detached', timeout: 10_000 }).catch(() => check(false, 'The list still waits for a mouse that left it with a sheet'));

  // You read a chat, and it finishes.
  await fresh();
  const chat = list.getByRole('button').first();
  await chat.focus();
  await page.keyboard.press('Enter');
  await sheet.waitFor();
  chats((all) => ({ ...all, sessions: all.sessions.map((one) => (one.state === 'waiting' ? { ...one, state: 'idle' } : one)) }));
  await page.waitForTimeout(5_000);
  check(await sheet.isVisible(), 'A chat closes while you read it');

  await fresh();
  await card(9).getByRole('button').first().focus();
  await page.keyboard.press('Enter');
  await sheet.waitFor();
  set(9, NEEDS);
  await row(9).waitFor({ timeout: 10_000 });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  check(await row(9).evaluate((one) => one === document.activeElement), 'The keyboard loses its place when the card that you read went to the list');
  check(!page.errors.length, `Changes errors: ${page.errors.join(' | ')}`);
  await page.context().close();
}

/** The command to copy, with the words to replace by a reason. */
const OWN_REASON = /^lgtm link \d+ --after "(\d+) \| what it needs from task \1"$/;
/** Task 11 waits for task 6. Its card, its page and Order say why. */
async function reasons(demo) {
  const WHY = 'reads the list of skipped scores that the import writes';
  // Large enough for every card at normal size, because one outside of the window is not drawn.
  const page = await openPage(demo, { width: 3000, height: 1800 });
  await byProject(page);
  const tasks = await page.answer('/api/tasks', (all) => all);
  const about = page.locator('[data-id="task 11"] [data-about]');
  const title = 'Show what the import skipped, with the reason for each score';
  for (const change of [(all) => all, (all) => all.map((task) => (task.id === 11 ? { ...task, title } : task))]) {
    tasks(change);
    await page.go('');
    await page.keyboard.press('2');
    await page.waitForTimeout(500);
    check((await about.textContent()).startsWith(WHY), 'At normal size a card does not say why its task waits');
    const [words, steps, all] = await Promise.all([about, page.locator('[data-id="task 11"] [role=img]'), page.locator('[data-id="task 11"] article')].map((one) => one.boundingBox()));
    check(words.height < 38 && steps.x + steps.width <= words.x && words.y + words.height < all.y + all.height - 8, `The reason on a card lies on its steps, or is cut off: ${JSON.stringify([words, steps, all])}`);
  }
  tasks((all) => all.map(({ afterWhy: _, ...task }) => task));
  await page.go('');
  await page.keyboard.press('2');
  await page.waitForTimeout(500);
  check(!(await about.count()), 'A card whose link has no reason looks different from before');
  tasks((all) => all);
  await page.go('#/graph');
  await page.locator('.react-flow__node-card[data-id="task 11"] button').click();
  const panel = page.getByRole('complementary', { name: 'Order of work' });
  await panel.getByRole('heading', { name: 'Show what the import skipped' }).waitFor();
  check((await panel.getByText(WHY).count()) === 1, 'Order does not say once why a task waits');
  await page.go('#/task/11');
  await page.getByRole('button', { name: /Show all steps$/ }).filter({ visible: true }).first().click();
  const steps = page.getByRole('dialog');
  check(OWN_REASON.test(await steps.locator('code').first().textContent()) && (await steps.getByText('Replace the words after | with your reason.').isVisible()), 'Steps offers a command without a reason');
  await page.context().close();
}

async function order(demo) {
  // Without arrows there is no drawing, but what is at work has no other place here.
  const loose = await openPage(demo, WIDE);
  await loose.answer('/api/tasks', (all) => all.map((task) => ({ ...task, after: [] })));
  await loose.go('#/graph');
  check((await loose.getByText('No task waits for another').isVisible()) && (await loose.getByRole('main').getByRole('link', { name: /^Search that forgives/ }).count()) === 1, 'Order without arrows does not show what is at work');
  check(OWN_REASON.test(await loose.locator('main code').textContent()) && (await loose.getByText('Replace the words after | with your reason.').isVisible()), 'Order without arrows offers a command without a reason');
  // Its rows stay under the mouse as well.
  const change = await loose.answer('/api/tasks', (all) => all);
  await loose.go('#/graph');
  const row = loose.getByRole('main').getByRole('listitem').filter({ hasText: 'Search that forgives' });
  await row.hover();
  const before = await row.boundingBox();
  change((all) => all.map((task) => (task.id === 17 ? { ...task, alert: 'amber', state: 'your-turn' } : task)));
  await loose.getByRole('navigation', { name: 'Your work' }).getByRole('link', { name: /^Guests can share/ }).waitFor({ timeout: 10_000 });
  check((await row.boundingBox()).y === before.y, 'On Order the rows at work move under the mouse');
  change((all) => all);
  await loose.go('');
  await loose.getByRole('button', { name: 'Hide the list' }).click();
  await loose.go('#/graph');
  check((await loose.getByRole('main').getByRole('link', { name: /^Search that forgives/ }).count()) === 1, 'Order without arrows and without the list does not show what is at work');
  await loose.context().close();
  for (const more of [false, true]) {
    const page = await openPage(demo, WIDE);
    if (more) await page.answer('/api/tasks', (all) => all.map((task) => ({ ...task, after: AFTER[task.id] ?? [] })));
    await page.go('#/graph');
    const boxOf = (what) => page.locator(what).evaluateAll((all) => all.map((one) => one.getBoundingClientRect()).map(({ left, right, top, bottom }) => ({ left, right, top, bottom })));
    const [canvas] = await boxOf('.react-flow');
    const nodes = await boxOf('.react-flow__node-card, .react-flow__node-lane');
    check(nodes.every(({ left, right, top, bottom }) => left >= canvas.left && right <= canvas.right && top >= canvas.top && bottom <= canvas.bottom), 'Order does not fit its room');
    const zoom = await page.locator('.react-flow__viewport').evaluate((view) => new DOMMatrix(getComputedStyle(view).transform).a);
    check(zoom <= 1.25, `Order is ${zoom} times its size`);
    const beside = await page.getByRole('complementary', { name: 'Order of work' }).locator('a').evaluateAll((all) => all.map((one) => one.hash.replace(/^#\/(task|contest)\//, 'task ')));
    check(!(await page.locator('.react-flow__node-card').evaluateAll((all, ids) => all.some((one) => ids.includes(one.dataset.id)), beside)) && (more || beside.length === 8), `Beside the order stand ${beside.join(', ')}`);
    await page.locator('[data-id="task 6"] button').click();
    const panel = page.getByRole('complementary', { name: 'Order of work' });
    await panel.getByRole('heading', { name: 'Import the scores from the old site' }).waitFor();
    const { x, width } = await panel.boundingBox();
    check(width === 320 && x + width === WIDE.width - FRAME, `The chosen task is not at the right: ${x}, ${width}`);
    await page.getByRole('button', { name: 'View' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Show as text' }).click();
    check((await page.locator('main [data-task]').count()) === (more ? 8 : 4), 'Order as text has not each task once');
    await page.context().close();
  }
}

async function agents(demo) {
  const [phone, desk] = await Promise.all([openPage(demo, PHONE, { away: true }), openPage(demo, WIDE)]);
  await Promise.all([phone, desk].map((page) => page.go('#/agents')));
  check(await phone.getByRole('heading', { name: 'Agents', level: 1 }).isVisible(), 'Agents on a phone does not say where you are');
  const small = await smallTargets(phone);
  check(!small.length, `Agents on a phone has targets below ${FINGER} px: ${small.join(' | ')}`);
  check(!(await phone.getByText(/Show terminal|Look for the window|Copy folder/).count()), 'Away from the computer Agents offers what works only at the computer');
  check((await phone.getByText('Answer it in the terminal on your computer.').count()) === 2 && (await phone.getByText('Should I also delete the old table?').isVisible()), 'On a phone Agents does not say what a chat asks, and where you answer');
  check((await desk.getByRole('button', { name: /^Show terminal of/ }).count()) >= 2, 'At the computer Agents has no Show terminal');
  for (const page of [phone, desk]) {
    const waits = await page.locator('main h2').evaluateAll((all) => all.map((title) => title.parentElement.textContent.includes('Waits in the terminal')));
    check(waits.lastIndexOf(true) < waits.indexOf(false), 'Agents does not begin with the chats that wait for you');
    check(!page.errors.length, `Agents errors: ${page.errors.join(' | ')}`);
    await page.context().close();
  }
}

async function teams(demo) {
  const page = await openPage(demo, PHONE);
  await page.go('#/teams');
  const loop = page.getByRole('list', { name: 'Steps of Build' });
  const names = () => loop.locator('[data-step] span.font-medium').allTextContents();
  const saved = await names();
  const steps = await loop.locator('[data-step]').evaluateAll((all) => all.map((step) => step.getBoundingClientRect()).map(({ width, height }) => `${width}x${height}`));
  check(steps.every((size) => size === '358x56'), `The steps of a team on a phone are ${steps.join(', ')}`);
  check(!(await page.getByRole('button', { name: /^Add a step/ }).count()), 'Teams on a phone has plus circles');
  const fingers = async (where) => {
    const small = await smallTargets(page);
    check(!small.length, `Teams, ${where}, has targets below ${FINGER} px: ${small.join(' | ')}`);
  };
  await fingers('the loop');
  check(await page.locator('[data-bar=tab]').isVisible(), 'Teams without a change has no tab bar');
  await loop.locator('[data-step]').first().tap();
  const sheet = page.getByRole('dialog');
  await fingers('a step');
  await sheet.getByRole('button', { name: 'Move down' }).tap();
  await sheet.getByRole('button', { name: 'Add step after' }).tap();
  await sheet.getByLabel('Step name').fill('Look at it');
  await sheet.getByLabel('What it hands over').fill('A picture');
  await sheet.getByRole('button', { name: 'Close' }).tap();
  await fingers('a change');
  const wanted = [saved[1], saved[0], 'Look at it', ...saved.slice(2)].join();
  check((await names()).join() === wanted, `Without dragging the steps became ${(await names()).join()}`);
  check((await page.locator('[data-bar=tab]').isVisible()) && (await page.getByRole('button', { name: 'Save team' }).isVisible()), 'After a change you can not save the team, or not leave the page');
  await page.go('#/teams');
  check((await names()).join() === wanted, 'A change to a team that is not saved is lost when the page loads again');
  await page.getByRole('heading', { name: 'Build' }).getByRole('button').tap();
  await page.getByRole('menuitem', { name: /^Design/ }).tap();
  await page.getByRole('list', { name: 'Steps of Design' }).waitFor();
  check(!page.errors.length, `Teams errors: ${page.errors.join(' | ')}`);
  await page.context().close();
}

async function lessons(demo) {
  const page = await openPage(demo, PHONE);
  await page.answer('/api/lessons', (now) => ({ ...now, lessons: now.lessons.map((lesson, i) => (i ? lesson : { ...lesson, state: 'rejected' })) }));
  await page.go('#/lessons');
  await page.getByText('1 lesson no longer used').tap();
  await page.getByRole('button', { name: /^Use again/ }).waitFor();
  for (const line of ['Given to 3 tasks, 2 needed rework', 'Given to 2 tasks, none needed rework', 'The counts are a hint, not proof, because there are few tasks.']) check(await page.getByText(line, { exact: true }).isVisible(), `Lessons does not say "${line}"`);
  const small = await smallTargets(page);
  check(!small.length && (await page.getByRole('button', { name: /^Reject/ }).count()) >= 1, `Lessons has targets below ${FINGER} px: ${small.join(' | ')}`);
  await page.context().close();
}

const otherPages = async (demo) => void (await Promise.all([board, reasons, order, agents, teams, lessons].map((one) => one(demo))));

// Slice 11: the bell.
async function bell(demo) {
  const open = async (browser) => {
    const page = await openPage(demo, PHONE);
    await page.addInitScript(browser);
    await page.go('');
    return page;
  };
  const [able, iPhone, without] = await Promise.all([
    open(() => {
      window.asked = 0;
      Object.defineProperty(Notification, 'permission', { get: () => 'default' });
      Notification.requestPermission = async () => (window.asked++, 'default');
    }),
    open(() => {
      delete window.PushManager;
      Object.defineProperty(navigator, 'userAgent', { get: () => 'iPhone' });
    }),
    open(() => delete window.PushManager),
  ]);
  const bellOf = (page) => page.getByRole('main').getByRole('button', { name: /^Tell me on this device/ });
  check((await bellOf(able).getAttribute('aria-label')) === 'Tell me on this device, off', 'The bell does not start as off');
  const size = await bellOf(able).boundingBox();
  check(size.width >= FINGER && size.height >= FINGER, `The bell is ${size.width}x${size.height}`);
  await bellOf(able).tap();
  const sheet = able.getByRole('dialog', { name: 'Messages' });
  const own = sheet.getByRole('switch', { name: 'Tell me on this device' });
  check(!(await own.isChecked()) && (await able.evaluate(() => window.asked)) === 0, 'The browser asks for permission before you turn messages on');
  await sheet.locator('label').tap();
  await able.waitForFunction(() => window.asked === 1, null, { timeout: 2_000 });
  check(!(await own.isChecked()), 'Messages look on although the browser did not allow them');
  await bellOf(iPhone).tap();
  check((await iPhone.getByText('First add lgtm to your Home Screen').isVisible()) && (await iPhone.getByRole('switch').isDisabled()), 'An iPhone does not say that lgtm must be on the Home Screen first');
  check(!(await bellOf(without).count()), 'A browser that can not have messages has a bell');
  for (const page of [able, iPhone, without]) {
    check(!page.errors.length, `The bell errors: ${page.errors.join(' | ')}`);
    await page.context().close();
  }
}

// Slice 12: what changed, in your words, in the words of the worker, and on the picture.
const AMBER = `rgb(${/--color-amber: #(..)(..)(..)/.exec(readFileSync(join(WEB, 'theme.css'), 'utf8')).slice(1).map((part) => parseInt(part, 16)).join(', ')})`;
/** Each decision of task 14 is another case: what lgtm says beside the claim, whether that is a warning, how many areas are marked at each width, and whether there is a switch. */
const CASES = [
  { asked: 'A line at the top tells about the sale', saw: /^1 area changed, and the rest moved up or down\. Compared with before\./, marks: true, flips: true },
  { asked: 'The cart shows how much you save', saw: /^The worker names a change, but lgtm sees none in the picture\./, doubt: true, flips: true },
  { asked: 'The names of the games stay as they are', saw: /^The worker says nothing changed, but lgtm sees a change\. 1 area changed\./, doubt: true, marks: true, flips: true },
  { asked: 'The sale has a page of its own', saw: /^This page is new\.$/ },
  { asked: 'Old orders keep their old price', saw: /^No picture from before\. The site stopped while starting:/, doubt: true },
  { asked: 'The page about us is dark', saw: /^Most of the page changed, so no areas are marked\./, flips: true },
  { asked: 'The buttons are yellow during the sale', saw: /^9 areas changed\./, marks: true, flips: true, silent: true },
];
/** The marks that you see, and how many of them leave their picture. */
const marksIn = (page) =>
  page.locator('[data-mark]').evaluateAll((all) => {
    const seen = all.filter((mark) => mark.checkVisibility({ visibilityProperty: true }));
    const leaves = (mark) => {
      const [own, picture] = [mark.getBoundingClientRect(), mark.parentElement.querySelector('img').getBoundingClientRect()];
      return own.left < picture.left - 0.5 || own.top < picture.top - 0.5 || own.right > picture.right + 0.5 || own.bottom > picture.bottom + 0.5;
    };
    return { count: seen.length, outside: seen.filter(leaves).length };
  });
const cropAt = (page) => page.locator('[data-crop]').first().evaluate((crop) => crop.scrollTop);

/** From this width the frames of the board stand side by side. */
const SIDE_BY_SIDE = { width: 1024, height: 768 };
const FRAMES = ['You asked', 'lgtm saw', 'Worker says', 'Not done and risks'];
/** The frames of the board in the order of the page. `text` leaves out the name of the frame and the mark of a claim. */
const framesIn = (page) =>
  page.locator('[data-board] [data-frame]').evaluateAll((all) => all.map((frame) => {
    const { left, top, right, bottom } = frame.getBoundingClientRect();
    const seen = [...frame.children].slice(1).map((part) => part.innerText).join('\n').trim();
    const pictures = [...frame.querySelectorAll('img')];
    return { name: frame.dataset.frame, text: seen, pictures: pictures.map((one) => new URL(one.src).pathname + new URL(one.src).search), hasTests: !!frame.querySelector('ul[data-proof]'), left, top, right, bottom };
  }));
/** Four frames, none of them empty. */
function checkFrames(frames, where) {
  check(frames.map(({ name }) => name).join() === FRAMES.join(), `${where}: the frames are ${frames.map(({ name }) => name).join()}`);
  check(frames.every(({ text, pictures }) => text || pictures.length), `${where}: a frame is empty: ${frames.filter(({ text, pictures }) => !text && !pictures.length).map(({ name }) => name).join()}`);
  const saw = frames.find(({ name }) => name === 'lgtm saw');
  check(saw && (saw.pictures.length || saw.hasTests || saw.text.startsWith('No proof.')), `${where}: under "lgtm saw" stands no proof, and it does not say so: ${saw?.text}`);
}

async function boards(demo) {
  // A page is loaded once and then gets its other widths, because loading it is slow.
  for (const sizes of [[PHONE], [MIDDLE, SIDE_BY_SIDE, DESK, WIDE]]) {
    const page = await openPage(demo, sizes[0]);
    const all = [[14, 'lgtm saw'], [4, 'Worker says'], [15, 'Worker says']].flatMap(([task, whose]) => sizes.map((size) => ({ task, whose, size })));
    for (const { task, whose, size } of all) {
      const where = `${sizeName(size)} task ${task}`;
      await page.setViewportSize(size);
      if (size === sizes[0]) await page.go(`#/task/${task}`);
      await page.waitForTimeout(200);
      const frames = await framesIn(page);
      checkFrames(frames, where);
      const overlap = frames.some((one, i) => frames.slice(i + 1).some((other) => one.left < other.right - 1 && other.left < one.right - 1 && one.top < other.bottom - 1 && other.top < one.bottom - 1));
      check(!overlap, `${where}: two frames lie over each other`);
      const large = frames.find(({ name }) => name === whose);
      if (size.width < SIDE_BY_SIDE.width) check(frames.every(({ left, top }, i) => !i || (left === frames[0].left && top >= frames[i - 1].bottom)), `${where}: the frames are not stacked`);
      else check(large.left >= frames[0].right && large.top === frames[0].top, `${where}: the frames are not side by side`);
      // What the worker made is told by the evidence itself, not by where the page put it.
      const { decisions: [first] } = await page.evaluate((id) => fetch(`/api/tasks/${id}`).then((got) => got.json()), task);
      const theirs = first.shows.filter(({ kind, what }) => kind !== 'test' && !what.startsWith('/')).flatMap(({ pictures }) => pictures.map(({ src }) => src));
      const under = (name) => frames.find((frame) => frame.name === name).pictures;
      check(theirs.length > 0 === (whose === 'Worker says') && !under('lgtm saw').some((src) => theirs.includes(src)), `${where}: a picture of the worker stands under "lgtm saw"`);
      check(under(whose).length > 0 && (whose === 'lgtm saw' || under(whose).every((src) => theirs.includes(src))), `${where}: the pictures do not stand under "${whose}"`);
    }
    // The same flow, when lgtm opened each step on the site itself. The names are still the worker's.
    await page.answer('/api/tasks/15', (review) => ({ ...review, decisions: review.decisions.map((one, i) => (i ? one : { ...one, shows: one.shows.map((shows, at) => ({ ...shows, what: `/pay/${at}`, name: `${at + 1}: Proven by lgtm` })) })) }));
    await page.go('#/task/15');
    const [, saw, says] = await framesIn(page);
    const spoken = await page.locator('[data-frame="lgtm saw"]').innerHTML();
    check(saw.pictures.length > 0 && !says.pictures.length && saw.text.includes('Step 1') && !spoken.includes('Proven by lgtm') && says.text.includes('Step 1, Proven by lgtm'), `${sizeName(sizes[0])}: a name that the worker chose stands under "lgtm saw"`);
    check(!page.errors.length, `${sizeName(sizes[0])} errors: ${page.errors.join(' | ')}`);
    await page.context().close();
  }
}

/** The last step is open in the large view when newer work with fewer steps comes in. */
async function fewerSteps(demo) {
  const page = await openPage(demo, PHONE);
  const next = await page.answer('/api/tasks/15', (review) => review);
  await page.go('#/task/15');
  await page.getByRole('button', { name: 'Step 3, Paid' }).click();
  await page.locator('button:has([data-crop])').first().click();
  await page.locator('dialog[open]').waitFor();
  next((review) => ({ ...review, run: review.run + 1, decisions: review.decisions.map((one, i) => (i ? one : { ...one, shows: one.shows.slice(0, 2) })) }));
  await page.evaluate(() => dispatchEvent(new Event('focus')));
  // The newer work is there when the page behind the large view has two steps. A broken page has no main.
  const came = await page.waitForFunction(() => !document.querySelector('main') || document.querySelectorAll('ol[aria-label="Steps"] button').length === 2, null, { timeout: 15_000 }).catch(() => null);
  check(came && (await page.locator('main').count()) === 1 && !page.errors.length, `The page breaks when newer work has fewer steps than the large view shows: ${page.errors.join(' | ')}`);
  if (await page.locator('dialog[open]').count()) await page.keyboard.press('Escape');
  check((await page.locator('[data-board]').count()) === 1 && !(await page.locator('dialog[open]').count()), 'The large view does not close after newer work came in');
  await page.context().close();
}

async function whatChanged(demo) {
  await boards(demo);
  await fewerSteps(demo);
  await Promise.all([PHONE, DESK].map(async (size) => {
    const page = await openPage(demo, size);
    const sent = await sentBy(page);
    const name = sizeName(size);
    const stop = page.locator('[data-stop]');
    const jump = async (asked) => {
      if (size === PHONE) await page.getByRole('button', { name: /^Stop \d/ }).click();
      await (size === PHONE ? page.getByRole('dialog') : page.getByRole('complementary', { name: 'This task' })).getByRole('button', { name: asked }).click();
      await stop.getByRole('heading', { name: asked }).waitFor();
    };
    const colourOf = (what) => what.evaluate((one) => getComputedStyle(one).color);
    await page.go('#/task/14');
    for (const { asked, saw, doubt = false, marks = false, flips = false, silent = false } of CASES) {
      const where = `${name}, "${asked}"`;
      await jump(asked);
      const says = stop.locator('[data-frame="Worker says"]');
      const line = stop.locator('p, button').filter({ hasText: saw }).last();
      const yours = [stop.getByText('You asked', { exact: true }), stop.getByRole('heading', { name: asked })];
      const lgtms = [stop.getByText('lgtm saw', { exact: true }), line, stop.locator('[data-proof]')];
      const claim = silent ? says.getByText('The worker did not say what changed.') : says.getByText('Worker says');
      const left = stop.getByText('Not done and risks', { exact: true });
      // What lgtm saw comes before the claim. A computer has it beside the words, so each column has an order of its own.
      for (const parts of size === PHONE ? [[...yours, ...lgtms, claim, left]] : [[...yours, claim, left], lgtms]) {
        const tops = [];
        for (const part of parts) tops.push((await part.boundingBox({ timeout: 2_000 }).catch(() => null))?.y ?? NaN);
        check(tops.every((top, i) => !i || top > tops[i - 1]), `${where}: the parts stand at ${tops.join(', ')}`);
      }
      checkFrames(await framesIn(page), where);
      check((await says.getByText('Claim, not proof').count()) === (silent ? 0 : 1), `${where}: a claim is not marked as one`);
      check((await colourOf(line)) === AMBER === doubt, `${where}: "${await line.textContent()}" is ${doubt ? 'not ' : ''}amber`);
      if (silent) check((await colourOf(claim)) === AMBER, `${where}: a worker that says nothing is no warning`);
      check((await firstProof(page)).shown >= IN_SIGHT, `${where}: you see ${(await firstProof(page)).shown} px of the picture`);
      const seen = await marksIn(page);
      check(seen.count > 0 === marks && !seen.outside, `${where}: the marks are ${JSON.stringify(seen)}`);
      check((await stop.getByRole('radio', { name: 'Before', exact: true }).count()) === (flips ? 1 : 0), `${where}: the switch is ${flips ? 'missing' : 'there for nothing'}`);
      check(!(await page.getByRole('button', { name: /^Use / }).count()), `${where}: a page can be picked like a version`);
      if (!marks) continue;
      const crop = await cropAt(page);
      const [first, view] = [await stop.locator('[data-mark]').first().boundingBox(), await stop.locator('[data-crop]').boundingBox()];
      check(first.y >= view.y - 0.5 && first.y < view.y + view.height, `${where}: the first area is out of sight`);
      await stop.getByRole('radio', { name: 'Before', exact: true }).click();
      check(!(await marksIn(page)).count && (await cropAt(page)) === crop, `${where}: "Before" has marks, or stands at another place`);
      await stop.getByRole('radio', { name: 'Now', exact: true }).click();
      await stop.getByRole('button', { name: 'Marks' }).click();
      check(!(await marksIn(page)).count, `${where}: the marks can not be hidden`);
      await stop.getByRole('button', { name: 'Marks' }).click();
    }
    await jump(CASES[0].asked);
    const details = stop.getByRole('button', { name: /Show all$/ });
    await details.click();
    check(!(await details.count()) && (await stop.getByText('No button to close it.').isVisible()), `${name}: you can not read all of what you asked`);

    // Three looks of one page. The marks are compared with the older one you saw last.
    await page.go('#/task/5');
    const saw = () => stop.locator('[data-saw]').textContent();
    check((await stop.getByRole('radiogroup', { name: 'Before and now' }).getByRole('radio').allTextContents()).join() === 'Before,Last try,Now' && (await saw()).includes('Compared with before.'), `${name}: a page after a change request does not start with "Before"`);
    await page.keyboard.press('ArrowLeft');
    check(await stop.getByRole('radio', { name: 'Last try' }).isChecked(), `${name}: an arrow does not show the last try`);
    await page.keyboard.press('ArrowRight');
    check((await saw()).includes('Compared with the last try.') && (await marksIn(page)).count > 1, `${name}: the marks are not compared with the last try: ${await saw()}`);
    await stop.locator('[data-proof]').first().click();
    const large = page.getByRole('dialog');
    const place = () => large.getByRole('region', { name: 'Pictures' }).evaluate((area) => area.scrollTop);
    check((await marksIn(page)).outside === 0, `${name}: a mark in the large view leaves its picture`);
    const from = await place();
    await large.getByRole('button', { name: /^Next area/ }).click();
    await large.getByRole('button', { name: /^Next area\s*2 of/ }).click();
    check((await large.getByRole('button', { name: /^Next area\s*3 of/ }).count()) === 1 && (size !== PHONE || (await place()) > from), `${name}: "Next area" does not go to the next one`);
    check(!(await large.getByRole('button', { name: /^(Use|Keep)/ }).count()), `${name}: "Now" can be picked`);
    if (size === PHONE) check(!(await smallTargets(page)).length, `The large view has small targets: ${(await smallTargets(page)).join(' | ')}`);
    await large.getByRole('radio', { name: 'Before', exact: true }).click();
    check(await large.getByRole('button', { name: 'Keep the old one' }).isVisible(), `${name}: the old look can not be kept`);
    await page.keyboard.press('Escape');

    // A flow and versions look alike, and only versions are for choosing.
    await page.go('#/task/15');
    const steps = stop.getByRole('list', { name: 'Steps' });
    check((await steps.getByRole('button').count()) === 3 && (await steps.locator('svg').count()) === 2, `${name}: a flow is not three steps with arrows`);
    await steps.getByRole('button', { name: 'Step 2, Type the code' }).click();
    const claimOf = (look) => stop.locator('[data-says] li').filter({ hasText: look }).textContent();
    check((await claimOf('Step 2, Type the code')).includes('a wrong code says so at once') && (await stop.getByText('Picture made by the worker.').filter({ visible: true }).count()) === 1, `${name}: a step does not say what the worker says about it`);
    const flowPicture = () => stop.locator('[data-crop]').boundingBox();
    const { y } = await flowPicture();
    await page.keyboard.press('ArrowRight');
    check((await steps.getByRole('button', { name: /^Step 3/ }).getAttribute('aria-pressed')) === 'true' && (await flowPicture()).y === y, `${name}: an arrow does not go to the next step, or it moves the picture`);
    check((await flowPicture()).y + IN_SIGHT <= (size === PHONE ? (await bar(page).boundingBox()).y : size.height), `${name}: the large picture of a flow is out of sight`);
    check(!(await page.getByRole('button', { name: /^Use / }).count()), `${name}: a step can be picked like a version`);
    if (size === PHONE) check(!(await smallTargets(page)).length, `A flow has small targets: ${(await smallTargets(page)).join(' | ')}`);
    await page.go('#/task/4');
    await stop.getByRole('button', { name: 'B, dark list' }).click();
    check((await claimOf('Version B, dark list')).includes('A dark page with amber buttons') && (await bar(page).getByRole('button', { name: 'Use B' }).count()) === 1, `${name}: a version has not its own words or no button`);

    // After the end nothing is an alarm.
    await page.answer('/api/tasks/14', (review) => ({ ...review, yourTurn: false, open: false, state: 'done', alert: 'grey' }));
    await page.go('#/task/14');
    for (let i = 0; i < CASES.length; i++) {
      const loud = await stop.locator('p').evaluateAll((all, amber) => all.filter((one) => getComputedStyle(one).color === amber).map((one) => one.textContent), AMBER);
      check(!loud.length, `${name}: an ended task warns: ${loud.join(' | ')}`);
      await page.getByRole('button', { name: 'Next decision' }).click();
    }
    check(sent.every(isFor('/looks ')), `${name}: looking sent ${sent.join(' | ')}`);
    check(!page.errors.length, `${name} errors: ${page.errors.join(' | ')}`);
    await page.context().close();
  }));
}

// Slice 13: the parts of a task.
/** The text colours of the Parts view, each with the grounds it stands on. */
const IN_PARTS = { text: ['ground', 'card', 'whole', 'whole-head'], soft: ['ground', 'card', 'whole', 'whole-head'], 'done-text': ['card'], 'working-text': ['card'], 'waiting-text': ['card'], 'needs-text': ['card'], 'risk-text': ['card', 'risk-ground'] };
const drawn = (page) =>
  page.evaluate(() => ({
    parts: [...document.querySelectorAll('.p-group')].map((group) => group.className.replace('p-group is-', '')),
    // The legend has a lit arrow too.
    lit: document.querySelectorAll('.p-canvas g.is-lit:not(.p-key *)').length,
    over: [...document.querySelectorAll('.p-card')].filter((card) => card.scrollWidth > card.clientWidth + 1).length,
    clash: [...document.querySelectorAll('[data-box]')].some((one, i, all) => all.slice(i + 1).some((other) => {
      const [a, b] = [one.getBoundingClientRect(), other.getBoundingClientRect()];
      return a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    })),
  }));

async function parts(demo) {
  const css = readFileSync(join(WEB, 'parts/parts.css'), 'utf8');
  const colour = (name) => new RegExp(`--p-${name}: (#[0-9a-f]{6})`).exec(css)[1];
  for (const [name, grounds] of Object.entries(IN_PARTS)) {
    for (const ground of grounds) check(contrast(colour(name), colour(ground)) >= 4.5, `In the parts ${name} on ${ground} has too little contrast`);
  }
  for (const size of [PHONE, MIDDLE, DESK, WIDE]) {
    const page = await openPage(demo, size);
    for (const [task, states, lit] of [[16, 'done working working waiting waiting', 2], [5, 'needs done done left', 0], [2, 'done done done', 0], [7, 'waiting waiting', 0], [17, 'working done', 0], [13, 'unknown unknown', 0], [9, '', 0]]) {
      await page.go(`#/task/${task}/parts`);
      const seen = await drawn(page);
      check(seen.parts.join(' ') === states && seen.lit === lit && !seen.over && !seen.clash, `${sizeName(size)} the parts of task ${task} are ${JSON.stringify(seen)}`);
      if (size === PHONE) check(!(await smallTargets(page)).length, `The parts of task ${task} have small targets: ${(await smallTargets(page)).join(' | ')}`);
    }
    check(!page.errors.length, `Slice 13 errors: ${page.errors.join(' | ')}`);
    await page.context().close();
  }

  const phone = await openPage(demo, PHONE);
  const sheet = phone.getByRole('dialog', { name: 'Parts' });
  await phone.go('#/task/16');
  const row = phone.getByRole('link', { name: /^5 parts/ });
  await row.scrollIntoViewIfNeeded();
  const place = await phone.evaluate(() => scrollY);
  for (const close of [() => sheet.getByRole('button', { name: 'Close' }).tap(), () => phone.keyboard.press('Escape'), () => phone.goBack()]) {
    await row.tap();
    await sheet.waitFor();
    check(phone.url().endsWith('#/task/16/parts'), 'The sheet of the parts has no address');
    await close();
    await sheet.waitFor({ state: 'detached' });
    check(phone.url().endsWith('#/task/16') && (await phone.evaluate(() => scrollY)) === place, `After closing the parts the page is at ${phone.url()}`);
  }
  await phone.go('#/task/16/parts');
  await sheet.getByRole('button', { name: 'Close' }).tap();
  await sheet.waitFor({ state: 'detached' });
  check(phone.url().endsWith('#/task/16'), 'A page that opened with its parts does not go to its task');
  await phone.context().close();

  const desk = await openPage(demo, WIDE);
  await desk.go('#/task/16');
  await desk.getByRole('tab', { name: 'Now' }).focus();
  await desk.keyboard.press('ArrowRight');
  await desk.locator('.p-group').first().waitFor();
  check(desk.url().endsWith('#/task/16/parts') && (await desk.evaluate(() => document.activeElement.id)) === 'tab-parts', 'The arrow keys do not open the parts');
  await desk.keyboard.press('Tab');
  check((await desk.evaluate(() => document.activeElement.textContent)) === 'View', 'After the tabs the keyboard does not come to View');
  await desk.keyboard.press('Tab');
  check((await desk.evaluate(() => document.activeElement.getAttribute('aria-label'))) === 'Back to task 16', 'After View the keyboard does not come to the way back');
  await desk.keyboard.press('Tab');
  check((await desk.evaluate(() => document.activeElement.className)) === 'p-canvas', 'The keyboard can not scroll the drawing');
  check(!(await desk.locator('.p-canvas button, .p-canvas input, .p-canvas a').count()), 'The drawing has something to press');
  const runs = () => desk.locator('.p-spark').first().evaluate((spark) => getComputedStyle(spark).animationName);
  check((await runs()) === 'p-run', 'The dots of a lit arrow stand still');
  await desk.emulateMedia({ reducedMotion: 'reduce' });
  check((await runs()) === 'none', 'The dots of a lit arrow move for someone who wants no motion');
  await desk.getByRole('link', { name: 'Back to task 16' }).press('Enter');
  await desk.getByRole('complementary', { name: 'This task' }).getByText('What you decided, not checked yet').waitFor();
  await desk.go('#/graph/6');
  await desk.getByRole('link', { name: 'Show its parts' }).click();
  await desk.getByRole('heading', { name: 'Whole task' }).waitFor();
  check(desk.url().endsWith('#/task/6/parts'), 'Order does not lead to the parts');
  await desk.context().close();
}

/** Every place of a card must open it, also its button and its picture. Gives the cards where the mouse meets something else, and says it when a page has no card at all. */
const deaf = (page, within = 'main') => page.locator(within).first().evaluate((part) => {
  const isWhole = (link) => {
    const after = getComputedStyle(link, '::after');
    return after.position === 'absolute' && after.content !== 'none' && after.inset === '0px';
  };
  const links = [...part.querySelectorAll('a, button')].filter((link) => link.checkVisibility() && isWhole(link));
  if (!links.length) return ['there is no card'];
  return links.flatMap((link) => {
    const card = link.offsetParent;
    card.scrollIntoView({ block: 'nearest' });
    const { left, top, width, height } = card.getBoundingClientRect();
    const spots = [0.1, 0.3, 0.5, 0.7, 0.9].flatMap((x) => [0.1, 0.3, 0.5, 0.7, 0.9].map((y) => document.elementFromPoint(left + width * x, top + height * y)));
    // Some things lie above it on purpose: a button of its own, and words that you may want to copy. A part that is scrolled away meets something outside the card.
    const missed = spots.filter((at) => at && card.contains(at) && !link.contains(at) && !at.closest('a, button, .z-10')).length;
    return missed ? [`${card.textContent.slice(0, 30)} (${missed} of 25)`] : [];
  });
});

// Slice 15: the board by importance.
/** The canvas, where the board opens by importance until you choose. */
const byProject = (page) => page.evaluate(() => localStorage.setItem('lgtm.board.look', '"project"'));
const TIGHT = { width: 1024, height: 700 };

async function importance(demo) {
  const open = async (size) => {
    const page = await openPage(demo, size);
    const tasks = await page.answer('/api/tasks', (all) => all);
    const chats = await page.answer('/api/sessions', (all) => all);
    return { page, tasks, chats, set: (id, to) => tasks((all) => all.map((task) => (task.id === id ? { ...task, ...to } : task))) };
  };
  const { page, tasks, chats, set } = await open(WIDE);
  const NEEDS = { alert: 'amber', state: 'your-turn' };
  const WORKS = { alert: 'grey', state: 'running', asks: false };
  const row = (id) => page.locator(`[data-row="task ${id}"]`);
  const area = (name) => page.locator(`[data-area=${name}]`);
  const share = (at, name) => at.evaluate((main, wanted) => {
    const [all, one] = [main, main.querySelector(`[data-area=${wanted}]`)].map((box) => box.getBoundingClientRect());
    return { wide: one.width / all.width, high: one.height / all.height };
  }, name);
  const main = page.locator('main[data-large]');
  /** Only so many need you. */
  const only = (n) => {
    tasks((all) => {
      const first = all.filter(({ alert }) => alert !== 'grey').slice(0, n);
      return all.map((task) => (task.alert === 'grey' || first.includes(task) ? task : { ...task, ...WORKS }));
    });
    chats((all) => ({ ...all, sessions: all.sessions.map((one) => (one.state === 'waiting' ? { ...one, state: 'idle' } : one)) }));
  };
  const fresh = async () => {
    tasks((all) => all);
    chats((all) => all);
    await page.mouse.move(5, 5);
    // Without a name lgtm opens the form you used last.
    await page.go('#/');
    await main.waitFor();
  };
  const leaves = () => page.getByRole('link', { name: 'Teams' }).hover();

  // A browser that never chose, and one that chose a look that is gone.
  await fresh();
  check((await main.getAttribute('data-large')) === 'needs', 'The board does not open by importance');
  // Before the board could open by importance, a press on a grouping was kept as board.view.
  await page.evaluate(() => localStorage.setItem('lgtm.board.view', '"project"'));
  await page.go('');
  await main.waitFor({ timeout: 5_000 }).catch(() => check(false, 'A browser that kept Project from before Importance does not get Importance'));
  await page.evaluate(() => localStorage.removeItem('lgtm.board.view'));
  await page.evaluate(() => localStorage.setItem('lgtm.board.look', '"overall"'));
  await page.go('');
  await main.waitFor({ timeout: 5_000 }).catch(() => check(false, 'A browser that still has Overall does not get Importance'));

  // One place for each open task, and none in the list at the left.
  const shownOnce = async (what) => {
    const found = await page.evaluate(() => [...document.querySelectorAll('a[href^="#/task/"], a[href^="#/contest/"], .react-flow__node-card[data-id^="task "]')].map((one) => one.dataset.id ?? one.hash.replace(/^#\/(task|contest)\//, 'task ')));
    check(new Set(found).size === found.length && found.length === 23, `${what} has these tasks, and not each of them once: ${found.sort().join(', ')}`);
  };
  await shownOnce('Importance');
  await page.getByRole('button', { name: 'Hide the list' }).click();
  await shownOnce('Importance without the list');
  await page.getByRole('button', { name: 'Show the list' }).click();
  check(!(await page.getByRole('navigation', { name: 'Your work' }).count()), 'What needs you is on the board and in the list');
  for (const name of ['Project', 'Team', 'Importance']) {
    await page.getByRole('button', { name: 'View' }).click();
    await page.getByRole('menuitemradio', { name }).click();
    await page.locator(name === 'Importance' ? 'main[data-large]' : '.react-flow__node-card').first().waitFor();
    await page.waitForTimeout(600);
    await shownOnce(name);
    check((await page.evaluate(() => document.activeElement?.textContent)) === 'View', `After the choice of ${name} the keyboard is not at View`);
  }

  // What is important has most of the room, and no words are cut off.
  const narrow = await open(TIGHT);
  for (const [n, one] of [0, 1, 3, 12].flatMap((n) => [[n, null], [n, narrow]])) {
    const on = one?.page ?? page;
    if (n === 12) (one ?? { tasks }).tasks((all) => all);
    else if (one) {
      one.tasks((all) => {
        const first = all.filter(({ alert }) => alert !== 'grey').slice(0, n);
        return all.map((task) => (task.alert === 'grey' || first.includes(task) ? task : { ...task, ...WORKS }));
      });
      one.chats((all) => ({ ...all, sessions: all.sessions.map((chat) => (chat.state === 'waiting' ? { ...chat, state: 'idle' } : chat)) }));
    } else only(n);
    if (n === 12) (one ?? { chats }).chats((all) => all);
    await on.mouse.move(5, 5);
    await on.go('');
    const board = on.locator('main[data-large]');
    await board.waitFor();
    const what = `${n} that need you at ${sizeName(one ? TIGHT : WIDE)}`;
    const large = n ? 'needs' : 'working';
    check((await board.getAttribute('data-large')) === large, `${what}: ${large} is not the large area`);
    const { wide, high } = await share(board, large);
    check(wide > 0.6 && high > 0.9, `${what}: the large area has only ${Math.round(wide * 100)} % of the width and ${Math.round(high * 100)} % of the height`);
    const found = await board.evaluate((all) => ({
      tiles: all.querySelectorAll('[data-area] li[data-row] article').length,
      cut: [...all.querySelectorAll('li[data-row] article > div:last-child')].filter((words) => words.scrollHeight > words.clientHeight + 1).map((words) => words.textContent.slice(0, 40)),
      aside: all.scrollWidth > all.clientWidth || [...all.querySelectorAll('[data-area], [data-area] > ul')].some((part) => part.scrollWidth > part.clientWidth + 1),
      // The picture at the top is wide, so a phone page would show only its top there.
      phones: [...all.querySelectorAll('img[data-picture]')].filter((picture) => picture.getBoundingClientRect().width > 250 && !picture.src.includes('desktop')).length,
      gaps: [...new Set([...all.querySelectorAll('li[data-row] article h3')].map((title) => Math.round(title.nextElementSibling.getBoundingClientRect().top - title.querySelector('span').getBoundingClientRect().bottom)))],
      faceless: [...all.querySelectorAll('li[data-row] article')].filter((tile) => tile.querySelector('a') && ![...tile.querySelectorAll('[data-picture]')].some((picture) => picture.getBoundingClientRect().height > 40)).length,
    }));
    check(n === 0 ? found.tiles > 3 : found.tiles === n, `${what}: there are ${found.tiles} tiles`);
    check(!found.cut.length, `${what}: the words of a tile are cut off: ${found.cut.join(' | ')}`);
    check(!found.aside, `${what}: something is wider than its area`);
    const missed = await deaf(on);
    check(!missed.length, `${what}: parts of these can't be pressed: ${missed.join(' | ')}`);
    check(!found.phones, `${what}: ${found.phones} large tiles show the page of a phone`);
    check(found.gaps.length === 1, `${what}: the space below the titles is not the same: ${found.gaps.join(', ')} px`);
    check(!found.faceless, `${what}: ${found.faceless} tasks have no picture and no steps`);
  }
  check(!narrow.page.errors.length, `Importance errors in a narrow window: ${narrow.page.errors.join(' | ')}`);
  await narrow.page.context().close();

  // Where the tiles change from low to high, long words have the least room.
  for (const n of [5, 6]) {
    only(n);
    tasks((all) => all.filter(({ alert }) => alert !== 'grey').slice(0, n).map((task) => ({ ...task, title: 'A title that is so long that it needs two whole lines in a tile of this width, whatever happens to it', now: `Question for you: ${'Which one of these do you want, and why? '.repeat(6)}`, asks: true, alert: 'amber' })));
    await page.go('');
    await area('needs').getByText('two whole lines').first().waitFor();
    for (const height of [800, 814, 817, 820, 840, 860]) {
      await page.setViewportSize({ width: 1440, height });
      await page.waitForTimeout(150);
      const over = await main.evaluate((all) => Math.max(...[...all.querySelectorAll('[data-area=needs] article > div:last-child')].map((words) => words.scrollHeight - words.clientHeight)));
      check(over <= 1, `${n} tiles in a window of ${height} px: the words are ${over} px higher than the tile`);
    }
  }
  await page.setViewportSize(WIDE);

  // With a real mouse, on the button itself.
  await fresh();
  await area('needs').locator('article').filter({ hasText: 'Moderators can fix' }).click({ position: { x: 200, y: 100 } });
  await page.waitForURL(/#\/task\/\d+$/, { timeout: 3_000 }).catch(() => check(false, 'A click on a tile opens nothing'));
  only(1);
  await page.go('');
  const { x, y, width, height } = await area('needs').getByText('Compare', { exact: true }).boundingBox();
  await page.mouse.click(x + width / 2, y + height / 2);
  await page.waitForURL(/#\/contest\/23$/, { timeout: 3_000 }).catch(() => check(false, 'A click on Compare opens nothing'));
  for (const hash of ['#/agents', '#/list', '#/graph']) {
    await page.go(hash);
    const missed = await deaf(page, 'body');
    check(!missed.length, `${hash}: parts of these can't be pressed: ${missed.join(' | ')}`);
  }

  // Nothing moves under the mouse, whatever happens to the work.
  const places = () => page.locator('[data-row], [data-area]').evaluateAll((all) => Object.fromEntries(all.map((one) => [one.dataset.row ?? one.dataset.area, one]).map(([key, one]) => {
    const { x, y, width, height } = one.getBoundingClientRect();
    return [key, [x, y, width, height].map(Math.round).join()];
  })));
  const still = async (what, change, done) => {
    const before = await places();
    change();
    await done().waitFor({ timeout: 10_000 });
    await page.waitForTimeout(300);
    const after = await places();
    const moved = Object.keys(before).filter((key) => after[key] !== undefined && before[key] !== after[key]);
    check(!moved.length, `${what}: these move under the mouse: ${moved.join(', ')}`);
  };
  const says = (text) => () => page.getByRole('status').filter({ hasText: text });
  await fresh();
  await row(8).hover();
  await still('One more needs you', () => set(8, NEEDS), says('1 more needs you.'));
  check(await area('working').locator('[data-row="task 8"]').getByText('Ready for you').isVisible(), 'A row that stands still does not get its new words');
  const waiting = await page.locator('main[data-large] [data-needs]').count();
  const reached = new Set();
  for (let i = 0; i < waiting; i++) {
    await page.keyboard.press('n');
    reached.add(await page.evaluate(() => document.activeElement.closest('[data-row]')?.dataset.row));
  }
  check(reached.has('task 8') && reached.size === waiting, `N does not come to a task that needs you and still stands under At work, only to ${[...reached].join(', ')}`);
  await still('One that needed you works again, and one is gone', () => tasks((all) => all.filter(({ id }) => id !== 9).map((task) => (task.id === 8 ? { ...task, ...NEEDS } : task.id === 5 ? { ...task, ...WORKS } : task))), () => row(5).getByText('Working'));
  await leaves();
  await area('needs').locator('[data-row="task 8"]').waitFor({ timeout: 3_000 }).catch(() => check(false, 'After the mouse left, a task that needs you is not in the large area'));
  check((await area('needs').locator('[data-row="task 5"]').count()) === 0 && !(await says('needs you.')().count()), 'After the mouse left, the board still stands as it was');
  // The first one that needs you must not push away what you point at.
  only(0);
  await page.go('');
  await main.waitFor();
  await area('working').locator('[data-row]').first().hover();
  await still('The first one needs you', () => tasks((all) => all.map((task) => (task.id === 16 ? { ...task, ...NEEDS } : task.alert === 'grey' ? task : { ...task, ...WORKS }))), says('1 more needs you.'));
  check((await main.getAttribute('data-large')) === 'working', 'Another area gets large under the mouse');
  await leaves();
  await page.locator('main[data-large=needs]').waitFor({ timeout: 3_000 }).catch(() => check(false, 'After the mouse left, what needs you is not large'));

  // The keyboard: N goes from one that needs you to the next, and stays with a task that changes its area.
  await fresh();
  const at = () => page.evaluate(() => document.activeElement.closest('[data-row]')?.dataset.row);
  const order = await area('needs').locator('[data-row]').evaluateAll((all) => all.map((one) => one.dataset.row));
  await page.keyboard.press('n');
  const first = await at();
  await page.keyboard.press('n');
  check(first === order[0] && (await at()) === order[1], `N goes to ${first} and ${await at()}, and not to ${order.slice(0, 2).join(' and ')}`);
  await row(8).getByRole('link').focus();
  set(8, NEEDS);
  await area('needs').locator('[data-row="task 8"]').waitFor({ timeout: 10_000 });
  check((await at()) === 'task 8', 'The keyboard loses a task that goes to another area');
  // It goes to a line that is closed.
  set(8, { open: false, state: 'done' });
  await area('needs').locator('[data-row="task 8"]').waitFor({ state: 'detached', timeout: 10_000 });
  check(/^\d+ older$/.test(await page.evaluate(() => document.activeElement.textContent)), 'The keyboard loses a task that went behind a closed line');
  // What you left with a click must not get the keyboard back.
  await fresh();
  await row(8).getByRole('link').focus();
  await page.getByRole('heading', { name: 'Quiet' }).click();
  await leaves();
  set(8, NEEDS);
  await area('needs').locator('[data-row="task 8"]').waitFor({ timeout: 10_000 });
  check(!(await at()), 'A task that you left takes the keyboard back');

  // A chat that you read stays open, also when it goes on.
  await fresh();
  await area('needs').getByRole('button').first().focus();
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog');
  await sheet.waitFor();
  chats((all) => ({ ...all, sessions: all.sessions.map((one) => (one.state === 'waiting' ? { ...one, state: 'idle' } : one)) }));
  await page.waitForTimeout(5_000);
  check(await sheet.isVisible(), 'A chat closes while you read it');
  // A private chat has no words here either. The server takes them away already, so this is the second lock.
  await page.keyboard.press('Escape');
  chats((all) => ({ ...all, sessions: all.sessions.map((one) => (one.state === 'waiting' && one.task === null ? { ...one, private: true, title: 'Secret title', asked: 'Secret question', said: 'Secret answer' } : one)) }));
  await page.go('');
  await area('needs').getByText('Private chat').first().waitFor();
  check(!(await page.getByText(/Secret/).count()), 'The words of a private chat are on the board');

  await main.getByText(/older$/).click();
  mkdirSync(join(WEB, '../../dist/proof'), { recursive: true });
  await fresh();
  await page.screenshot({ path: join(WEB, '../../dist/proof/importance-many.png') });
  only(1);
  await page.go('');
  await page.screenshot({ path: join(WEB, '../../dist/proof/importance-one.png') });
  only(0);
  await page.go('');
  await page.screenshot({ path: join(WEB, '../../dist/proof/importance-none.png') });
  check(!page.errors.length, `Importance errors: ${page.errors.join(' | ')}`);
  await page.context().close();
}

// Slice 16: the settings. What it saves it puts back.
async function settings(demo) {
  await Promise.all([saving, ownFirst, everyStrategy, theI, slideOrScroll, oldDraft, wrongValues, twoAtOnce, twoTabs, oddWays, onPhones, otherAnswers].map((one) => one(demo)));
  // It saves General, so nothing else may do that meanwhile.
  await compacting(demo);
}
const saveButton = (page) => page.getByRole('button', { name: 'Save', exact: true });
const canSave = async (page) => (await saveButton(page).getAttribute('aria-disabled')) === null;
const inFile = (page, id) => page.evaluate(async (wanted) => (await (await fetch('/api/settings')).json()).projects.find((one) => one.id === wanted), id);
const saved = (page) => page.getByRole('status').filter({ hasText: /^Saved\./ }).waitFor({ timeout: 10_000 });
/** The page has asked again, and shows the answer. */
async function refreshed(page) {
  await page.waitForResponse((answer) => answer.url().endsWith('/api/settings'), { timeout: 15_000 });
  await page.waitForTimeout(100);
}

async function saving(demo) {
  const page = await openPage(demo, WIDE);
  await page.go('#/settings/shop');
  check(!(await canSave(page)), 'You can save settings that you did not change');
  const old = (await inFile(page, 'shop')).project;
  const merge = page.getByRole('radiogroup', { name: 'Merge strategy' });
  await merge.getByRole('radio', { name: 'By hand' }).check();
  await page.getByRole('button', { name: 'Add a check' }).click();
  await page.waitForTimeout(100);
  // The first field of the new check has the keyboard.
  await page.keyboard.type('Links');
  const added = page.getByRole('listitem', { name: 'Links' });
  await added.getByLabel('Command').fill('npm run links');
  await added.getByLabel('Command').press('Enter');
  await saved(page);
  check(!(await canSave(page)), 'After a save you can save again');
  await page.go('#/settings/shop');
  check(await merge.getByRole('radio', { name: 'By hand' }).isChecked(), 'The merge strategy is not what you saved after the page loads again');
  check((await added.getByLabel('Command').inputValue()) === 'npm run links', 'The check that you saved is gone after the page loads again');
  const { project } = await inFile(page, 'shop');
  check(project.merge === 'hand' && project.checks.at(-1).run === 'npm run links', `The file says ${JSON.stringify(project)}`);
  await merge.getByRole('radio', { name: /^Same as General/ }).check();
  await page.getByRole('button', { name: 'Remove Links' }).click();
  await saveButton(page).click();
  await saved(page);
  check(JSON.stringify((await inFile(page, 'shop')).project) === JSON.stringify(old), 'The settings are not what they were before the check');

  await page.go('#/settings');
  const agents = page.getByRole('textbox', { name: 'Agents at once' });
  const before = await agents.inputValue();
  for (const number of ['4', before]) {
    await agents.fill(number);
    await saveButton(page).click();
    await saved(page);
    await page.go('#/settings');
    check((await agents.inputValue()) === number, `Agents at once is not the ${number} that you saved`);
  }
  check(!page.errors.length, `Settings errors: ${page.errors.join(' | ')}`);
  await page.context().close();
}

/** A project follows General, until it has a value of its own. */
async function ownFirst(demo) {
  const page = await openPage(demo, WIDE);
  const answer = await page.answer('/api/settings', (all) => all);
  answer((all) => ({ ...all, inUse: { ...all.inUse, merge: 'hand', silent_minutes: 25 }, projects: all.projects.map(({ project: { merge: _, silent_minutes: __, ...project }, ...one }) => ({ ...one, project })) }));
  let sent;
  await page.route('**/api/settings/projects/gamerank', async (route) => {
    sent = route.request().postDataJSON().project;
    await route.fulfill({ status: 400, body: 'Not now' });
  });
  const save = async () => {
    sent = undefined;
    await saveButton(page).click();
    await page.getByText('Not now').waitFor({ timeout: 10_000 });
    return sent;
  };
  await page.go('#/settings/gamerank');
  const merge = page.getByRole('radiogroup', { name: 'Merge strategy' });
  const silent = page.getByRole('textbox', { name: 'Silent minutes' });
  const slider = page.getByRole('slider', { name: 'Silent minutes, slider' });
  check(await merge.getByRole('radio', { name: 'Same as General: By hand' }).isChecked(), 'A project without a merge strategy does not say that it follows General');
  check((await silent.inputValue()) === '' && (await slider.getAttribute('aria-valuenow')) === '25', 'A project without silent minutes does not show those of General');
  await slider.press('ArrowRight');
  check((await silent.inputValue()) === '26', `The slider puts ${await silent.inputValue()} in the field`);
  await silent.fill('40');
  check((await slider.getAttribute('aria-valuenow')) === '40', 'The slider does not follow the field');
  await silent.fill('90');
  check((await slider.getAttribute('aria-valuenow')) === '60' && (await silent.inputValue()) === '90', 'You can not type more than the slider goes');
  await merge.getByRole('radio', { name: 'Merge on this computer', exact: true }).check();
  const own = await save();
  check(own.merge === 'lgtm' && own.silent_minutes === 90, `The own values of a project are sent as ${JSON.stringify(own)}`);
  await merge.getByRole('radio', { name: 'Same as General: By hand' }).check();
  await page.getByRole('button', { name: 'Use General' }).press('Enter');
  check(await silent.evaluate((one) => one === document.activeElement), 'Going back to General loses your place');
  await page.getByRole('textbox', { name: 'Name', exact: true }).first().fill('Games');
  const back = await save();
  check(!('merge' in back) && !('silent_minutes' in back), `A project that goes back to General is sent as ${JSON.stringify(back)}`);
  await page.context().close();
}

/** Every way to merge can be chosen, and what counts only for a pull request shows only then. */
async function everyStrategy(demo) {
  for (const size of [WIDE, PHONE]) {
    const page = await openPage(demo, size);
    const where = sizeName(size);
    let sent;
    await page.route('**/api/settings/projects/gamerank', async (route) => {
      sent = route.request().postDataJSON().project;
      await route.fulfill({ status: 400, body: 'Not now' });
    });
    await page.answer('/api/settings', (all) => ({ ...all, inUse: { ...all.inUse, pull_request: { then: 'you', how: 'squash' } } }));
    await page.go('#/settings/gamerank');
    const group = (name) => page.getByRole('radiogroup', { name });
    const names = await group('Merge strategy').getByRole('radio').evaluateAll((all) => all.map((one) => document.getElementById(one.getAttribute('aria-labelledby')).textContent));
    check(names.join('|') === 'Same as General: Merge on this computer|Merge on this computer|Merge here and push to origin|Pull request on GitHub|Push the branch only|By hand', `${where}: the merge strategies are ${names.join('|')}`);
    check(await group('Merge strategy').getByText('This can put your site live.').first().isVisible(), `${where}: nothing warns that a push can put the site live`);
    const [then, how] = [group('After the pull request opens'), group('How lgtm merges it')];
    check(!(await then.count()) && !(await how.count()), `${where}: the choices about a pull request show without one`);
    await group('Merge strategy').getByRole('radio', { name: 'Pull request on GitHub' }).check();
    check((await then.getByRole('radio', { name: 'Same as General: You merge it on GitHub' }).isChecked()) && !(await how.count()), `${where}: a pull request does not begin with what General says`);
    await then.getByRole('radio', { name: 'lgtm merges it when its checks are green', exact: true }).check();
    check(await how.getByRole('radio', { name: 'Same as General: Squash' }).isChecked(), `${where}: how lgtm merges does not follow General`);
    await how.getByRole('radio', { name: 'Rebase' }).check();
    check(size === WIDE || !(await smallTargets(page)).length, `${where}: Settings has small targets: ${(await smallTargets(page)).join(' | ')}`);
    await then.scrollIntoViewIfNeeded();
    mkdirSync(join(WEB, '../../dist/proof'), { recursive: true });
    await page.screenshot({ path: join(WEB, `../../dist/proof/strategies-${size === WIDE ? 'desk' : 'phone'}.png`), fullPage: true });
    await saveButton(page).click();
    await page.getByText('Not now').waitFor({ timeout: 10_000 });
    check(sent.merge === 'pull-request' && JSON.stringify(sent.pull_request) === '{"then":"checks","how":"rebase"}', `${where}: the choices are sent as ${JSON.stringify(sent)}`);
    check(!page.errors.filter((one) => !one.includes('400')).length, `${where} strategy errors: ${page.errors.join(' | ')}`);
    await page.context().close();
  }
}

/** What something means is behind an i, for a mouse, a finger and the keyboard. */
async function theI(demo) {
  const TEXT = 'When a project has this many open tasks, a new one waits on the page Queue. It starts by itself when there is room.';
  for (const size of [WIDE, PHONE]) {
    const page = await openPage(demo, size);
    const where = sizeName(size);
    await page.go('#/settings');
    const i = page.getByRole('button', { name: 'About Open tasks per project' });
    const said = page.getByRole('dialog').getByText(TEXT);
    const isOpen = async (open, what) => said.waitFor({ state: open ? 'visible' : 'detached', timeout: 3_000 }).catch(() => check(false, `${where}: ${what}`));
    check((await page.getByRole('textbox', { name: 'Open tasks per project' }).evaluate((one) => document.getElementById(one.getAttribute('aria-describedby'))?.textContent)) === TEXT, `${where}: a screen reader does not hear what the field means`);
    for (const [field, means] of [[page.getByRole('radiogroup', { name: 'Merge strategy' }), 'What happens with the work'], [page.getByRole('combobox', { name: 'Who works on a task' }), 'The agents and steps'], [page.getByRole('region', { name: '.env files' }), 'They often hold the keys']]) {
      const hears = await field.evaluate((one) => (one.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent).join(' '));
      check(hears.includes(means), `${where}: a screen reader hears only "${hears}"`);
    }
    if (size === WIDE) {
      await i.hover();
      await isOpen(true, 'a mouse on the i shows nothing');
      await page.mouse.move(5, 5);
      await isOpen(false, 'what the i says stays after the mouse has gone');
      await i.click();
      await page.mouse.move(5, 5);
      await page.waitForTimeout(400);
      await isOpen(true, 'what the i says goes away after a click');
    } else {
      await i.tap();
      await isOpen(true, 'a tap on the i shows nothing');
      await page.getByRole('heading', { name: 'Merge strategy' }).tap();
    }
    await page.keyboard.press('Escape');
    await isOpen(false, 'what the i says does not close');
    await i.focus();
    await page.keyboard.press('Enter');
    await isOpen(true, 'Enter on the i shows nothing');
    await page.keyboard.press('Escape');
    await isOpen(false, 'Escape does not close what the i says');
    // The i of a choice must not choose it.
    await page.getByRole('button', { name: 'About By hand' }).click();
    check(!(await page.getByRole('radio', { name: 'By hand' }).isChecked()), `${where}: the i of a choice also chooses it`);
    check(!page.errors.length, `${where} i errors: ${page.errors.join(' | ')}`);
    await page.context().close();
  }
}

/** A finger that scrolls changes nothing, and one that goes sideways does. */
async function slideOrScroll(demo) {
  const page = await openPage(demo, PHONE);
  await page.go('#/settings');
  const silent = page.getByRole('textbox', { name: 'Silent minutes' });
  const slider = page.locator('[data-slot=slider]').filter({ has: page.getByRole('slider', { name: 'Silent minutes, slider' }) });
  await slider.scrollIntoViewIfNeeded();
  const finger = await page.context().newCDPSession(page);
  const top = () => slider.evaluate((one) => one.getBoundingClientRect().top);
  const swipe = async (dx, dy) => {
    const { x, y, width, height } = await slider.boundingBox();
    const at = (part) => [{ x: x + width / 2 + dx * part, y: y + height / 2 + dy * part }];
    await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
    for (let step = 1; step <= 10; step++) await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(step / 10) });
    await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(300);
  };
  const [old, before] = [await silent.inputValue(), await top()];
  await swipe(0, -150);
  check((await silent.inputValue()) === old, `Scrolling over a slider changes it from ${old} to ${await silent.inputValue()}`);
  check(before - (await top()) > 50, 'You can not scroll the page from a slider');
  await slider.scrollIntoViewIfNeeded();
  await swipe(80, 0);
  check(Number(await silent.inputValue()) > 30, `A finger that slides sideways leaves the slider at ${await silent.inputValue()}`);
  await page.context().close();
}

/** What you typed before an update of lgtm lacks what is new. */
async function oldDraft(demo) {
  const page = await openPage(demo, WIDE);
  await page.go('#/settings/gamerank');
  const name = page.getByRole('textbox', { name: 'Name', exact: true }).first();
  await name.fill('Old words');
  await page.evaluate(() => {
    const [key] = Object.keys(localStorage).filter((one) => one.endsWith('settings.drafts'));
    const drafts = JSON.parse(localStorage.getItem(key));
    for (const text of [drafts.gamerank.text, drafts.gamerank.from]) for (const field of ['open_tasks_per_project', 'silent_minutes']) delete text[field];
    localStorage.setItem(key, JSON.stringify(drafts));
  });
  await page.go('#/settings/gamerank');
  let sent;
  await page.route('**/api/settings/projects/gamerank', async (route) => {
    sent = route.request().postDataJSON().project;
    await route.fulfill({ status: 400, body: 'Not now' });
  });
  await saveButton(page).click();
  await page.getByText('Not now').waitFor({ timeout: 10_000 }).catch(() => {});
  check(sent?.name === 'Old words', 'What you typed before an update can not be saved');
  await page.context().close();
}

async function wrongValues(demo) {
  const page = await openPage(demo, WIDE);
  const besideOf = (field) => field.evaluate((one) => one.getAttribute('aria-invalid') === 'true' && one.getAttribute('aria-describedby').split(' ').map((id) => document.getElementById(id).textContent).join(' '));
  await page.go('#/settings/gamerank');
  const minutes = page.getByRole('listitem', { name: 'Tests' }).getByLabel('Minutes', { exact: true });
  await minutes.fill('two');
  await saveButton(page).click();
  check(String(await besideOf(minutes)).endsWith('Use a number above 0.'), `Beside wrong minutes stands ${await besideOf(minutes)}`);
  check(await minutes.evaluate((one) => one === document.activeElement), 'A save that did not work does not go to the field');
  await minutes.fill('1');
  check(!(await besideOf(minutes)), 'A field that you corrected still says that it is wrong');

  // This rule only the server knows.
  const command = page.getByRole('listitem', { name: 'Tests' }).getByLabel('Command');
  const name = page.getByLabel('Name', { exact: true }).first();
  await name.fill('My games');
  await command.fill('');
  await saveButton(page).click();
  await page.getByText('1 thing to fix.').waitFor({ timeout: 10_000 });
  check((await besideOf(command)) === 'Must not be empty.', `Beside an empty command stands ${await besideOf(command)}`);
  check((await name.inputValue()) === 'My games', 'A save that did not work loses what you typed');

  await refreshed(page);
  check((await name.inputValue()) === 'My games', 'New data takes away what you typed');
  const list = page.getByRole('complementary', { name: 'Settings of' });
  await list.getByRole('link', { name: /^General/ }).click();
  await page.getByRole('textbox', { name: 'Agents at once' }).waitFor();
  check((await list.getByRole('link', { name: /^gamerank/ }).textContent()).includes('Not saved'), 'The list does not say which project is not saved');
  await list.getByRole('link', { name: /^gamerank/ }).click();
  check((await name.inputValue()) === 'My games', 'What you typed is lost when you go to other settings and back');
  await page.go('#/settings/gamerank');
  check((await name.inputValue()) === 'My games', 'What you typed is lost when the page loads again');
  await page.getByRole('button', { name: 'Undo changes' }).click();
  check((await name.inputValue()) === 'gamerank' && !(await canSave(page)), 'Undo changes does not go back to the file');
  await page.context().close();
}

/** Somebody else changes the file while you do. */
async function twoAtOnce(demo) {
  const page = await openPage(demo, WIDE);
  await page.go('#/settings/reff-menu');
  const change = (what) => page.evaluate(async (more) => {
    const { version, project } = (await (await fetch('/api/settings')).json()).projects.find(({ id }) => id === 'reff-menu');
    const answer = await fetch('/api/settings/projects/reff-menu', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ version, project: { ...project, ...more } }) });
    if (!answer.ok) throw new Error(await answer.text());
  }, what);
  const { name, team } = (await inFile(page, 'reff-menu')).project;
  // The page must hear of it from its own save, and not from its regular look.
  await page.getByLabel('Name', { exact: true }).first().fill('Menu');
  await change({ team: 'research' });
  await saveButton(page).click();
  const again = page.getByRole('button', { name: 'Load it again' });
  await again.waitFor({ timeout: 10_000 });
  check((await inFile(page, 'reff-menu')).project.name === name, 'A save overwrote what somebody else saved meanwhile');
  await again.click();
  check((await page.getByLabel('Name', { exact: true }).first().inputValue()) === 'Menu', 'Loading a changed file again loses what you typed');
  check((await page.getByRole('combobox').inputValue()) === 'research', 'Loading a changed file again does not show what changed');
  await saveButton(page).click();
  await saved(page);
  const { project } = await inFile(page, 'reff-menu');
  check(project.name === 'Menu' && project.team === 'research', `After both changes the file says ${project.name} and ${project.team}`);
  await change({ name, team });
  await page.context().close();
}

/** What you type is in every tab of this browser, so none of them saves what it does not show. */
async function twoTabs(demo) {
  const one = await openPage(demo, WIDE);
  await one.go('#/settings');
  const other = await one.context().newPage();
  await other.goto(`${demo.base}/#/settings`);
  const wiki = (page) => page.getByRole('textbox', { name: 'Wiki folder (optional)' });
  await wiki(other).waitFor();
  // Chrome slows a tab down while another one is in front.
  await one.bringToFront();
  const old = await wiki(one).inputValue();
  await wiki(one).fill('C:/two tabs');
  await other.bringToFront();
  await other.waitForFunction(() => [...document.querySelectorAll('input')].some(({ value }) => value === 'C:/two tabs'), null, { timeout: 5_000 }).catch(() => check(false, 'Another tab does not show what you typed'));
  await other.getByRole('button', { name: 'Undo changes' }).click();
  await one.bringToFront();
  await one.getByRole('button', { name: 'Undo changes' }).waitFor({ state: 'detached', timeout: 5_000 }).catch(() => check(false, 'A tab still offers changes that you undid in another one'));
  check((await wiki(one).inputValue()) === old && !(await canSave(one)), 'A tab still shows changes that you undid in another one');
  await one.context().close();
}

async function oddWays(demo) {
  const page = await openPage(demo, NARROW);
  for (const hash of ['#/settings/%', '#/teams/%']) {
    await page.go(hash);
    check(await page.getByRole('link', { name: 'Settings', exact: true }).isVisible(), `${hash} breaks the page`);
  }
  await page.go('#/settings/gamerank');
  const menu = page.locator('h2 button');
  await menu.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menuitem', { name: /^shop/ }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'shop' }).waitFor();
  await page.waitForTimeout(200);
  check(await menu.evaluate((one) => one === document.activeElement), 'Choosing a project with the keyboard loses your place');

  await page.go('#/settings');
  const [wiki, silent] = [page.getByRole('textbox', { name: 'Wiki folder (optional)' }), page.getByRole('textbox', { name: 'Silent minutes' })];
  await wiki.fill('C:/old words');
  await page.getByRole('button', { name: 'Undo changes' }).click();
  await silent.fill('77');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  check((await wiki.inputValue()) === 'C:/old words' && (await silent.inputValue()) === '77', 'Undo takes away what you typed after it');
  // A slow answer: what you are saving can't be undone meanwhile. The server never gets it.
  let sent = 0;
  await page.route('**/api/settings/general', async (route) => {
    sent++;
    await new Promise((done) => setTimeout(done, 1_000));
    await route.fulfill({ status: 400, body: 'Not now' });
  });
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ห', code: 'KeyS', ctrlKey: true, cancelable: true })));
  const undo = page.getByRole('button', { name: 'Undo changes' });
  await page.waitForTimeout(200);
  await undo.click({ force: true });
  check((await silent.inputValue()) === '77', 'You can undo changes while they are being saved');
  await page.getByText('Not now').waitFor({ timeout: 10_000 });
  check(sent === 1, `Ctrl+S on a Thai keyboard sent ${sent} saves`);
  await undo.click();
  check(!page.errors.filter((one) => !one.includes('400')).length, `Settings errors: ${page.errors.join(' | ')}`);
  await page.context().close();
}

async function compacting(demo) {
  for (const size of [WIDE, PHONE]) {
    const page = await openPage(demo, size);
    const where = sizeName(size);
    const inGeneral = () => page.evaluate(async () => (await (await fetch('/api/settings')).json()).general.settings.compact_at ?? null);
    await page.go('#/settings');
    const field = page.getByRole('textbox', { name: 'Compact at, in thousand tokens (optional)' });
    check((await field.inputValue()) === '' && (await inGeneral()) === null, `${where}: Claude does not decide at first when agents compact`);
    await field.fill('50');
    await saveButton(page).click();
    await page.getByText('Use a number from 100 to 1000. It counts in thousands of tokens.').waitFor({ timeout: 5_000 });
    await page.getByRole('textbox', { name: 'Wiki folder (optional)' }).scrollIntoViewIfNeeded();
    mkdirSync(join(WEB, '../../dist/proof'), { recursive: true });
    await page.screenshot({ path: join(WEB, `../../dist/proof/compact-${size === WIDE ? 'desk' : 'phone'}.png`) });
    await field.fill('200');
    await saveButton(page).click();
    await saved(page);
    check((await inGeneral()) === 200_000, `${where}: 200 thousand tokens are saved as ${await inGeneral()}`);
    await page.getByRole('button', { name: 'Let Claude decide' }).click();
    check((await page.getByRole('slider', { name: 'Compact at, in thousand tokens (optional), slider' }).getAttribute('aria-valuetext')) === "Claude's own size", `${where}: the slider of an empty size says a number`);
    await saveButton(page).click();
    await saved(page);
    check((await inGeneral()) === null, `${where}: the size stays after you took it away: ${await inGeneral()}`);
    check(!page.errors.filter((one) => !one.includes('400')).length, `${where} errors with the size: ${page.errors.join(' | ')}`);
    await page.context().close();
  }
}

async function onPhones(demo) {
  for (const size of [THIN, PHONE]) {
    const page = await openPage(demo, size);
    for (const hash of ['#/settings', '#/settings/shop']) {
      await page.go(hash);
      if (hash.endsWith('shop')) {
        for (const add of ['Add a check', 'Add a script', 'Add a risky change']) await page.getByRole('button', { name: add }).tap();
        await page.getByRole('checkbox', { name: 'lgtm can start the site of this project' }).tap();
      }
      const where = `${sizeName(size)} ${hash}`;
      const over = await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('main, main *, nav a')].filter((one) => one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).display !== 'inline' && !one.closest('.sr-only') && getComputedStyle(one).overflowX !== 'hidden').map((one) => `${one.tagName} ${one.textContent.slice(0, 30)}`));
      check(!over.length, `${where} is wider than the window: ${over.join(' | ')}`);
      const small = await smallTargets(page);
      check(!small.length, `${where} has small targets: ${small.join(' | ')}`);
      const way = await wayToSettings(page);
      check(!way, `${where} has no way to Settings: ${way}`);
    }
    // A trial tap says when something lies over the button.
    await page.getByRole('button', { name: 'Remove the new script' }).tap();
    await page.getByText('The script is removed.').waitFor();
    for (const button of [saveButton(page), page.getByRole('button', { name: 'Undo changes' })]) await button.tap({ trial: true, timeout: 2_000 }).catch(() => check(false, `${sizeName(size)}: the words about what you removed lie over the buttons to save`));
    await page.getByRole('button', { name: 'Undo', exact: true }).tap();
    check((await page.getByRole('button', { name: 'Remove the new script' }).count()) === 1, 'Undo does not bring back what you removed');
    await page.getByRole('heading', { name: 'shop' }).getByRole('button').tap();
    await page.getByRole('menuitem', { name: /^General/ }).tap();
    await page.getByRole('textbox', { name: 'Agents at once' }).waitFor();
    check(!page.errors.length, `Settings on a phone errors: ${page.errors.join(' | ')}`);
    await page.context().close();
  }
}

/** What the demo itself never says: locks, files with a mistake, and no projects. */
async function otherAnswers(demo) {
  const page = await openPage(demo, WIDE);
  const LOCK = 'What has a lock can be changed only on the computer that lgtm runs on.';
  const part = (name) => page.getByRole('region', { name, exact: true });
  await page.go('#/settings/shop');
  check(!(await page.getByText(LOCK).count()) && !(await page.getByRole('img', { name: 'Locked' }).count()), 'On its own computer Settings shows a lock');
  const risky = { name: 'Changes the database', files: ['db/**'], database: true };
  const change = await page.answer('/api/settings', (all) => ({ ...all, locked: { general: ['wiki'], project: ['risky'] }, projects: all.projects.map((one) => ({ ...one, project: { ...one.project, risky: [risky] } })) }));
  await page.go('#/settings/shop');
  check(await page.getByText(LOCK).isVisible(), 'Nothing says where you can change what is locked');
  check((await part('Risky changes').getByText('db/**').isVisible()) && !(await part('Risky changes').locator('input:enabled, textarea, button:not([aria-label^="About "])').count()), 'What is locked is not shown, or can be changed');
  check((await part('Checks').getByRole('button', { name: 'Add a check' }).count()) === 1, 'What is not locked can not be changed');

  const mistake = { version: 'x', problem: 'settings.yaml, line 2: agents_at_once: use a whole number, 1 or more' };
  change((all) => ({ ...all, general: { ...mistake, settings: null }, projects: all.projects.map((one) => ({ ...one, ...mistake, project: null })) }));
  for (const hash of ['#/settings', '#/settings/shop']) {
    await page.go(hash);
    check((await page.getByText(mistake.problem).isVisible()) && !(await page.locator('main form').count()), `${hash} with a mistake in its file does not show the mistake alone`);
  }
  change((all) => ({ ...all, projects: [] }));
  await page.go('#/settings');
  check(await page.getByText('No projects yet. One appears here when the first task starts in its folder.').isVisible(), 'Without projects Settings does not say where they come from');
  check(!page.errors.length, `Settings errors: ${page.errors.join(' | ')}`);
  await page.context().close();

  const far = await openPage(demo, PHONE, { away: true });
  await far.go('#/settings');
  await far.answer('/api/settings', (all) => ({ ...all, general: { ...all.general, settings: { ...all.general.settings, tailscale: true } } }));
  await far.go('#/settings');
  const warning = far.getByText("This device then can't open lgtm any more");
  check(!(await warning.count()), 'Settings warns before you turn Tailscale off');
  await far.getByRole('switch', { name: 'Open lgtm from your other devices with Tailscale' }).tap();
  check((await warning.isVisible()) && (await canSave(far)), 'On another device nothing says that turning Tailscale off closes lgtm there, or you can not do it');
  await far.context().close();
}

// Slice 17: how approved work reaches main, on the page of a task.
const PR = { kind: 'pull-request', how: 'merge' };
async function landings(demo) {
  await Promise.all([PHONE, THIN, DESK].flatMap((size) => [yesOfEach(demo, size), waitsAtOrigin(demo, size)]));
}

async function yesOfEach(demo, size) {
  const page = await openPage(demo, size);
  const where = sizeName(size);
  const change = await page.answer('/api/tasks/12', (review) => review);
  for (const [landing, button, means] of [
    [{ kind: 'here' }, 'Approve and merge', 'It does not push.'],
    [{ kind: 'push' }, 'Approve, merge and push', 'pushes main to origin'],
    [{ kind: 'branch' }, 'Approve and push the branch', 'pushes only the branch'],
    [{ ...PR, then: 'you' }, 'Approve and open a PR', 'You merge it on GitHub.'],
    [{ ...PR, then: 'checks' }, 'Approve and open a PR', 'merges it when the checks on GitHub are green'],
    [null, 'Approve', 'You merge it yourself.'],
  ]) {
    change((review) => ({ ...review, landing, goesAlong: landing?.kind === 'push' ? ['a1b2c3d Fix the menu', 'd4e5f6a New colours'] : [] }));
    await page.go('#/task/12');
    const yes = bar(page).getByRole('button', { name: button, exact: true });
    check(await yes.isVisible(), `${where}: ${JSON.stringify(landing)} has no button "${button}"`);
    check(await page.getByText(means).first().isVisible(), `${where}: ${JSON.stringify(landing)} does not say "${means}"`);
    const cut = await bar(page).getByRole('button').evaluateAll((all) => all.filter((one) => one.scrollWidth > one.clientWidth + 1 || one.scrollHeight > one.clientHeight + 1).map((one) => one.textContent));
    check(!cut.length, `${where}: the words do not fit in ${cut.join(' and ')}`);
    check((await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `${where}: ${button} makes the page scroll sideways`);
    if (landing?.kind === 'push') {
      await page.getByRole('button', { name: '2 other commits go to origin too' }).click();
      check(await page.getByRole('dialog').getByText('a1b2c3d Fix the menu').isVisible(), `${where}: the commits that go along are not named`);
      await page.keyboard.press('Escape');
    }
    await page.screenshot({ path: join(WEB, `../../dist/proof/yes-${landing?.kind ?? 'hand'}-${size.width}.png`) });
  }
  check(!page.errors.length, `${where} yes errors: ${page.errors.join(' | ')}`);
  await page.context().close();
}

/** The page of a task as it is after your yes, while its pull request waits. */
const atOrigin = (more) => (review) => ({
  ...review, state: 'away', isAway: true, yourTurn: false, alert: 'amber', now: 'Pull request #12 waits until you merge it on GitHub', landing: { ...PR, then: 'you' }, changeStep: 'do',
  pullRequest: { number: 12, url: 'https://github.com/me/shop/pull/12' }, inShort: { ...review.inShort, needed: { text: 'Pull request #12 waits until you merge it on GitHub', kind: 'look' } }, ...more,
});

async function waitsAtOrigin(demo, size) {
  const page = await openPage(demo, size);
  const where = sizeName(size);
  const sent = await sentBy(page);
  const change = await page.answer('/api/tasks/12', atOrigin({}));
  await page.go('#/task/12');
  check(await page.getByText('Pull request #12 waits until you merge it on GitHub').first().isVisible(), `${where}: the page does not say what the work waits for`);
  const link = page.getByRole('link', { name: 'Pull request #12' });
  check((await link.getAttribute('href')) === 'https://github.com/me/shop/pull/12' && (await link.getAttribute('rel')) === 'noreferrer', `${where}: there is no way to the pull request`);
  await page.screenshot({ path: join(WEB, `../../dist/proof/away-${size.width}.png`) });
  await bar(page).getByRole('button', { name: 'Send it back' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Send it back' }).click({ force: true });
  check(!sent.length, `${where}: work goes back without a word why`);
  await sheet.getByRole('textbox').fill('Use the short name');
  check(size === DESK || !(await smallTargets(page)).length, `${where}: sending back has small targets`);
  await sheet.getByRole('button', { name: 'Send it back' }).dblclick();
  await page.waitForTimeout(300);
  check(sent.join() === '/api/tasks/12/retry {"why":"Use the short name"}', `${where}: sending back sent ${sent.join(' | ')}`);

  // The work comes to origin once more while this page stays open.
  change((review) => ({ ...review, state: 'running', isAway: false, yourTurn: false }));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await bar(page).getByRole('button', { name: 'Send it back' }).waitFor({ state: 'detached' });
  change(atOrigin({}));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await bar(page).getByRole('button', { name: 'Send it back' }).waitFor();
  check(!(await page.getByRole('dialog').count()), `${where}: the sheet to send work back opens again by itself`);

  // The same page stays open from your yes until the pull request is there.
  change((review) => ({ ...review, landing: { ...PR, then: 'you' } }));
  await page.route('**/api/tasks/12/approve', (route) => route.fulfill({ status: 204 }));
  await page.go('#/task/12');
  await page.waitForTimeout(AWAKE);
  await bar(page).getByRole('button', { name: 'Approve and open a PR' }).click();
  change(atOrigin({}));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  check(await bar(page).getByRole('button', { name: 'Send it back' }).waitFor({ timeout: 10_000 }).then(() => true, () => false), `${where}: right after your yes the work can not be sent back`);

  // After the end only the link is left.
  change(atOrigin({ state: 'done', isAway: false, open: false, alert: 'grey', now: 'Done, and merged on GitHub' }));
  await page.go('#/task/12');
  check((await link.isVisible()) && !(await page.getByRole('button', { name: 'Send it back' }).count()), `${where}: a merged pull request can not be opened, or can still be sent back`);
  check(!page.errors.length, `${where} origin errors: ${page.errors.join(' | ')}`);
  await page.context().close();
}

// Slice 18: the queue.
const QUEUED = 'ol > li';
async function queue(demo) {
  // Each of these changes the order in lgtm itself, so they go one after the other.
  for (const size of [PHONE, THIN, DESK]) await sorting(demo, size);
  await Promise.all([PHONE, DESK].map((size) => otherQueues(demo, size)));
}

async function sorting(demo, size) {
  const where = `${sizeName(size)} queue`;
  const page = await openPage(demo, size);
  await page.go('#/queue');
  const menu = page.getByRole('region', { name: 'reff-menu', exact: true });
  const titles = () => menu.locator(`${QUEUED} a[href^="#/task/"]`).allTextContents();
  const saved = () => page.evaluate(async () => (await (await fetch('/api/tasks')).json()).filter(({ project, queue }) => queue && project === 'reff-menu').sort((a, b) => a.queue.place - b.queue.place).map(({ id }) => id));
  const before = await titles();
  check(before.length === 3 && (await saved()).join() === '19,20,21', `${where} has no 3 tasks of reff-menu: ${before.join(' | ')}`);
  check(await menu.getByText('3 tasks are open. This project may have 3.').isVisible(), `${where} does not say how many tasks are open and may be`);
  check((await menu.getByRole('link', { name: 'Change the limit of reff-menu' }).getAttribute('href')) === '#/settings/reff-menu', `${where} has no way to the limit`);
  check((await menu.getByText('Waiting for task 7: prints the prices that the sheet gives').count()) === 1, `${where} does not say what a task waits for`);
  check((await menu.getByText('Goes next, when there is room.').count()) === 1, `${where} does not say which task goes next`);
  check(!(await page.locator('main .text-amber, main .text-red').count()), `${where} has a colour although you have nothing to do`);
  if (size.width < 640) {
    const small = await smallTargets(page);
    check(!small.length, `${where} has small targets: ${small.join(' | ')}`);
    const over = await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('main, main *, nav a')].filter((one) => one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).display !== 'inline' && !one.closest('.sr-only')).map((one) => `${one.tagName} ${one.textContent.slice(0, 30)}`));
    check(!over.length, `${where} is wider than the window: ${over.join(' | ')}`);
    const shut = await page.locator('[data-bar=tab] a').evaluateAll((all) => all.slice(1).filter((tab, i) => tab.getBoundingClientRect().left < all[i].getBoundingClientRect().right - 0.5).length);
    check(!shut, `${where}: ${shut} tabs lie over the one beside them`);
  } else check((await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Queue 4 in the queue' }).count()) === 1, `${where}: the sidebar does not say how many wait`);

  // Two moves with one button, so the keyboard must stay on it while its row goes down.
  const down = menu.getByRole('button', { name: `Move down: ${before[0]}` });
  if (size.width < 640) {
    await down.tap();
    await down.tap();
  } else {
    await down.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    check(await down.evaluate((one) => one === document.activeElement), `${where}: the keyboard is no longer on the button that moved the task`);
  }
  check((await titles()).join() === [before[1], before[2], before[0]].join(), `${where} shows another order after two moves down: ${(await titles()).join(' | ')}`);
  check((await down.getAttribute('aria-disabled')) === 'true' && (await menu.getByRole('status').textContent()) === `${before[0]} is at place 3 now.`, `${where} does not say that the task is the last one now`);
  await page.waitForTimeout(600);
  check((await saved()).join() === '20,21,19', `${where} did not save the order: ${(await saved()).join()}`);
  await page.go('#/queue');
  check((await titles()).join() === [before[1], before[2], before[0]].join(), `${where} forgets the order`);
  const up = menu.getByRole('button', { name: `Move up: ${before[0]}` });
  for (let i = 0; i < 2; i++) await (size.width < 640 ? up.tap() : up.click());
  await page.waitForTimeout(600);
  check((await saved()).join() === '19,20,21', `${where} did not bring the first task back: ${(await saved()).join()}`);
  check(!page.errors.length, `${where} errors: ${page.errors.join(' | ')}`);
  await page.context().close();
}

/** Removing, a task that can never start, one task and none. Nothing here reaches lgtm. */
async function otherQueues(demo, size) {
  const where = `${sizeName(size)} queue`;
  const page = await openPage(demo, size);
  const press = (button) => (size.width < 640 ? button.tap() : button.click());
  const sent = [];
  let gone = [];
  await page.route('**/api/queue/**', (route) => {
    sent.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
    gone = [21];
    return route.fulfill({ status: 204 });
  });
  const change = await page.answer('/api/tasks', (all) => all.filter(({ id }) => !gone.includes(id)));
  await page.go('#/queue');
  const remove = page.getByRole('button', { name: 'Remove: Show which dishes are hot' });
  await press(remove);
  await press(page.getByRole('dialog').getByRole('button', { name: 'Cancel' }));
  check(!sent.length && (await remove.evaluate((one) => one === document.activeElement)), `${where}: Cancel removes the task, or loses the keyboard`);
  await press(remove);
  await press(page.getByRole('dialog').getByRole('button', { name: 'Remove from the queue' }));
  await page.getByText('Task 21 is removed from the queue.').waitFor({ timeout: 5_000 });
  check(sent.join() === 'DELETE /api/queue/tasks/21' && !(await remove.count()), `${where}: removing sent ${sent.join(' | ')}, or the task is still there`);
  check(await page.getByRole('heading', { name: 'Queue', exact: true }).evaluate((one) => one === document.activeElement), `${where}: after removing the keyboard is nowhere`);

  // Task 3 was abandoned.
  change((all) => all.map((task) => (task.id === 20 ? { ...task, after: [3], alert: 'amber' } : task)).concat({ ...all.find(({ id }) => id === 1), id: 3, state: 'abandoned' }));
  await page.go('#/queue');
  check((await page.locator('main .text-amber').allTextContents()).join() === 'Task 3 was abandoned, so this task never starts.', `${where} does not say in colour that a task never starts`);
  check((await page.getByRole('button', { name: 'Stop waiting for task 3' }).count()) === 1, `${where} has no way out for a task that never starts`);

  change((all) => all.filter(({ id }) => id !== 19 && id !== 20 && id !== 21));
  await page.go('#/queue');
  const [up, down] = ['Move up', 'Move down'].map((name) => page.getByRole('button', { name: `${name}: Send a gift card by mail` }));
  check((await page.locator(`main ${QUEUED}`).count()) === 1 && (await up.getAttribute('aria-disabled')) === 'true' && (await down.getAttribute('aria-disabled')) === 'true', `${where} lets you move the only task`);

  change((all) => all.filter(({ queue }) => !queue));
  await page.go('#/queue');
  check((await page.getByText('The queue is empty').isVisible()) && !(await page.locator(`main ${QUEUED}`).count()), `${where} does not say that it is empty`);
  check(!page.errors.length, `${where} errors: ${page.errors.join(' | ')}`);
  await page.context().close();
}

/** Models that you choose faster than lgtm answers. The server is made up here, so it can be slow and refuse a choice. */
async function quickModels(demo, size) {
  const page = await openPage(demo, size);
  const where = sizeName(size);
  const later = (ms) => new Promise((done) => setTimeout(done, ms));
  const real = await page.evaluate(() => fetch('/api/tasks/5').then((got) => got.json()));
  const saved = { plan: null, review: null };
  let sent = [];
  let refused = '';
  let answersIn = 500;
  let savesIn = 400;
  await page.route('**/api/tasks/5', async (route) => {
    const json = { ...real, models: real.models.map((one) => ({ ...one, yours: saved[one.step] })) };
    await later(answersIn);
    // The page can be gone by then.
    await route.fulfill({ json }).catch(() => {});
  });
  await page.route('**/api/tasks/5/model', async (route) => {
    const { step, model } = route.request().postDataJSON();
    sent.push(`${step} ${model}`);
    const wait = savesIn;
    await later(wait);
    // The page gave up on this one.
    if (wait > 10_000) return route.abort().catch(() => {});
    if (`${step} ${model}` === refused) return route.fulfill({ status: 400, contentType: 'text/plain', body: 'The disk is full' });
    saved[step] = model;
    await route.fulfill({ status: 204 });
  });
  const dialog = page.getByRole('dialog');
  const modelOf = (step) => dialog.getByRole('combobox', { name: new RegExp(`^${step}, done by`) });
  const shown = async () => `${await modelOf('Plan').inputValue()} ${await modelOf('Code review').inputValue()}`;
  const kept = () => `${saved.plan} ${saved.review}`;
  const open = () => page.getByRole('button', { name: /Show all steps$/ }).filter({ visible: true }).first().click();
  const settled = () => page.waitForTimeout(3_500);
  await page.go('#/task/5');
  await open();

  await modelOf('Plan').selectOption('haiku');
  await page.waitForTimeout(300);
  await modelOf('Code review').selectOption('sonnet');
  check((await shown()) === 'haiku sonnet', `${where}: right after two quick choices the page shows ${await shown()}`);
  await settled();
  check(kept() === 'haiku sonnet' && (await shown()) === 'haiku sonnet', `${where}: of two quick choices lgtm keeps ${kept()}, and the page shows ${await shown()}`);

  await modelOf('Code review').selectOption({ index: 0 });
  await settled();
  sent = [];
  await modelOf('Code review').focus();
  for (const model of ['haiku', 'sonnet', 'opus']) {
    await page.keyboard.press('ArrowDown');
    check((await shown()) === `haiku ${model}`, `${where}: an arrow key to ${model} shows ${await shown()}`);
    await page.waitForTimeout(150);
  }
  await settled();
  check(kept() === 'haiku opus' && (await shown()) === 'haiku opus', `${where}: three quick arrow keys to opus keep ${kept()}, and the page shows ${await shown()}. It sent ${sent.join()}`);
  check(await modelOf('Code review').evaluate((one) => one === document.activeElement), `${where}: saving a model takes the focus away`);

  refused = 'review haiku';
  await modelOf('Code review').selectOption('haiku');
  await modelOf('Plan').selectOption('sonnet');
  await settled();
  check(kept() === 'sonnet opus' && (await shown()) === 'sonnet opus', `${where}: when one choice fails lgtm keeps ${kept()}, and the page shows ${await shown()}`);
  check(await dialog.getByText('haiku was not saved. The disk is full').isVisible(), `${where} does not say that a model was not saved`);
  mkdirSync(join(WEB, '../../dist/proof'), { recursive: true });
  await page.screenshot({ path: join(WEB, `../../dist/proof/models-not-saved-${size === WIDE ? 'desk' : 'phone'}.png`) });
  refused = '';
  await modelOf('Code review').selectOption('sonnet');
  check(!(await dialog.getByText('was not saved').count()), `${where}: an old problem stays beside a new choice`);
  await settled();

  // The page stays right when you close the steps at once, and when an answer from before the choice comes last.
  answersIn = 2_500;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForTimeout(100);
  answersIn = 200;
  await modelOf('Plan').selectOption('opus');
  await modelOf('Code review').selectOption('haiku');
  await modelOf('Code review').selectOption({ index: 0 });
  await dialog.getByRole('button', { name: 'Close' }).click();
  await open();
  check((await shown()) === 'opus ', `${where}: the steps that you open again show ${await shown()}`);
  await settled();
  check(kept() === 'opus null' && (await shown()) === 'opus ', `${where}: after an old answer lgtm keeps ${kept()}, and the page shows ${await shown()}`);

  // A failed choice shows on the page too, because the steps can be closed by then.
  refused = 'review haiku';
  await modelOf('Code review').selectOption('haiku');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await settled();
  const lost = page.getByRole('alert').filter({ hasText: 'Model for Code review: haiku was not saved. The disk is full' });
  check(await lost.isVisible(), `${where}: the page does not say that a model was not saved when the steps are closed`);
  await page.screenshot({ path: join(WEB, `../../dist/proof/models-not-saved-page-${size === WIDE ? 'desk' : 'phone'}.png`) });
  refused = '';
  await open();
  check(!(await lost.count()) && (await dialog.getByText('haiku was not saved. The disk is full').isVisible()), `${where}: the open steps do not say alone that a model was not saved`);
  await modelOf('Code review').selectOption('haiku');
  await settled();
  check(kept() === 'opus haiku' && !(await page.getByText('was not saved').count()), `${where}: a choice that you repeat keeps ${kept()}, and the page still says that it was not saved`);

  // You go to another page of lgtm while choices wait, and come back.
  const goTo = async (hash) => {
    if (await dialog.count()) await dialog.getByRole('button', { name: 'Close' }).click();
    await page.evaluate((to) => void (location.hash = to), hash);
    await page.waitForTimeout(200);
  };
  savesIn = 1_000;
  await modelOf('Plan').selectOption('haiku');
  await modelOf('Plan').selectOption('sonnet');
  await modelOf('Code review').selectOption('opus');
  await goTo('#/queue');
  await goTo('#/task/5');
  await open();
  check((await shown()) === 'sonnet opus', `${where}: with choices that still wait, the page that you come back to shows ${await shown()}`);
  await modelOf('Plan').selectOption('opus');
  await page.waitForTimeout(5_500);
  check(kept() === 'opus opus' && (await shown()) === 'opus opus', `${where}: after a visit to another page lgtm keeps ${kept()}, and the page shows ${await shown()}`);
  refused = 'review haiku';
  await modelOf('Code review').selectOption('haiku');
  await goTo('#/queue');
  await page.waitForTimeout(1_500);
  await goTo('#/task/5');
  await lost.waitFor({ timeout: 5_000 }).catch(() => {});
  check(await lost.isVisible(), `${where}: a choice that failed while you were on another page says nothing when you come back`);
  refused = '';
  await open();
  await modelOf('Code review').selectOption('haiku');
  await settled();

  // The browser can bring a page back that sent its choices while it went away. By then another window can have chosen again.
  await modelOf('Plan').selectOption('haiku');
  await modelOf('Plan').selectOption('sonnet');
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await settled();
  check(kept() === 'sonnet haiku' && (await shown()) === 'sonnet haiku', `${where}: a page that comes back shows ${await shown()}, and lgtm keeps ${kept()}`);
  saved.plan = 'opus';
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForTimeout(1_500);
  check((await shown()) === 'opus haiku', `${where}: after a choice in another window, a page that came back shows ${await shown()}`);

  // An answer that never comes does not hold up the next choice.
  if (size === WIDE) {
    savesIn = 11_000;
    await modelOf('Plan').selectOption('haiku');
    await page.waitForTimeout(200);
    savesIn = 400;
    await modelOf('Code review').selectOption('opus');
    await page.waitForTimeout(12_500);
    check(kept().endsWith(' opus') && (await shown()).endsWith(' opus'), `${where}: after an answer that never came lgtm keeps ${kept()}, and the page shows ${await shown()}`);
  }
  savesIn = 400;

  // The page loads slowly, and the next choice does not wait for that.
  answersIn = 3_000;
  sent = [];
  await modelOf('Plan').selectOption('haiku');
  await page.waitForTimeout(700);
  await modelOf('Code review').selectOption('sonnet');
  await page.waitForTimeout(300);
  check(sent.join() === 'plan haiku,review sonnet', `${where}: while the page loads, lgtm got only ${sent.join()}`);
  await page.waitForTimeout(4_000);
  check(kept() === 'haiku sonnet' && (await shown()) === 'haiku sonnet', `${where}: after a choice during a slow load lgtm keeps ${kept()}, and the page shows ${await shown()}`);

  // Two choices wait for a slow save when you load the page again. What a page sends while it goes away reaches the real server, so that one is asked.
  savesIn = 3_000;
  sent = [];
  const ask = async () => {
    const got = await fetch(`http://127.0.0.1:${new URL(demo.base).port}/api/tasks/5`, { headers: { authorization: `Bearer ${demo.token}` } });
    return (await got.json()).models.map(({ yours }) => yours).join();
  };
  await modelOf('Plan').selectOption('sonnet');
  await modelOf('Plan').selectOption('opus');
  await modelOf('Code review').selectOption('haiku');
  await page.waitForTimeout(100);
  check(sent.join() === 'plan sonnet', `${where}: before the page goes away it sent ${sent.join()}`);
  await page.reload();
  await page.waitForTimeout(500);
  const there = await ask();
  check(there === 'opus,haiku', `${where}: when the page goes away with two choices, lgtm keeps ${there}`);
  await page.unroute('**/api/tasks/5/model');
  await page.evaluate(async () => {
    for (const step of ['plan', 'review']) await fetch('/api/tasks/5/model', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ step, model: null }) });
  });
  check((await ask()) === ',', `${where}: the choices of this check stay in the demo`);
  check(page.errors.every((one) => one.includes('400')), `${where} errors with quick choices of a model: ${page.errors.join(' | ')}`);
  await page.context().close();
}

/** Saving a model and another button of the page do not touch each other. */
async function modelBesideButton(demo, size) {
  const page = await openPage(demo, size);
  const where = sizeName(size);
  const change = await page.answer('/api/tasks/6', (review) => review);
  let answers = [];
  await page.route('**/api/tasks/6/model', async (route) => {
    const { step, model } = route.request().postDataJSON();
    await new Promise((done) => answers.push(done));
    change((review) => ({ ...review, models: review.models.map((one) => (one.step === step ? { ...one, yours: model } : one)) }));
    await route.fulfill({ status: 204 });
  });
  let tries = 0;
  await page.route('**/api/tasks/6/retry', (route) => {
    tries++;
    return route.fulfill({ status: 400, contentType: 'text/plain', body: 'The project is full' });
  });
  await page.go('#/task/6');
  const again = page.getByRole('button', { name: /^Try again( with advice)?$/ }).filter({ visible: true }).first();
  const problem = page.getByRole('alert').filter({ hasText: 'The project is full' });
  const steps = page.getByRole('button', { name: /Show all steps$/ }).filter({ visible: true }).first();
  const dialog = page.getByRole('dialog');
  await again.click();
  await problem.waitFor({ timeout: 5_000 });
  await steps.click();
  await dialog.getByRole('combobox', { name: /^Code review, done by/ }).selectOption('sonnet');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.waitForTimeout(300);
  check(answers.length === 1 && (await again.getAttribute('aria-disabled')) === null, `${where}: "Try again" waits until a model is saved`);
  await again.click();
  await page.waitForTimeout(300);
  check(tries === 2, `${where}: "Try again" was sent ${tries} times, and not also while a model is being saved`);
  for (const answer of answers) answer();
  await page.waitForTimeout(1_000);
  check(await problem.isVisible(), `${where}: a saved model takes away the problem of "Try again"`);
  await page.context().close();
}

/** The model of each step, on the page of a task, in a team and in Settings. */
async function models(demo) {
  for (const size of [PHONE, WIDE]) {
    await quickModels(demo, size);
    await modelBesideButton(demo, size);
    const page = await openPage(demo, size);
    const where = sizeName(size);
    const picture = async (name) => {
      mkdirSync(join(WEB, '../../dist/proof'), { recursive: true });
      // A sheet comes in slowly.
      await page.waitForTimeout(500);
      await page.screenshot({ path: join(WEB, `../../dist/proof/${name}-${size === WIDE ? 'desk' : 'phone'}.png`) });
    };
    const fits = async (what) => {
      // The lines of the history are lower, with or without a model.
      const small = size === PHONE ? (await smallTargets(page)).filter((one) => !one.startsWith('What was handed over')) : [];
      check(!small.length, `${where}: ${what} has small targets: ${small.join(' | ')}`);
      check(await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('dialog[open], dialog[open] section')].every((one) => one.scrollWidth <= one.clientWidth)), `${where}: ${what} is wider than the screen`);
    };
    const section = page.getByRole('dialog').locator('section', { has: page.getByRole('heading', { name: 'Models' }) });
    const open = async (task) => {
      await page.go(`#/task/${task}`);
      await page.getByRole('button', { name: /Show all steps$/ }).filter({ visible: true }).first().click();
      await page.getByRole('dialog').getByRole('heading', { name: 'What happened' }).waitFor();
    };
    const modelOf = (step) => section.getByRole('combobox', { name: new RegExp(`^${step}, done by`) });
    const chosen = (field) => field.evaluate((one) => one.selectedOptions[0].textContent);

    // The planner chose a cheap one for a task that changes the database.
    const sent = [];
    const change = await page.answer('/api/tasks/5', (review) => review);
    await page.route('**/api/tasks/5/model', async (route) => {
      const { step, model } = route.request().postDataJSON();
      sent.push(`${step} ${model}`);
      change((review) => ({ ...review, models: review.models.map((one) => (one.step === step ? { ...one, yours: model } : one)) }));
      await route.fulfill({ status: 204 });
    });
    await open(5);
    const review = modelOf('Code review');
    check((await section.getByRole('combobox').count()) === 2, `${where}: a step that no agent does can get a model, or one of an agent can not`);
    check((await chosen(modelOf('Plan'))) === "opus, from the agent's file" && (await chosen(review)) === "opus, from the agent's file", `${where}: the models are ${await chosen(modelOf('Plan'))} and ${await chosen(review)}`);
    check(await section.getByText('The planner chose haiku, but the part "Genre history table and the race between two moderators" changes the database.').isVisible(), `${where} does not say why the planner did not get its model`);
    check((await section.getByText('Do has the model of your own chat.').count()) === 1, `${where} does not say what model Do has`);
    check(JSON.stringify(await review.locator('option').allTextContents()) === JSON.stringify(["opus, from the agent's file", 'haiku', 'sonnet', 'opus']), `${where}: you can choose from ${await review.locator('option').allTextContents()}`);
    await section.scrollIntoViewIfNeeded();
    await picture('models-task');
    await fits('the choice of a model');
    await review.selectOption('haiku');
    await section.getByText("Without your choice: opus, from the agent's file.").waitFor({ timeout: 5_000 });
    check((await chosen(review)) === 'haiku, your choice', `${where}: your choice reads "${await chosen(review)}"`);
    await review.selectOption({ index: 0 });
    await section.getByText(/^The planner chose haiku/).waitFor({ timeout: 5_000 });
    check(sent.join() === 'review haiku,review null', `${where}: a choice of a model sends ${sent.join()}`);

    await open(8);
    check((await modelOf('Code review').inputValue()) === 'haiku' && (await section.getByText("Without your choice: sonnet, the planner's choice.").isVisible()), `${where}: your saved choice of a model does not show`);
    await open(10);
    check(await section.getByText("It runs now with opus, the planner's choice. A change counts from the next try.").isVisible(), `${where} does not say what a running step has, and from when a change counts`);
    await open(2);
    check(!(await section.count()), `${where}: you can choose a model for a task that ended`);
    await page.getByRole('dialog').getByText("Opus 5.6, from the agent's file.").last().scrollIntoViewIfNeeded();
    await picture('models-history');
    await page.answer('/api/tasks/9', (one) => ({ ...one, models: one.models.map((row) => ({ ...row, auto: { by: 'LGTM_MODEL', name: 'haiku' } })) }));
    await open(9);
    check(!(await section.getByRole('combobox').count()) && (await section.getByText('haiku, from LGTM_MODEL').count()) === 3, `${where}: a choice that LGTM_MODEL would not follow is offered`);

    await page.go('#/teams');
    const loop = (name) => page.getByRole('list', { name: `Steps of ${name}` }).locator('[data-step]');
    const editor = size === PHONE ? page.getByRole('dialog') : page.getByRole('main');
    const field = editor.getByLabel('Model', { exact: true });
    await loop('Build').first().click();
    check((await chosen(field)) === "opus, from the agent's file", `${where}: a step without a model of its own reads "${await chosen(field)}"`);
    if (size === PHONE) await editor.getByRole('button', { name: 'Close' }).click();
    await loop('Build').nth(1).click();
    await editor.getByLabel('Step name').waitFor();
    check(!(await field.count()), `${where}: a step of your own chat can get a model in a team`);
    await page.go('#/teams/research');
    const last = loop('Research').last();
    check((await last.innerText()).includes('adviser, opus'), `${where}: the loop does not show the model of a step: ${await last.innerText()}`);
    await last.click();
    check((await field.inputValue()) === 'opus', `${where}: the model of a step in a team is not chosen`);
    await picture('models-team');
    await fits('a step of a team');
    await field.selectOption({ index: 0 });
    check((await chosen(field)) === "Claude's own default" && !(await last.innerText()).includes('opus'), `${where}: a step keeps the model that you took away`);

    await page.go('#/settings');
    const list = page.getByRole('textbox', { name: 'Models, cheapest first' });
    check((await list.inputValue()) === 'haiku\nsonnet\nopus', `${where}: Settings begins with the models ${await list.inputValue()}`);
    await list.fill('haiku\nopus --bg');
    await list.scrollIntoViewIfNeeded();
    await saveButton(page).click();
    await page.getByText('"opus --bg": write one word, like opus or claude-opus-5-6.').waitFor({ timeout: 5_000 });
    await page.getByRole('textbox', { name: 'Wiki folder (optional)' }).scrollIntoViewIfNeeded();
    await picture('models-settings');
    await fits('Settings');
    await list.fill('haiku\nsonnet\nclaude-opus-5-6\n');
    await saveButton(page).click();
    await saved(page);
    await open(7);
    check((await section.getByRole('combobox').first().locator('option').allTextContents()).at(-1) === 'claude-opus-5-6', `${where}: a new list of models does not reach the page of a task`);
    await page.go('#/settings');
    await list.fill('haiku\nsonnet\nopus');
    await saveButton(page).click();
    await saved(page);
    check(!page.errors.filter((one) => !one.includes('400')).length, `${where} errors with the models: ${page.errors.join(' | ')}`);
    await page.context().close();
  }
}

// Slice 20: what a task used, and its limit.
async function tokens(demo) {
  await Promise.all([PHONE, THIN, DESK].flatMap((size) => [usedTokens(demo, size), overLimit(demo, size)]));
  // It saves General, so one after the other.
  for (const size of [WIDE, PHONE]) await limitInSettings(demo, size);
}
const proof = async (page, name) => {
  // A sheet comes in over a moment.
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(WEB, `../../dist/proof/${name}.png`) });
};
/** What is wrong with the size of something on this page, whatever it shows. */
async function tooWideOrSmall(page, size, where) {
  check((await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `${where} scrolls sideways`);
  const small = size.width < 640 ? await smallTargets(page) : [];
  check(!small.length, `${where} has small targets: ${small.join(' | ')}`);
}

async function usedTokens(demo, size) {
  const page = await openPage(demo, size);
  const where = `${sizeName(size)} tokens`;
  const row = page.getByRole('button', { name: /^Weighted tokens/ });
  const sheet = page.getByRole('dialog', { name: 'Tokens' });
  await page.go('#/task/1');
  const says = (await row.textContent()).replace('Weighted tokens', '');
  check(/^[\d.,]+( million)?$/.test(says), `${where}: task 1 says "${says}"`);
  await row.scrollIntoViewIfNeeded();
  await proof(page, `tokens-row-${size.width}`);
  await row.click();
  check(await sheet.getByText(`${says} weighted tokens`).isVisible(), `${where}: the sheet has another number than the page`);
  for (const words of ['Input', 'Written to the cache', 'Read from the cache', 'Output', 'Plan', 'What weighted means']) check((await sheet.getByText(words, { exact: true }).count()) === 1, `${where}: the sheet has no "${words}"`);
  check((await sheet.getByText('It is no amount of money.').count()) === 1 && !/\$|dollar|baht/.test(await sheet.textContent()), `${where}: the sheet speaks as if this was money`);
  check((await sheet.getByText('so the real number is usually a little higher').count()) === 1, `${where}: the sheet does not say what the number leaves out`);
  await tooWideOrSmall(page, size, where);
  await proof(page, `tokens-sheet-${size.width}`);

  // Task 3 ran before lgtm counted, and 19 waits in the queue.
  await page.go('#/task/3');
  check((await row.textContent()) === 'Weighted tokensNot known', `${where}: an old task says "${await row.textContent()}"`);
  await row.click();
  check((await sheet.getByText('the task began before lgtm counted tokens').count()) === 1 && !/\b0\b/.test((await sheet.textContent()).replace(/What weighted means.*/s, '')), `${where}: an old task does not say why, or has a 0`);
  await proof(page, `tokens-unknown-${size.width}`);
  await page.go('#/task/19');
  check(!(await row.count()), `${where}: a task that used nothing has a count`);

  await page.answer('/api/tasks/1', (review) => ({ ...review, tokens: { ...review.tokens, missing: true, limit: 15_000_000 } }));
  await page.go('#/task/1');
  check((await row.textContent()).startsWith('Weighted tokensAt least ') && (await row.textContent()).endsWith('of 15 million'), `${where}: a count that misses something says "${await row.textContent()}"`);
  await tooWideOrSmall(page, size, `${where}, not complete,`);
  await row.click();
  check(await sheet.getByText('This count is not complete').isVisible(), `${where}: the sheet does not say that something is missing`);
  await proof(page, `tokens-missing-${size.width}`);
  await sheet.getByText('so the real number is usually a little higher').scrollIntoViewIfNeeded();
  await proof(page, `tokens-left-out-${size.width}`);
  check(!page.errors.length, `${where} errors: ${page.errors.join(' | ')}`);
  await page.context().close();
}

async function overLimit(demo, size) {
  const page = await openPage(demo, size);
  const where = `${sizeName(size)} over the limit`;
  const sent = await sentBy(page);
  const why = 'The task used 16.2 million weighted tokens, and its limit is 15 million';
  const stopped = (review) => ({
    ...review, now: `Stopped at Do. ${why}`, steps: review.steps.map((step, i) => ({ ...step, state: ['past', 'now'][i] ?? 'next' })), advice: null, overLimit: { used: 16_200_000, limit: 15_000_000 }, tokens: { ...review.tokens, used: 16_200_000, limit: 15_000_000 },
    inShort: { ...review.inShort, needed: { text: `Raise or remove its limit. ${why}`, kind: 'raise' } },
  });
  const change = await page.answer('/api/tasks/6', stopped);
  const open = () => (change(stopped), page.go('#/task/6'));
  await open();
  check(await page.getByText(why).first().isVisible(), `${where}: the page does not say how much was used and what the limit is`);
  check(!(await page.getByRole('button', { name: /^(Try again|Add a hint|Ask the adviser)/ }).count()), `${where}: the page offers what does not help here`);
  const field = page.getByRole('textbox', { name: 'New limit for this task, in million weighted tokens' });
  check((await field.inputValue()) === '32', `${where}: the page suggests ${await field.inputValue()}`);
  await tooWideOrSmall(page, size, where);
  const cut = await bar(page).getByRole('button').evaluateAll((all) => all.filter((one) => one.scrollWidth > one.clientWidth).map((one) => one.textContent));
  check(!cut.length, `${where}: the words of a button are cut off: ${cut.join(' | ')}`);
  await proof(page, `over-limit-${size.width}`);

  await field.fill('much');
  check(await page.getByText('Use a number from 0.1 to 1000. It counts in million tokens.').isVisible(), `${where}: a word as the limit is not refused`);
  await bar(page).getByRole('button', { name: 'Raise it' }).click({ force: true });
  check(!sent.length, `${where}: a word as the limit was sent`);
  await field.fill('20.5');
  // The answer of lgtm: it goes on.
  const goesOn = (review) => ({ ...review, state: 'ready', alert: 'grey', canRetry: false, now: 'Do starts next', tokens: { ...review.tokens, limit: 20_500_000 } });
  const press = async (button, words) => {
    sent.length = 0;
    change(goesOn);
    await button.click();
    check(await page.getByText(words).first().waitFor({ timeout: 10_000 }).then(() => true, () => false), `${where}: after "${words}" nothing says what is next`);
    return sent.join();
  };
  const raised = await press(bar(page).getByRole('button', { name: 'Raise it to 20.5 million' }), 'Saved. Do is next.');
  check(raised === '/api/tasks/6/token-limit {"limit":20500000}', `${where}: raising sent ${raised}`);
  await open();
  const removed = await press(bar(page).getByRole('button', { name: 'Remove the limit' }), 'Saved. Do is next.');
  check(removed === '/api/tasks/6/token-limit {"limit":null}', `${where}: removing sent ${removed}`);
  change((review) => ({ ...stopped(review), rounds: { of: 'auto', reached: null, failed: [] } }));
  await page.go('#/task/6');
  check(await page.getByText('A loop on auto always has a limit.').isVisible(), `${where}: a loop on auto does not say that it always has a limit`);
  check(!(await bar(page).getByRole('button', { name: 'Remove the limit' }).count()), `${where}: a loop on auto offers to remove its limit`);
  await tooWideOrSmall(page, size, `${where} on auto`);
  await proof(page, `over-limit-auto-${size.width}`);
  await open();
  const once = await press(page.getByRole('button', { name: 'Let one more step run' }), 'Do is next, and then the limit counts again.');
  check(once === '/api/tasks/6/retry {"why":""}', `${where}: one more step sent ${once}`);
  check(!page.errors.length, `${where} errors: ${page.errors.join(' | ')}`);
  await page.context().close();
}

async function limitInSettings(demo, size) {
  const page = await openPage(demo, size);
  const where = `${sizeName(size)} limit in Settings`;
  const inGeneral = () => page.evaluate(async () => (await (await fetch('/api/settings')).json()).general.settings.token_limit ?? null);
  await page.go('#/settings');
  const limit = page.getByRole('switch', { name: 'Limit the tokens of each task' });
  const field = page.getByRole('textbox', { name: 'Limit for each task, in million weighted tokens' });
  check(!(await limit.isChecked()) && !(await field.count()) && (await inGeneral()) === null, `${where}: the limit is not off at first`);
  await limit.click();
  check((await field.inputValue()) === '15', `${where}: the page suggests ${await field.inputValue()}`);
  await tooWideOrSmall(page, size, where);
  await field.scrollIntoViewIfNeeded();
  await proof(page, `limit-setting-${size.width}`);
  await field.fill('');
  await saveButton(page).click();
  await page.getByText('Use a number from 0.1 to 1000. It counts in million tokens.').waitFor({ timeout: 5_000 });
  check((await page.getByText('Use a number from 0.1 to 1000.').count()) === 1 && (await limit.isChecked()), `${where}: an empty limit turns it off, or is told twice`);
  await field.fill('12.5');
  await saveButton(page).click();
  await saved(page);
  check((await inGeneral()) === 12_500_000, `${where}: 12.5 million are saved as ${await inGeneral()}`);
  const ofTask = async (id) => (await page.evaluate(async (path) => (await (await fetch(path)).json()).tokens?.limit, `/api/tasks/${id}`));
  check((await ofTask(5)) === 12_500_000, `${where}: a task has the limit ${await ofTask(5)}`);
  await limit.click();
  await saveButton(page).click();
  await saved(page);
  check((await inGeneral()) === null, `${where}: the limit stays after you turned it off: ${await inGeneral()}`);
  check(!page.errors.filter((one) => !one.includes('400')).length, `${where} errors: ${page.errors.join(' | ')}`);
  await page.context().close();
}

// Slice 21: a contest. Tasks 23 and 24 are its attempts, and nothing here reaches the server.
async function contests(demo) {
  for (const size of [PHONE, NARROW, WIDE]) await contestPage(demo, size);
  await contestCards(demo);
  await contestAnswer(demo);
}

async function contestPage(demo, size) {
  const page = await openPage(demo, size);
  const where = `${sizeName(size)} contest`;
  const wide = size.width >= 1024;
  const sent = [];
  await page.route(/\/api\/(tasks|contests)\/\d+\/.+/, async (route) => {
    const { pathname } = new URL(route.request().url());
    if (!pathname.endsWith('/looks')) sent.push(`${pathname} ${route.request().postData()}`);
    await route.fulfill({ status: 204 });
  });
  const change = await page.answer('/api/contests/23', (all) => all);
  await page.go('#/contest/23');
  check(await page.getByText('Ready for you to pick one').last().isVisible(), `${where}: the page does not say that you can pick`);
  for (const name of ['Checks', 'New games stand above the ranking', 'A game counts as new for 14 days', 'Decided in one attempt only', 'What changed', 'Tests from before', 'What the agent says it left out', 'How it was made']) {
    const cells = await page.getByRole('region', { name }).getByRole('group', { name: /^Attempt / }).evaluateAll((all) => all.map((one) => ({ letter: one.dataset.attempt, x: one.getBoundingClientRect().x, y: one.getBoundingClientRect().y })));
    const [a, b] = cells;
    check(cells.map(({ letter }) => letter).join('') === 'AB' && (wide ? a.y === b.y && a.x < b.x : a.x === b.x && a.y < b.y), `${where}: the attempts do not stand ${wide ? 'beside' : 'under'} each other at "${name}": ${JSON.stringify(cells)}`);
  }
  const named = await page.getByText('Attempt A', { exact: true }).evaluateAll((all) => {
    const end = document.querySelector('section[aria-label=Checks]').getBoundingClientRect().top;
    return all.map((one) => one.getBoundingClientRect()).filter(({ height, bottom }) => height > 1 && bottom < end).length;
  });
  check(named === 1, `${where}: the page names attempt A ${named} times at its top`);
  if (wide) {
    const lefts = async (locator) => locator.evaluateAll((all) => all.map((one) => Math.round(one.getBoundingClientRect().x)));
    const [columns, picks] = [await lefts(page.getByRole('region', { name: 'Checks' }).getByRole('group')), await lefts(bar(page).getByRole('button'))];
    check(picks.length === 2 && picks.every((x, i) => Math.abs(x - columns[i]) <= 8), `${where}: the buttons at ${picks} do not stand below their columns at ${columns}`);
  } else {
    // While you scroll, nothing of the page shows above the switch that stays at the top.
    await page.evaluate(() => window.scrollTo(0, 900));
    await page.waitForTimeout(200);
    const above = await page.evaluate(() => {
      const top = document.querySelector('[role=radiogroup][aria-label=Show]').getBoundingClientRect().top;
      const own = (one) => one.closest('[data-switch]');
      return { top, seen: [0, 1, 2, 3].flatMap((y) => [20, innerWidth / 2, innerWidth - 20].map((x) => document.elementFromPoint(x, (top * y) / 4))).filter((one) => !own(one)).map((one) => one.tagName) };
    });
    check(above.top < 60 && !above.seen.length, `${where}: above the switch at ${above.top} the page shows ${above.seen.join()}`);
    await page.screenshot({ path: join(WEB, `../../dist/proof/contest-scrolled-${size.width}.png`) });
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  await tooWideOrSmall(page, size, where);
  check(!(await page.getByText(/recommend|better|winner|best/i).filter({ hasNotText: 'Its way' }).count()), `${where}: the page says which attempt is better`);
  await proof(page, `contest-${size.width}`);
  if (!wide) {
    await page.getByRole('radio', { name: 'Attempt B' }).tap();
    check((await page.locator('[data-attempt=A]').count()) === 0 && (await bar(page).getByRole('button').allTextContents()).join() === 'Pick B', `${where}: with only attempt B shown, A is still there`);
    await page.getByRole('radio', { name: 'All' }).tap();
  }
  // A picture opens as on a task page.
  await page.getByRole('button', { name: /^See all of/ }).first().click();
  check(await page.getByRole('dialog').isVisible(), `${where}: a picture does not open`);
  await page.keyboard.press('Escape');

  // A pick counts for what the page showed when you pressed, also when newer code came meanwhile.
  await bar(page).getByRole('button', { name: 'Pick B' }).click();
  const sheet = page.getByRole('dialog', { name: 'Pick attempt B?' });
  check(await sheet.getByText('Attempt A ends.').isVisible(), `${where}: the sheet does not say that attempt A ends`);
  await proof(page, `contest-pick-${size.width}`);
  const { version } = (await page.evaluate(async () => (await (await fetch('/api/contests/23')).json()).attempts[1]));
  change((all) => ({ ...all, attempts: all.attempts.map((one) => ({ ...one, version: 'newer' })) }));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForTimeout(500);
  await sheet.getByRole('button', { name: 'Pick B' }).click();
  await sheet.waitFor({ state: 'detached' });
  check(sent.length === 1 && sent[0].startsWith('/api/tasks/24/approve') && JSON.parse(sent[0].split(' ').slice(1).join(' ')).version === version, `${where}: the pick sent ${sent.join(' | ')}`);

  // B works again, and A went on without a yes. Only the words of the page can show both.
  const says = (words) => page.getByText(words, { exact: true }).isVisible();
  change((all) => ({ ...all, attempts: all.attempts.map((one, i) => (i ? { ...one, yourTurn: false, state: 'running', inShort: { ...one.inShort, checked: { ...one.inShort.checked, changed: true } } } : one)) }));
  await page.go('#/contest/23');
  const old = page.getByRole('region', { name: 'Checks' }).getByText('The code changed after that.');
  check((await old.count()) === 1 && (await page.getByRole('region', { name: 'Checks' }).locator('[data-attempt=B]').getByText('The code changed after that.').isVisible()), `${where}: the checks of code that changed since do not say so`);
  for (const [more, words] of [[{}, 'Attempt A goes on alone. Check'], [{ picked: true }, 'You picked attempt A. Check']]) {
    change((all) => ({ line: { ...all.line, contest: { ...all.line.contest, alone: true, ...more } }, attempts: all.attempts.map((one) => ({ ...one, now: 'Check' })) }));
    await page.go('#/contest/23');
    check(await says(words), `${where}: the page does not say "${words}"`);
  }
  change((all) => all);
  await page.go('#/contest/23');

  sent.length = 0;
  await page.getByRole('button', { name: 'Pick none' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Pick none' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  check(sent.join() === '/api/contests/23/none {}', `${where}: to pick none sent ${sent.join(' | ')}`);

  // Each risky part needs a look of its own.
  const risky = ['Sign in', 'Payment'].map((name, i) => ({ id: `r${i}`, name, risk: 'high', changesDatabase: false, approved: false, files: [] }));
  const low = { id: 'low', name: 'Colours', risk: 'low', changesDatabase: false, approved: false };
  sent.length = 0;
  change((all) => ({ ...all, attempts: all.attempts.map((one) => ({ ...one, parts: [low], found: risky })) }));
  await page.go('#/contest/23');
  await bar(page).getByRole('button', { name: 'Pick A' }).click();
  const pick = page.getByRole('dialog').getByRole('button', { name: 'Pick A' });
  check((await pick.getAttribute('aria-disabled')) === 'true', `${where}: you can pick without a look at what is high risk`);
  await page.getByRole('checkbox', { name: 'I looked at: Sign in' }).check();
  check((await pick.getAttribute('aria-disabled')) === 'true', `${where}: one look is enough for two high-risk parts`);
  await page.getByRole('checkbox', { name: 'I looked at: Payment' }).check();
  check((await pick.getAttribute('aria-disabled')) === null, `${where}: you can't pick after you looked at what is high risk`);
  await pick.click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  const yes = sent.length === 1 ? JSON.parse(sent[0].split(' ').slice(1).join(' ')) : {};
  check(yes.parts?.join() === 'low,r0,r1' && yes.looked?.join() === 'r0,r1', `${where}: a pick with two high-risk parts sent ${sent.join(' | ')}`);
  check(!page.errors.length, `${where} errors: ${page.errors.join(' | ')}`);
  await page.context().close();
}

/** The line of a contest, with these words for its attempts. */
const contestWith = (now, alert, state, says) => (all) => all.map((task) => (task.id !== 23 ? task : {
  ...task, now, alert, state, contest: { ...task.contest, attempts: says.map((one, i) => ({ ...task.contest.attempts[0], id: 23 + i, letter: 'ABC'[i], says: one, alert: one === 'Ready' ? 'amber' : 'grey' })) },
}));

async function contestCards(demo) {
  const page = await openPage(demo, WIDE);
  await byProject(page);
  const change = await page.answer('/api/tasks', contestWith('1 of 3 attempts is ready', 'grey', 'running', ['Ready', 'Check, waits', 'Plan']));
  await page.go('');
  const card = page.locator('[data-id="task 23"]');
  // How near the first look is depends on how full the lanes are.
  await page.keyboard.press('2');
  await page.waitForTimeout(500);
  check((await card.getByText('1 of 3 attempts is ready').isVisible()) && (await card.getByRole('list', { name: 'Attempts' }).getByRole('listitem').allTextContents()).join() === 'A Ready,B Check, waits,C Plan', `The card of a contest says ${await card.textContent()}`);
  await page.getByRole('button', { name: 'Hide the list' }).click();
  const check3 = async (what) => {
    for (const key of ['1', '2', '3']) {
      await page.keyboard.press(key);
      await page.waitForTimeout(500);
      const cut = await card.locator('article').evaluate((one) => [one, ...one.querySelectorAll('div')].some((part) => part.scrollHeight > part.clientHeight + 1) || [...one.querySelectorAll('button, p, img, li')].some((part) => part.getBoundingClientRect().bottom > one.getBoundingClientRect().bottom));
      check(!cut, `The card of a contest that ${what} is cut off at level ${key}`);
      await card.screenshot({ path: join(WEB, `../../dist/proof/contest-card-${what.replaceAll(' ', '-')}-${key}.png`) });
    }
  };
  await check3('works');
  change(contestWith('Ready for you to pick one', 'amber', 'your-turn', ['Ready', 'Ready', 'Ready']));
  await page.waitForTimeout(3_500);
  await check3('is ready');
  check(!page.errors.length, `Cards of a contest errors: ${page.errors.join(' | ')}`);
  await page.context().close();
}

async function contestAnswer(demo) {
  const page = await openPage(demo, PHONE);
  const sent = [];
  await page.route(/\/api\/tasks\/\d+\/answer/, async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ status: 204 });
  });
  const asks = { yourTurn: false, state: 'running', question: 'Which day counts as the first?', questionNumber: 1, options: ['The day it came out'], asker: 'builder' };
  await page.answer('/api/contests/23', (all) => ({ ...all, attempts: all.attempts.map((one) => (one.id === 24 ? { ...one, ...asks } : one)) }));
  await page.answer('/api/tasks/24', (one) => ({ ...one, ...asks }));
  for (const hash of ['#/contest/23', '#/task/24']) {
    await page.go(hash);
    const box = page.getByRole('checkbox', { name: 'Also tell the other attempt' });
    check(await box.isChecked(), `${hash}: the box to tell the other attempt is not on at first`);
    const unheard = page.getByText('Attempt A is ready already, so no agent there hears this.');
    check(await unheard.isVisible(), `${hash}: nothing says that attempt A is ready and can not hear the answer`);
    await box.uncheck();
    check(!(await unheard.count()), `${hash}: it still speaks of attempt A when that one is not told`);
    await box.check();
    await page.getByRole('radio', { name: 'The day it came out' }).check();
    if (hash === '#/task/24') await box.uncheck();
    await page.getByRole('button', { name: 'Send answer' }).tap();
    await page.waitForTimeout(300);
  }
  check(sent.map(({ forAll, number }) => `${forAll} ${number}`).join() === 'true 1,false 1', `An answer in a contest sent ${JSON.stringify(sent)}`);
  check(!page.errors.length, `Answers in a contest errors: ${page.errors.join(' | ')}`);
  await page.context().close();
}

// Slice 22: the page Database. It deletes nothing of the demo, because the server never gets these calls.
async function database(demo) {
  for (const size of [PHONE, DESK]) await cleaning(demo, size);
  await removing(demo);
}

async function cleaning(demo, size) {
  const page = await openPage(demo, size);
  const where = `${sizeName(size)} Database`;
  const sent = [];
  let answer = { status: 409, body: 'Something changed after you opened this list, so nothing was deleted. This is the new list' };
  await page.route('**/api/database/*', async (route) => {
    sent.push({ path: new URL(route.request().url()).pathname, body: route.request().postDataJSON() });
    await route.fulfill(answer);
  });
  await page.go('#/settings');
  if (size === PHONE) {
    await page.getByRole('button', { name: /^General/ }).tap();
    await page.getByRole('menuitem', { name: /^Database/ }).tap();
  } else await page.getByRole('link', { name: /^Database/ }).click();
  await page.getByRole('heading', { name: 'Database', level: 1 }).waitFor();
  const change = await page.answer('/api/database', (all) => all);
  await page.go('#/database');
  for (const name of ['Space', 'Backup', 'Clean up']) check(await page.getByRole('region', { name, exact: true }).isVisible(), `${where} has no part "${name}"`);
  await tooWideOrSmall(page, size, where);
  await proof(page, `database-${size.width}`);
  const remove = () => page.getByRole('button', { name: /for good$/ });
  check((await remove().textContent()) === 'Delete 8 pictures and 1 lesson for good', `${where}: the button says ${await remove().textContent()}`);
  await page.getByRole('checkbox', { name: /^Snow on the front page/ }).uncheck();
  // Somebody else took new pictures of a task meanwhile.
  change((all) => ({ ...all, prune: { ...all.prune, pictures: all.prune.pictures.map((one) => ({ ...one, pictures: 6 })) } }));
  await remove().click();
  await page.getByRole('alert').filter({ hasText: 'nothing was deleted' }).waitFor();
  await page.getByRole('button', { name: 'Delete 6 pictures and 1 lesson for good' }).waitFor();
  check(JSON.stringify(sent.at(-1)) === JSON.stringify({ path: '/api/database/prune', body: { pictures: [{ task: 26, pictures: 4 }], lessons: [{ id: 3, state: 'rejected' }] } }), `${where} sent ${JSON.stringify(sent)}`);
  check(!(await page.getByRole('checkbox', { name: /^Snow on the front page/ }).isChecked()), `${where}: a new list ticks what you unticked`);
  await page.getByRole('button', { name: 'Untick all' }).click();
  check((await page.getByText('Nothing is ticked.').isVisible()) && !(await remove().count()), `${where}: with nothing ticked there is still a button`);
  answer = { status: 200, contentType: 'application/json', body: JSON.stringify({ name: 'lgtm-2027-01-01-120000.db', at: 1, bytes: 2_048 }) };
  await page.getByRole('button', { name: 'Back up now' }).click();
  await page.getByText('The backup is ready, 2 KB.').first().waitFor();
  // Only the page of the old answer: nothing to clean up.
  change((all) => ({ ...all, prune: { pictures: [], lessons: [] } }));
  await page.go('#/database');
  check(await page.getByText('Nothing to clean up now.').isVisible(), `${where} does not say that there is nothing to clean up`);
  const errors = page.errors.filter((one) => !one.includes('409'));
  check(!errors.length, `${where} errors: ${errors.join(' | ')}`);
  await page.context().close();
}

async function removing(demo) {
  const page = await openPage(demo, PHONE);
  const sent = [];
  await page.route('**/api/database/tasks/*/remove', async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"backup":"x.db","left":false}' });
  });
  await page.go('#/task/5');
  check(!(await page.getByRole('button', { name: 'Remove this task' }).count()), 'An open task has a button that removes it');
  await page.answer('/api/tasks/26', (review) => ({ ...review, decisions: review.decisions.map((one) => ({ ...one, shows: one.shows.map((shown) => ({ ...shown, pictures: [], against: [], deletedAt: new Date(new Date().getFullYear(), 1, 5).getTime() })) })) }));
  await page.go('#/task/26');
  check((await page.getByText('The pictures were deleted on 5 February.').isVisible()) && !(await page.getByText('No picture').count()), 'The page of a task does not say when its pictures were deleted');
  await page.getByRole('button', { name: 'Remove this task' }).tap();
  const question = page.getByRole('dialog', { name: 'Remove task 26 for good?' });
  await question.waitFor();
  for (const line of [/^The history with \d+ lines/, /^4 pictures$/, /^Its copy of the project in/, /^data\/players\.sqlite, 4 KB$/, /^The branch lgtm\/task-26 with all commits$/]) check(await question.getByText(line).isVisible(), `The question about a removal does not say ${line}`);
  await page.waitForTimeout(400);
  await proof(page, 'database-remove');
  await question.getByRole('button', { name: 'Remove task 26' }).tap();
  await page.getByText('Task 26 is removed.').first().waitFor();
  check(sent.length === 1 && sent[0].pictures === 4 && sent[0].copy.folder.endsWith('task-26') && sent[0].copy.own.length === 1 && new URL(page.url()).hash === '#/', `A removal sent ${JSON.stringify(sent)} and went to ${page.url()}`);
  check(!page.errors.length, `Removing a task errors: ${page.errors.join(' | ')}`);
  await page.context().close();
}

// Slice 23: a swarm. Four agents share the work of task 27, and nothing here reaches the server.
async function swarm(demo) {
  for (const size of [PHONE, THIN, WIDE]) await swarmPage(demo, size);
  await swarmSwitch(demo);
  await swarmCards(demo);
}

const agentLines = (page) => page.getByRole('region', { name: 'Agents', exact: true });
/** The words that are smaller than 13 px. */
const tinyIn = (locator) => locator.evaluateAll((all) => [...new Set(all.flatMap((one) => [one, ...one.querySelectorAll('*')]).filter((one) => [...one.childNodes].some((node) => node.nodeType === 3 && node.data.trim())).filter((one) => parseFloat(getComputedStyle(one).fontSize) < 13).map((one) => one.textContent.slice(0, 30)))]);

async function swarmPage(demo, size) {
  const page = await openPage(demo, size);
  const where = `${sizeName(size)} swarm`;
  const change = await page.answer('/api/tasks/27', (review) => review);
  await page.go('#/task/27');
  await agentLines(page).waitFor();
  const lines = await agentLines(page).getByRole('listitem').evaluateAll((all) => all.map((one) => one.innerText.replace(/\s+/g, ' ')));
  const wanted = [/^Agent 1, The button on a game Edits follow\.js$/, /^Agent 2, The mail with the news (?:\d+ \w+, )?\d\d:\d\d Done\. lgtm joins its work when agent 1 is done$/, /^Agent 3, The list in the profile Edits profile\.html$/, /^Agent 4, The page in the help Waits for .*"Agents at once" in Settings says how many may work$/];
  check(lines.length === 4 && wanted.every((one, i) => one.test(lines[i])), `${where}: the agents say ${lines.join(' | ')}`);
  check(await page.getByRole('heading', { name: /^2 agents are at work/ }).isVisible(), `${where}: the page does not say how many agents work`);
  check(!(await page.getByRole('switch', { name: 'Swarm' }).count()), `${where}: the switch is there although the work began`);
  check(!(await page.getByRole('region', { name: 'At work', exact: true }).locator('[data-block]').count()), `${where}: the same agents stand on the page twice`);
  check(await page.getByText('2 working, 1 waiting, 1 done').first().isVisible(), `${where}: the part of an agent that is done does not count as done`);
  check(!(await tinyIn(agentLines(page))).length, `${where} has tiny words: ${(await tinyIn(agentLines(page))).join(' | ')}`);
  await tooWideOrSmall(page, size, where);
  await proof(page, `swarm-${size.width}`);

  change((review) => ({ ...review, state: 'running', question: 'Which news come by mail?', questionNumber: 1, options: ['All of them', 'Only big ones'], asker: 'agent 3', asks: true, alert: 'amber' }));
  await page.go('#/task/27');
  check((await page.getByText('Question from agent 3').isVisible()) && (await agentLines(page).isVisible()), `${where}: the page does not say which agent asks`);

  change((review) => ({ ...review, agents: undefined, swarm: { ...review.swarm, agents: [], one: 'The parts belong together: "Export" and "List" both change src/list.ts' } }));
  await page.go('#/task/27');
  check((await agentLines(page).innerText()).includes('One agent does the work') && (await agentLines(page).innerText()).includes('both change src/list.ts.'), `${where}: the page does not say why one agent works`);
  await tooWideOrSmall(page, size, `${where} with one agent`);

  // Your check comes after the work. A file that no plan named is only good to know there.
  await page.answer('/api/tasks/12', (review) => ({ ...review, swarm: { step: 'do', most: 5, locked: 'over', agents: [], kept: [], outside: [{ file: 'package.json', agent: 2 }] } }));
  await page.go('#/task/12');
  await page.getByRole('button', { name: /^1 file was not in the plan of an agent$|things to know before your yes$/ }).click();
  const known = page.getByRole('dialog');
  check(await known.getByText('An agent changed a file that the plan did not name for it: package.json, by agent 2.').isVisible(), `${where}: a file outside of the plan is not named before your yes`);
  check(!page.errors.length, `${where} errors: ${page.errors.join(' | ')}`);
  await page.context().close();
}

async function swarmSwitch(demo) {
  const page = await openPage(demo, PHONE);
  const sent = [];
  let most = null;
  let more = { offers: 3 };
  await page.route('**/api/tasks/27/swarm', async (route) => {
    sent.push(route.request().postData());
    ({ most } = route.request().postDataJSON());
    await route.fulfill({ status: 204 });
  });
  await page.answer('/api/tasks/27', (review) => ({ ...review, state: 'ready', agents: undefined, steps: review.steps.map((step, i) => ({ ...step, state: i ? 'next' : 'now' })), swarm: { ...review.swarm, most, locked: null, agents: [], ...more } }));
  await page.go('#/task/27');
  const toggle = page.getByRole('switch', { name: 'Swarm' });
  check(!(await toggle.isChecked()) && (await page.getByText('it costs more tokens').isVisible()), 'The switch of a swarm is on by itself, or does not say what it costs');
  await proof(page, 'swarm-switch');
  await toggle.tap();
  await page.getByText('After the plan, up to 3 agents').waitFor();
  check(await toggle.isChecked(), 'The switch of a swarm does not stay on');
  await toggle.tap();
  await page.getByText('it costs more tokens').waitFor();
  check(sent.join() === '{"most":3},{"most":null}', `The switch of a swarm sent ${sent.join()}`);
  await tooWideOrSmall(page, PHONE, 'The switch of a swarm');

  // After a plan that can't be split.
  const why = 'the plan does not say which files each part changes';
  more = { locked: `A swarm is not possible, because ${why}` };
  await page.reload();
  check((await toggle.isDisabled()) && (await page.getByText(`A swarm is not possible, because ${why}.`).isVisible()), 'The switch of a swarm offers one that can not happen, or does not say why');
  await tooWideOrSmall(page, PHONE, 'The locked switch of a swarm');
  await proof(page, 'swarm-switch-locked');
  most = 5;
  more = { one: 'The plan does not say which files each part changes' };
  await page.reload();
  check((await toggle.isEnabled()) && (await page.getByText('One agent does the work. The plan does not say which files each part changes.').isVisible()), 'The switch of a swarm still promises several agents after a plan that can not be split');
  check(!page.errors.length, `The switch of a swarm errors: ${page.errors.join(' | ')}`);
  await page.context().close();
}

async function swarmCards(demo) {
  const page = await openPage(demo, WIDE);
  await page.go('');
  check(await page.getByRole('region', { name: /at work$/ }).getByText('Working, 4 agents').isVisible(), 'The board does not say how many agents do a task');
  await proof(page, 'swarm-board');
  await byProject(page);
  await page.go('');
  const card = page.locator('.react-flow__node-card article').filter({ hasText: 'Players can follow a game' });
  await card.waitFor();
  check((await card.innerText()).includes('4 agents'), `The card of a swarm says ${(await card.innerText()).replace(/\s+/g, ' ')}`);
  check(!(await tinyIn(card)).length, `The card of a swarm has tiny words: ${(await tinyIn(card)).join(' | ')}`);
  await card.getByRole('button', { name: /^Players can follow a game/ }).click();
  const details = page.getByRole('dialog', { name: 'Players can follow a game' });
  await details.waitFor();
  check((await details.innerText()).includes('Working, 4 agents') && (await details.innerText()).includes('Agent 3 of the step Do'), `The details of a swarm say ${(await details.innerText()).replace(/\s+/g, ' ')}`);
  await proof(page, 'swarm-card');
  check(!page.errors.length, `The card of a swarm errors: ${page.errors.join(' | ')}`);
  await page.context().close();
}

// Slice 24: the page Statistics.
async function statistics(demo) {
  for (const size of [PHONE, THIN, MIDDLE, DESK]) await statisticsPage(demo, size);
  await statisticsChoice(demo);
  await statisticsLittle(demo);
}

const part = (page, name) => page.getByRole('region', { name, exact: true });
const wordsOf = async (locator) => (await locator.innerText()).replace(/\s+/g, ' ');

async function statisticsPage(demo, size) {
  const page = await openPage(demo, size);
  const where = `${sizeName(size)} Statistics`;
  await page.go('#/settings');
  const inSettings = page.getByRole('menuitem', { name: /^Statistics/ });
  if (size.width < 640) {
    await page.getByRole('button', { name: /^General/ }).tap();
    await inSettings.tap();
  } else await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Statistics' }).click();
  await page.getByRole('heading', { name: 'Statistics', level: 1 }).waitFor();
  check((await page.getByRole('link', { name: 'Back to Settings' }).isVisible()) === size.width < 640, `${where}: the way back to Settings is wrong`);
  await page.go('#/statistics');
  const answer = await page.evaluate(() => fetch('/api/statistics').then((got) => got.json()));

  check(await page.getByText('“Usual” is the middle value: half of the tasks took more, half less.').isVisible(), `${where} does not say what is usual`);
  const got = await wordsOf(part(page, 'How much got done'));
  check(got.includes('Tasks done 14 12 are merged and 2 had nothing left to merge. 5 more ended without being done, 1 of them as an attempt that you did not pick.') && got.includes('From start to end 1 h 26 min usual of 14, longest 15 h 47 min') && got.includes('Of that, waited for you 33 min usual of 14, longest 14 h 6 min'), `${where} says ${got}`);
  check(/\d+ open tasks are not in these numbers yet\./.test(got), `${where} does not say that open tasks are missing`);
  // Under 5 each one stands there, and a phone has a list where a computer has a table.
  const time = await wordsOf(part(page, 'Where the time goes'));
  check((size.width < 640 ? /Do 26 min usual of 14, longest 1 h 7 min/ : /Do 26 min 1 h 7 min 14/).test(time) && (size.width < 640 ? /In the queue 45 min, 3 h 10 min each of 2 tasks/ : /In the queue each 45 min, 3 h 10 min 2/).test(time), `${where}: the time says ${time}`);
  check(time.includes('In 1 task a try broke, and lgtm does not know when it stopped. That time is in no row here.') && /For your answer, or for you after a stop (only )?55 min/.test(time) && time.includes('For something else, such as another task, the usage limit or GitHub'), `${where}: the waits say ${time}`);
  const fixes = await wordsOf(part(page, 'What needed a fix'));
  check(fixes.includes('3 of 12 first reviews found something that had to be fixed.') && (size.width < 640 ? /Plan 14 tries, and 2 more without a result Do 24 tries Check 24 tries, 4 asked for a fix Passed the first time in 14 of 17 tasks/ : /Plan 14 – judges nothing 2 – judges nothing .*Check 24 4 0 14 of 17 tasks/).test(fixes) && fixes.includes('Plan and Do make the work and judge nothing, so they have no number for that.'), `${where}: the fixes say ${fixes}`);
  const used = await wordsOf(part(page, 'What it used'));
  check(used.includes('lgtm has a whole count of 18 of the 19 tasks that used tokens, and only those are in here.') && used.includes('It is no amount of money'), `${where}: the tokens say ${used}`);
  check(!/[%$]|rate\b|dollar|baht/i.test(got + time + fixes + used), `${where} has a percentage or money in it`);

  // A bar is as long as its number says, and each one has its number beside it.
  const bars = await page.locator('[data-bar-of]').evaluateAll((all) => all.map((one) => ({ of: Number(one.dataset.barOf), length: one.getBoundingClientRect().width / one.parentElement.clientWidth, hidden: one.getAttribute('aria-hidden') })));
  const kinds = answer.time.works.length;
  const ofPart = [bars.slice(0, kinds), bars.slice(kinds)];
  check(bars.length === kinds + answer.tokens.kinds.length && bars.every(({ hidden }) => hidden === 'true'), `${where} has ${bars.length} bars`);
  // The cell of a table has room on its left side.
  for (const some of ofPart) check(some.every(({ of, length }) => Math.abs(length / Math.max(...some.map((one) => one.length)) - of / Math.max(...some.map((one) => one.of))) < 0.03), `${where}: the bars are ${JSON.stringify(some)}`);

  const list = part(page, '19 tasks');
  const more = list.getByRole('button', { name: /^Show \d+ more$/ });
  check((await more.count()) === (size.width < 768 ? 1 : 0), `${where}: the button for more tasks is wrong`);
  if (await more.count()) await more.click();
  const links = await list.getByRole('link').evaluateAll((all) => all.map((one) => one.hash));
  check(links.join() === answer.tasks.map(({ id }) => `#/task/${id}`).join(), `${where}: the tasks link to ${links.join()}`);

  await tooWideOrSmall(page, size, where);
  const broken = await page.evaluate(() => [...document.querySelectorAll('main, main *')].filter((one) => one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).display !== 'inline' && !one.closest('.sr-only')).map((one) => one.textContent.slice(0, 30)));
  check(!broken.length, `${where}: wider than its place is ${broken.join(' | ')}`);
  const tiny = await tinyIn(page.getByRole('main'));
  check(!tiny.length, `${where} has tiny words: ${tiny.join(' | ')}`);
  // On a computer only the part beside the sidebar scrolls. Words for the ear made the window scroll too.
  if (size.width >= 1024) check((await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)) <= 0, `${where}: the window scrolls into nothing`);
  await proof(page, `statistics-${size.width}`);
  check(!page.errors.length, `${where} errors: ${page.errors.join(' | ')}`);
  await page.context().close();
}

async function statisticsChoice(demo) {
  const page = await openPage(demo, DESK);
  await page.go('#/statistics');
  await page.getByRole('combobox', { name: 'Project' }).selectOption('reff-menu');
  await part(page, '4 tasks').waitFor();
  await page.getByRole('radio', { name: 'Everything' }).focus();
  await page.keyboard.press('ArrowRight');
  await part(page, '3 tasks').waitFor();
  check(page.url().endsWith('#/statistics?project=reff-menu&days=30'), `The address of a choice is ${page.url()}`);
  const time = await wordsOf(part(page, 'Where the time goes'));
  check(/Each task Tasks/.test(time) && /Do 14 min, 32 min 2/.test(time) && !/Usual|Longest|middle/.test(time) && !(await page.locator('[data-bar-of]').count()), `Two tasks say ${time}`);
  await page.go('#/statistics?project=reff-menu&days=30');
  check((await page.getByRole('combobox', { name: 'Project' }).inputValue()) === 'p:reff-menu' && (await page.getByRole('radio', { name: '30 days' }).isChecked()) && (await part(page, '3 tasks').isVisible()), 'The address does not keep what you chose');
  await page.go('#/statistics');
  await page.getByRole('radio', { name: '30 days' }).click();
  await page.waitForURL(/days=30$/);
  await page.goBack();
  await part(page, '19 tasks').waitFor();
  check(await page.getByRole('radio', { name: 'Everything' }).isChecked(), 'Back does not go to what you chose before');
  await page.getByRole('link', { name: 'Gift wrapping as a choice' }).click();
  await page.getByRole('heading', { name: 'Gift wrapping as a choice' }).first().waitFor();
  check(!page.errors.length, `The choices of Statistics errors: ${page.errors.join(' | ')}`);
  // Last, because Chrome writes down an error for it.
  await page.go('#/statistics');
  await page.route('**/api/statistics?project=shop', (route) => route.fulfill({ status: 500, body: 'The disk is full.' }));
  await page.getByRole('combobox', { name: 'Project' }).selectOption('shop');
  await page.getByText('These are still the numbers of what you chose before. The disk is full.').waitFor();
  check(await part(page, '19 tasks').isVisible(), 'After an answer that failed the numbers before are gone');
  await page.context().close();
}

/** Nothing ended, nothing counted, and tasks that were removed. */
async function statisticsLittle(demo) {
  const page = await openPage(demo, PHONE);
  const change = await page.answer('/api/statistics', (all) => ({ ...all, projects: [], ended: { all: 0, done: 0, landed: { merged: 0, open: 0, nothing: 0, hand: 0 }, notPicked: 0 }, tasks: [] }));
  await page.go('#/statistics');
  check((await page.getByText(/^When a task has ended, this page shows how long/).isVisible()) && !(await page.getByRole('region').count()) && !(await page.getByRole('combobox').count()), 'Without an ended task Statistics does not say what will stand there');
  change((all) => ({ ...all, gone: 3, tokens: { tasks: 19, all: { of: 0, each: [] }, kinds: [], models: [] } }));
  await page.go('#/statistics');
  check(await page.getByText('Up to 3 removed tasks are missing in all numbers.').isVisible(), 'Statistics does not say how many removed tasks are missing');
  check((await page.getByText('lgtm has a whole count of none of these tasks yet.').isVisible()) && !(await page.getByText('By model').count()), 'Statistics does not say that it knows no tokens');
  await page.go('#/statistics?project=gone');
  check(await page.getByText('No task of this choice has ended.').isVisible(), 'A project without an ended task says nothing');
  check(!page.errors.length, `Statistics with little errors: ${page.errors.join(' | ')}`);
  await page.context().close();
}

const SLICES = { 1: theme, 2: shell, 3: pictures, 4: home, 5: walk, 6: theYes, 7: states, 8: secondLook, 9: reviewDesk, 10: otherPages, 11: bell, 12: whatChanged, 13: parts, 14: changes, 15: importance, 16: settings, 17: landings, 18: queue, 19: models, 20: tokens, 21: contests, 22: database, 23: swarm, 24: statistics, pages: everyPage };

const [slice, given] = process.argv.slice(2);
const wanted = slice ? slice.split(',') : Object.keys(SLICES);
const unknown = wanted.filter((one) => !Object.hasOwn(SLICES, one));
if (unknown.length) {
  console.error(`There is no slice ${unknown.join(', ')}. Choose from ${Object.keys(SLICES).join(', ')}`);
  process.exit(1);
}
const port = given ? Number(given) : await freePort();
if (!given) {
  await clearLeftDemos();
  await startDemo(port);
}
try {
  const demo = await openDemo(port);
  for (const one of wanted) {
    const start = performance.now();
    const before = failures.length;
    // One slice that breaks off says nothing about the others.
    await SLICES[one](demo).catch((error) => check(false, `Slice ${one} broke off: ${error.stack}`));
    console.log(`Slice ${one}: ${failures.length === before ? 'passed' : `${failures.length - before} failed`}, ${Math.round((performance.now() - start) / 1000)} s`);
  }
  await demo.close();
  for (const failure of failures) console.log(`FAILED ${failure}`);
  console.log(failures.length ? `${failures.length} checks failed` : 'All checks passed');
  process.exitCode = failures.length ? 1 : 0;
} finally {
  if (!given) await stopDemo(port);
}
