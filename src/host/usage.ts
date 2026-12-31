import { open, readdir, realpath, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { Tokens } from '../core/weigh.ts';

// The transcripts belong to Claude Code and can change with any version. What does not fit here is noticed and never counted as 0.
const count = z.int().nonnegative();
const answer = z.object({
  timestamp: z.iso.datetime({ offset: true }),
  message: z.object({
    id: z.string().min(1),
    model: z.string(),
    usage: z.object({
      input_tokens: count,
      output_tokens: count,
      cache_creation_input_tokens: count,
      cache_read_input_tokens: count,
      cache_creation: z.object({ ephemeral_5m_input_tokens: count, ephemeral_1h_input_tokens: count }).nullish(),
    }),
  }),
});

const HELPER_FILE = /(^|[\\/])agent-[^\\/]+\.jsonl$/;
const AT_ONCE = 4 * 1024 * 1024;

/** One message of Claude. It can stand in a file several times, and then the largest number of each kind is the right one. */
export type Said = Tokens & { message: string; at: number; model: string };
/** What a part of a file told. `readTo` is where the next look goes on. `odd` has the time of each line that lgtm could not read, and `isCut` means that the file ends in the middle of a line. */
export type Piece = { readTo: number; said: Said[]; odd: number[]; isCut: boolean };

/** What isn't there is empty. What can't be read is an error. */
const orNothing = <T>(nothing: T) => (error: NodeJS.ErrnoException): T => {
  if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return nothing;
  throw error;
};
const namesIn = (folder: string, recursive = false): Promise<string[]> => readdir(folder, { recursive, encoding: 'utf8' }).catch(orNothing([]));

/** The transcripts of a chat and of all its helpers. A chat that went on in another folder has more than one of its own. */
export async function filesOfChat(chat: string, configs: string[]): Promise<string[]> {
  // Orca lets the config folders of its profiles share one folder of transcripts.
  const shared = await Promise.all(configs.map((config) => realpath(join(config, 'projects')).catch(orNothing(null))));
  const files = await Promise.all([...new Set(shared)].map(async (projects) => {
    if (projects === null) return [];
    return Promise.all((await namesIn(projects)).map(async (name) => {
      const folder = join(projects, name);
      const own = join(folder, `${chat}.jsonl`);
      const helpers = join(folder, chat, 'subagents');
      const [mine, theirs] = await Promise.all([stat(own).then(() => [own], orNothing([])), namesIn(helpers, true)]);
      return [...mine, ...theirs.filter((file) => HELPER_FILE.test(file)).map((file) => join(helpers, file))];
    }));
  }));
  return files.flat(2);
}

function readLine(line: string): Said | { odd: number | null } | null {
  if (!line.includes('"assistant"')) return null;
  let row: { type?: unknown; timestamp?: unknown };
  try {
    row = JSON.parse(line);
  } catch {
    return { odd: null };
  }
  if (row?.type !== 'assistant') return null;
  const read = answer.safeParse(row);
  if (!read.success) return { odd: Date.parse(String(row.timestamp)) || null };
  const { timestamp, message: { id, model, usage } } = read.data;
  const { input_tokens: input, output_tokens: output, cache_read_input_tokens: cached, cache_creation_input_tokens: written, cache_creation: split } = usage;
  const write1h = split?.ephemeral_1h_input_tokens ?? 0;
  // The two numbers can say less or more than the sum beside them. What has no length counts as the usual 5 minutes.
  return { message: id, at: Date.parse(timestamp), model, input, write5m: Math.max(split?.ephemeral_5m_input_tokens ?? 0, written - write1h), write1h, read: cached, output };
}

/**
 * Reads what is new in a transcript since `from`, in pieces, because a file can be over 100 MB. What came before the time `since` is left out.
 * It ends where the file ended when the read began. Claude may be writing the last line right now, so half a line waits for the next look, and the last piece says so.
 */
export async function* readSaid(file: string, from: number, since: number, atOnce = AT_ONCE): AsyncGenerator<Piece> {
  await using handle = await open(file);
  const { size } = await handle.stat();
  let start = from > size ? 0 : from;
  let length = atOnce;
  let lastAt: number | null = null;
  while (start < size) {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(Math.min(length, size - start)), 0, undefined, start);
    const whole = buffer.subarray(0, bytesRead).lastIndexOf('\n') + 1;
    if (!whole) {
      if (start + bytesRead < size && bytesRead) {
        length *= 2;
        continue;
      }
      if (bytesRead) yield { readTo: start, said: [], odd: [], isCut: true };
      return;
    }
    const said: Said[] = [];
    const odd: number[] = [];
    for (const line of buffer.toString('utf8', 0, whole).split('\n')) {
      const read = readLine(line);
      if (!read) continue;
      const at: number = 'odd' in read ? (read.odd ?? lastAt ?? Date.now()) : read.at;
      lastAt = at;
      if (at < since) continue;
      if ('odd' in read) odd.push(at);
      else said.push(read);
    }
    start += whole;
    length = atOnce;
    yield { readTo: start, said, odd, isCut: false };
  }
}
