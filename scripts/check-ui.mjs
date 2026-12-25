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

// Slice 5: the walk through a review. No press reaches the demo, so its work stays as it is.
const STOPS = { 4: 3, 5: 5, 12: 1, 13: 5 };
const HIGHEST = 344;
const IN_SIGHT = 200;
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
  for (const size of [PHONE, SHORT, WIDE]) {
    const page = await openPage(demo, size);
    const sent = await sentBy(page);
    for (const [task, stops] of Object.entries(STOPS)) {
      await page.go(`#/task/${task}`);
      if (stops > 1) check((await page.getByRole('button', { name: new RegExp(`^Stop 1 of ${stops}\\.`) }).count()) === 1, `Task ${task} has not ${stops} stops`);
      for (let at = 1; at <= stops; at++) {
        const where = `${sizeName(size)} task ${task}, stop ${at}`;
        const seen = await page.evaluate(() => {
          const proof = document.querySelector('[data-proof]')?.getBoundingClientRect();
          return proof && { top: Math.round(proof.top), shown: Math.round(document.querySelector('[data-bar=action]').getBoundingClientRect().top - proof.top) };
        });
        const isYes = at > 1 && at === stops;
        check(isYes || (seen && seen.top <= HIGHEST && seen.shown >= IN_SIGHT), `${where}: the proof is at ${JSON.stringify(seen)}`);
        if (seen) console.log(`${where}: proof at ${seen.top}`);
        if (size !== WIDE) {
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
  await bar(page).getByRole('button', { name: 'Approve and merge' }).dblclick();
  await page.waitForTimeout(300);
  check(sent.filter((one) => one.includes('/approve ')).length === 1, 'A double click says yes twice');

  // What you type is kept, and takes the place of the yes.
  await page.go('#/task/12');
  await bar(page).getByRole('button', { name: 'Ask for a change' }).click();
  await page.getByRole('dialog').getByRole('textbox').fill('Larger still');
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  check((await bar(page).getByRole('button', { name: 'Send this change' }).count()) === 1 && !(await bar(page).getByRole('button', { name: /^Approve/ }).count()), 'With a change to send there is still a yes');
  await page.context().close();
}

// Slice 10: the pages beside the review.
const SPOT = { x: 1210, y: 730 };
async function board(demo) {
  const page = await openPage(demo, WIDE);
  await page.answer('/api/board', () => ({ places: [{ view: 'project', card: 'task 8', ...SPOT }], notes: [] }));
  await page.go('');
  const queue = page.getByRole('complementary', { name: 'Needs you' });
  check(/^\d+ needs? you$/.test(await queue.getByRole('heading').first().textContent()) && (await queue.locator(CARD).count()) === 1, 'The board has not the queue of Home beside it');
  const boxes = await page.locator('.react-flow__node-lane').evaluateAll((all) => all.map((one) => one.getBoundingClientRect()).map(({ left, right, top, bottom }) => ({ left, right, top, bottom })));
  const filled = Math.max((Math.max(...boxes.map(({ right }) => right)) - Math.min(...boxes.map(({ left }) => left))) / (WIDE.width - 360), (Math.max(...boxes.map(({ bottom }) => bottom)) - Math.min(...boxes.map(({ top }) => top))) / (WIDE.height - 96));
  check(filled > 0.95, `The first look at the board fills only ${Math.round(filled * 100)} % of its room`);
  for (const [key, level] of [['1', 'far'], ['2', 'middle'], ['3', 'close']]) {
    await page.keyboard.press(key);
    await page.waitForTimeout(500);
    const at = await page.locator('[data-id="task 8"]').evaluate((node) => ({ place: node.style.transform, size: `${node.offsetWidth}x${node.offsetHeight}` }));
    check(at.place === `translate(${SPOT.x}px, ${SPOT.y}px)` && at.size === '320x156', `${level}: a card you placed is at ${JSON.stringify(at)}`);
    const cut = await page.locator('.react-flow__node-card article').evaluateAll((all) => all.filter((card) => card.scrollHeight > card.clientHeight + 1 || [...card.querySelectorAll('button, p, img, [role=img]')].some((part) => part.getBoundingClientRect().bottom > card.getBoundingClientRect().bottom)).map((card) => card.textContent.slice(0, 40)));
    check(!cut.length, `${level}: the words of a card are cut off: ${cut.join(' | ')}`);
    const drawn = await page.locator('.react-flow__node-card article').evaluateAll((all) => all.filter((card) => /border-(red|amber)/.test(card.className) && !card.querySelector('[data-picture]')).length);
    check(!drawn, `${level}: ${drawn} cards that need you have no picture`);
  }
  await page.keyboard.press('0');
  const row = queue.getByRole('listitem').filter({ hasText: 'Bigger prices' });
  await row.hover();
  await row.getByRole('button', { name: /^Find / }).click();
  await page.waitForTimeout(600);
  check(await page.locator('[data-id="task 12"] article').evaluate((card) => card.className.includes('found')), 'Find does not show the card');
  await page.context().close();
}

/** More tasks that wait for each other than the demo has. */
const AFTER = { 8: [10], 9: [5], 10: [4, 5], 11: [6], 13: [6, 11] };
async function order(demo) {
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
    await page.locator('[data-id="task 6"] button').click();
    const panel = page.getByRole('complementary', { name: 'Order of work' });
    await panel.getByRole('heading', { name: 'Import the scores from the old site' }).waitFor();
    const { x, width } = await panel.boundingBox();
    check(width === 320 && x + width === WIDE.width, `The chosen task is not at the right: ${x}, ${width}`);
    await page.getByRole('button', { name: 'View' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Show as text' }).click();
    check((await page.locator('main [data-task]').count()) === (more ? 8 : 2), 'Order as text has not each task once');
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
  check(!(await page.locator('[data-bar=tab]').isVisible()) && (await page.getByRole('button', { name: 'Save team' }).isVisible()), 'After a change Teams has not Save in place of the tabs');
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
  const small = await smallTargets(page);
  check(!small.length && (await page.getByRole('button', { name: /^Reject/ }).count()) >= 1, `Lessons has targets below ${FINGER} px: ${small.join(' | ')}`);
  await page.context().close();
}

const otherPages = async (demo) => void (await Promise.all([board, order, agents, teams, lessons].map((one) => one(demo))));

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

const SLICES = { 1: theme, 2: shell, 3: pictures, 4: home, 5: walk, 10: otherPages, 11: bell };

const [slice, port = '4543'] = process.argv.slice(2);
const demo = await openDemo(Number(port));
for (const one of slice ? [slice] : Object.keys(SLICES)) await SLICES[one](demo);
await everyPage(demo);
await demo.close();
for (const failure of failures) console.log(`FAILED ${failure}`);
console.log(failures.length ? `${failures.length} checks failed` : 'All checks passed');
process.exitCode = failures.length ? 1 : 0;
