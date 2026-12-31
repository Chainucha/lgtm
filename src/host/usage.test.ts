import { appendFileSync, mkdirSync, mkdtempSync, realpathSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, expect, test } from 'vitest';
import { filesOfChat, type Piece, readSaid } from './usage.ts';

const AT = Date.parse('2026-12-31T10:00:00.000Z');
/** A line as Claude Code 2.1 writes it. */
const row = (id: string, output: number, { at = AT, usage = {}, ...more }: { at?: number; usage?: object; [key: string]: unknown } = {}) =>
  `${JSON.stringify({ type: 'assistant', timestamp: new Date(at).toISOString(), message: { id, model: 'claude-opus-5-6', content: [{ type: 'text', text: 'ä' }], usage: { input_tokens: 1, cache_creation_input_tokens: 30, cache_read_input_tokens: 400, output_tokens: output, cache_creation: { ephemeral_5m_input_tokens: 10, ephemeral_1h_input_tokens: 20 }, ...usage }, ...more } })}\n`;
const asked = `${JSON.stringify({ type: 'user', message: { content: 'what is "assistant"?' } })}\n`;

let config: string;
let file: string;
beforeEach(() => {
  config = realpathSync.native(mkdtempSync(join(tmpdir(), 'lgtm-usage-')));
  mkdirSync(join(config, 'projects', 'C--shop'), { recursive: true });
  file = join(config, 'projects', 'C--shop', 'c1.jsonl');
});

async function readAll(from = 0, since = 0, chunk?: number) {
  const pieces: Piece[] = [];
  for await (const piece of readSaid(file, from, since, chunk)) pieces.push(piece);
  return { ids: pieces.flatMap(({ said }) => said.map(({ message }) => message)), said: pieces.flatMap(({ said }) => said), readTo: pieces.at(-1)?.readTo ?? from, odd: pieces.flatMap(({ odd }) => odd), isCut: pieces.at(-1)?.isCut ?? false };
}

test('each message is read with its model, its time and every kind of token', async () => {
  writeFileSync(file, asked + row('m1', 5));
  const { said, odd } = await readAll();
  expect(said).toEqual([{ message: 'm1', at: AT, model: 'claude-opus-5-6', input: 1, write5m: 10, write1h: 20, read: 400, output: 5 }]);
  expect(odd).toEqual([]);
});

test('what went into the cache is never lost, also when Claude does not say for how long, or says it only there', async () => {
  writeFileSync(file, row('m1', 1, { usage: { cache_creation: null } }) + row('m2', 1, { usage: { cache_creation_input_tokens: 0 } }) + row('m3', 1, { usage: { cache_creation_input_tokens: 50 } }));
  expect((await readAll()).said.map(({ write5m, write1h }) => [write5m, write1h])).toEqual([[30, 0], [10, 20], [30, 20]]);
});

test('a half-written last line waits for the next look, and then counts once', async () => {
  const last = row('m2', 7);
  writeFileSync(file, row('m1', 5) + last.slice(0, 80));
  const first = await readAll();
  expect(first).toMatchObject({ ids: ['m1'], odd: [], isCut: true });
  appendFileSync(file, last.slice(80));
  expect(await readAll(first.readTo)).toMatchObject({ ids: ['m2'], odd: [], isCut: false });
});

test('a transcript that grows during the read loses nothing, and nothing is read twice', async () => {
  const long = (id: string) => row(id, 1, { content: 'ä'.repeat(500) });
  writeFileSync(file, long('m1') + long('m2') + long('m3'));
  const seen: string[] = [];
  let readTo = 0;
  // A line can be longer than what is read at once.
  for await (const piece of readSaid(file, 0, 0, 300)) {
    if (!seen.length) appendFileSync(file, long('m4') + long('m5'));
    seen.push(...piece.said.map(({ message }) => message));
    readTo = piece.readTo;
  }
  const rest = await readAll(readTo, 0, 300);
  expect([...seen, ...rest.ids]).toEqual(['m1', 'm2', 'm3', 'm4', 'm5']);
  expect((await readAll(rest.readTo)).ids).toEqual([]);
});

test('a file that became shorter is read from the start again', async () => {
  writeFileSync(file, row('m1', 5) + row('m2', 5));
  const { readTo } = await readAll();
  truncateSync(file, row('m1', 5).length + 1);
  expect((await readAll(readTo)).ids).toEqual(['m1']);
});

test('what lgtm does not know in a message is noticed and never becomes a 0', async () => {
  const odd = [
    row('m1', 5, { usage: { input_tokens: undefined } }), row('m1', 5, { usage: { cache_read_input_tokens: 'many' } }), row('', 5), row('m1', 5, { usage: undefined as never }).replace(/"usage".*?\}\}/, '"tokens":{}'),
    '{"type":"assistant", broken\n',
  ];
  for (const line of odd) {
    writeFileSync(file, line);
    const { ids, odd } = await readAll();
    expect({ ids, odd: odd.length }, line).toEqual({ ids: [], odd: 1 });
  }
});

test('from your own chat only what is new enough is read, and an odd line from before does not matter', async () => {
  writeFileSync(file, row('old', 5) + row('bad', 5, { usage: { output_tokens: null } }) + row('new', 5, { at: AT + 1000 }));
  expect(await readAll(0, AT + 1000)).toMatchObject({ ids: ['new'], odd: [] });
});

test('the files of a chat are its own and those of its helpers, in every folder', async () => {
  const other = join(config, 'projects', 'C--shop-copy');
  mkdirSync(join(config, 'projects', 'C--shop', 'c1', 'subagents', 'deep'), { recursive: true });
  mkdirSync(other);
  const files = [file, join(other, 'c1.jsonl'), join(config, 'projects', 'C--shop', 'c1', 'subagents', 'agent-a.jsonl'), join(config, 'projects', 'C--shop', 'c1', 'subagents', 'deep', 'agent-b.jsonl')];
  for (const one of [...files, join(other, 'c2.jsonl'), join(config, 'projects', 'C--shop', 'c1', 'subagents', 'agent-a.meta.json')]) writeFileSync(one, '');
  expect((await filesOfChat('c1', [config])).sort()).toEqual(files.sort());
  expect(await filesOfChat('nowhere', [config, join(config, 'not there')])).toEqual([]);
});

test('every line that lgtm can not read is told with its own time', async () => {
  const bad = (at: number) => row('bad', 5, { at, usage: { output_tokens: null } });
  writeFileSync(file, bad(AT) + row('m1', 5, { at: AT + 1 }) + bad(AT + 2));
  expect(await readAll()).toMatchObject({ ids: ['m1'], odd: [AT, AT + 2] });
});

test('a cut-off last line is told, also when the look finds nothing else, and a whole one is not', async () => {
  writeFileSync(file, row('m1', 5) + '{"type":"assi');
  const { readTo, isCut } = await readAll();
  expect([isCut, (await readAll(readTo)).isCut]).toEqual([true, true]);
  writeFileSync(file, row('m1', 5));
  expect((await readAll()).isCut).toBe(false);
});

test('config folders that link to one folder of transcripts give each file once', async () => {
  writeFileSync(file, '');
  const linked = ['a', 'b'].map((name) => {
    const other = join(config, name);
    mkdirSync(other);
    symlinkSync(join(config, 'projects'), join(other, 'projects'), 'junction');
    return other;
  });
  expect(await filesOfChat('c1', [...linked, config])).toEqual([file]);
});
