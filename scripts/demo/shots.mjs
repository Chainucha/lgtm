import { mkdirSync } from 'node:fs';
import { eachSize, openDemo } from './browser.mjs';

/** Pictures of the demo at two sizes: `node scripts/demo/shots.mjs 4543 <folder> [home designs ...]`. */
const PAGES = {
  home: '#/', list: '#/list', order: '#/graph', queue: '#/queue', agents: '#/agents', teams: '#/teams', lessons: '#/lessons', statistics: '#/statistics', settings: '#/settings', project: '#/settings/shop',
  done: '#/task/1', designs: '#/task/4', review: '#/task/5', stopped: '#/task/6', question: '#/task/7', running: '#/task/8', loop: '#/task/9', small: '#/task/12', large: '#/task/13', waits: '#/task/20',
  parts: '#/task/16/parts', partsNeeds: '#/task/5/parts', partsAsks: '#/task/7/parts', partsAgain: '#/task/17/parts', partsEnded: '#/task/2/parts', partsOld: '#/task/13/parts', noParts: '#/task/9/parts',
};
const SIZES = { phone: { width: 390, height: 844 }, wide: { width: 1440, height: 900 } };
/** Moves while you look, so a long picture of it means nothing. */
const CANVAS = ['home', 'order', 'teams', 'settings', 'project'];

const [port, folder, ...wanted] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
const demo = await openDemo(Number(port));
await eachSize(demo, SIZES, async (page, size) => {
  for (const name of wanted.length ? wanted : Object.keys(PAGES)) {
    await page.go(PAGES[name]);
    await page.screenshot({ path: `${folder}/${name}-${size}.png` });
    if (size === 'phone' || !CANVAS.includes(name)) await page.screenshot({ path: `${folder}/${name}-${size}-full.png`, fullPage: true });
  }
});
await demo.close();
