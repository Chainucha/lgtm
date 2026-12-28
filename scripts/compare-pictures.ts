import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { differenceOf } from '../src/checks/differences.ts';

/**
 * Says what is different between two pictures, or between the pictures of the same name in two folders:
 * `node scripts/compare-pictures.ts <before> <now>`. Both are PNG. Places are in pixels of the page.
 */
const [before, now] = process.argv.slice(2);
if (!before || !now) {
  console.error('Say two pictures or two folders: node scripts/compare-pictures.ts <before> <now>');
  process.exit(1);
}

const picturesIn = (folder: string) => readdirSync(folder).filter((name) => name.endsWith('.png'));
/** lgtm and shots.mjs take the phone at two dots for a pixel. lgtm says so in the name. */
const dotsOf = (file: string) => (/-2x\.png$|-phone(-full)?\.png$/.test(file) ? 2 : 1);

function compare(older: string, newer: string): string {
  const difference = differenceOf(readFileSync(older), readFileSync(newer), { before: dotsOf(older), now: dotsOf(newer) });
  switch (difference.kind) {
    case 'same':
      return difference.faint ? 'same, except for faint differences that nobody sees' : 'same';
    case 'most':
      return 'almost everything is different';
    default: {
      const places = difference.boxes.map(({ x, y, width, height }) => `${Math.round(width)}x${Math.round(height)} at ${Math.round(x)},${Math.round(y)}`);
      return `${places.length} ${places.length === 1 ? 'place is' : 'places are'} different${difference.kind === 'moved' ? ', and the rest moved' : ''}: ${places.join('; ')}`;
    }
  }
}

if (statSync(before).isDirectory()) {
  const names = [...new Set([...picturesIn(before), ...picturesIn(now)])].sort();
  if (!names.length) console.log('There are no PNG pictures in these folders');
  for (const name of names) {
    const [older, newer] = [join(before, name), join(now, name)];
    console.log(`${name}: ${!existsSync(older) ? 'only in the second folder' : !existsSync(newer) ? 'only in the first folder' : compare(older, newer)}`);
  }
} else console.log(`${basename(now)}: ${compare(before, now)}`);
