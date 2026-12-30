import { isDeepStrictEqual } from 'node:util';
import { type Document, isMap, isNode, isScalar, isSeq, parseDocument, visit, type YAMLMap, type YAMLSeq } from 'yaml';
import type { z } from 'zod';
import { FileMistake } from './files.ts';

type Fields = Record<string, unknown>;
type Shape<T> = { schema: z.ZodType<T>; parse: (file: string, content: string) => T };

const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);
/** What an item of a list is called, so that it is known again in another place or with other values. */
const nameOf = (item: unknown) => (isFields(item) ? (item.id ?? item.name) : item);
const withoutName = ({ id: _id, name: _name, ...rest }: Fields) => rest;
const isRenamed = (before: unknown, after: unknown) => isFields(before) && isFields(after) && isDeepStrictEqual(withoutName(before), withoutName(after));
/** Another name and another value in one save. What still has the same command or files is the same item. Steps of a team often share theirs, and they have an id. */
const isAlike = (before: unknown, after: unknown) =>
  isFields(before) && isFields(after) && !('id' in after) && Object.entries(withoutName(after)).some(([key, value]) => typeof value === 'object' || typeof value === 'string' ? isDeepStrictEqual(value, before[key]) : false);

/** A file can write out what it could leave out. `false` and an empty list say the same as nothing. */
function said(value: unknown): unknown {
  if (Array.isArray(value)) return value.length ? value.map(said) : undefined;
  if (isFields(value)) return Object.fromEntries(Object.entries(value).flatMap(([key, inner]) => (said(inner) === undefined ? [] : [[key, said(inner)]])));
  return value === false ? undefined : value;
}
const isSame = (one: unknown, other: unknown) => isDeepStrictEqual(said(one), said(other));

/** Its own comment goes with a key. What stands above an empty line before that is about the file, so the next key gets it. */
function drop(map: YAMLMap, key: string): void {
  const at = map.items.findIndex((pair) => isScalar(pair.key) && pair.key.value === key);
  const gone = map.items[at]?.key;
  const comment = (isNode(gone) && gone.commentBefore) || '';
  const above = comment.slice(0, Math.max(comment.lastIndexOf('\n\n'), 0));
  map.delete(key);
  if (!above) return;
  const next = map.items[at]?.key;
  if (isNode(next)) next.commentBefore = [above, ...(next.commentBefore ? [next.commentBefore] : [])].join('\n\n');
  else map.comment = [...(map.comment ? [map.comment] : []), above].join('\n\n');
}

/** Gives back the node for this place. It changes only what is different, so a value that stays also keeps how it is written. */
function put(doc: Document, node: unknown, before: unknown, after: unknown): unknown {
  if (node && isSame(before, after)) return node;
  if (isMap(node) && isFields(after)) {
    const was = isFields(before) ? before : {};
    for (const key of Object.keys(node.toJSON() as Fields)) if (after[key] === undefined && !(key in was && isSame(was[key], undefined))) drop(node, key);
    for (const [key, value] of Object.entries(after)) {
      if (value !== undefined && !isSame(value, was[key])) node.set(key, put(doc, node.get(key, true), was[key], value));
    }
  } else if (isSeq(node) && Array.isArray(after)) setItems(doc, node, Array.isArray(before) ? before : [], after);
  else if (isScalar(node) && typeof after !== 'object') node.value = after;
  else return doc.createNode(after);
  return node;
}

function setItems(doc: Document, list: YAMLSeq, before: unknown[], after: unknown[]): void {
  const first = list.items[0];
  const left = list.items.map((item, i) => ({ item, was: before[i] }));
  const take = (fits: (was: unknown) => boolean) => {
    const at = left.findIndex(({ was }) => fits(was));
    return at < 0 ? undefined : left.splice(at, 1)[0];
  };
  const known = after.map((value) => take((was) => nameOf(was) === nameOf(value)));
  const renamed = after.map((value, i) => known[i] ?? take((was) => isRenamed(was, value)));
  list.items = after.map((value, i) => {
    const found = renamed[i] ?? take((was) => isAlike(was, value));
    return put(doc, found?.item, found?.was, value);
  });
  // The empty line between two items belongs to the place, not to the item.
  const top = list.items[0];
  if (isNode(top) && isNode(first) && top !== first) [first.spaceBefore, top.spaceBefore] = [top.spaceBefore, false];
}

/**
 * The parser hangs the comment above the first item on the list, and one below an indented comment on the item before it.
 * This gives them to the item they stand above, so they move with it, and leaves the last comment at the end.
 */
function giveCommentsToItems(list: YAMLSeq, text: string, keyEnd: number): void {
  const items = list.items.filter((item) => isNode(item));
  if (items[0] && list.commentBefore) {
    const lines = list.commentBefore.split('\n');
    const besideTheKey = /^[ \t]*:[ \t]*#/.test(text.slice(keyEnd)) ? lines.splice(0, 1) : [];
    if (lines.length) items[0].commentBefore = [...lines, ...(items[0].commentBefore ? [items[0].commentBefore] : [])].join('\n');
    list.commentBefore = besideTheKey[0] ?? null;
  }

  items.forEach((item, i) => {
    if (!item.comment) return;
    const next = items[i + 1];
    const column = item.range![0] - text.lastIndexOf('\n', item.range![0]) - 1;
    const lines = text.slice(item.range![0], next?.range![0] ?? list.range![2]).split('\n');
    if (next) lines.pop();
    const above: string[] = [];
    for (let line = lines.pop(); line !== undefined; line = lines.pop()) {
      const found = /^([ \t]*)(?:#(.*))?$/.exec(line);
      if (!found || (found[2] !== undefined && found[1]!.length >= column)) break;
      if (found[2] !== undefined || above[0]) above.unshift(found[2] ?? '');
    }
    const comment = above.join('\n').replace(/^\n+/, '');
    if (!comment || !item.comment.endsWith(comment)) return;
    const own = item.comment.slice(0, -comment.length);
    item.comment = own.trimEnd() || null;
    if (next) {
      next.commentBefore = [comment, ...(next.commentBefore ? [next.commentBefore] : [])].join('\n');
      next.spaceBefore ||= own.endsWith('\n\n');
    } else list.comment = [comment, ...(list.comment ? [list.comment] : [])].join('\n');
  });
}

/** The library writes `[a]` as `[ a ]`, and a long command that goes on in a second line as one line. */
function parseKeeping(text: string): Document.Parsed {
  const doc = parseDocument(text, {
    customTags: (tags) => tags.map((tag) => {
      if (typeof tag === 'string' || tag.tag !== 'tag:yaml.org,2002:str' || !tag.stringify) return tag;
      const { stringify } = tag;
      return {
        ...tag,
        stringify(item, ctx, ...rest) {
          const lines = item.range && item.type === 'PLAIN' && item.value === item.source ? text.slice(item.range[0], item.range[1]).split('\n') : [];
          return lines.length > 1 ? lines.map((line) => line.trim()).join(`\n${ctx.indent}`) : stringify(item, ctx, ...rest);
        },
      };
    }),
  });
  if (doc.errors.length) return doc;
  visit(doc, {
    Pair(_, { key, value }) {
      if (isSeq(value) && !value.flow && isScalar(key)) giveCommentsToItems(value, text, key.range![1]);
    },
    Collection(_, node) {
      const source = node.flow && node.range ? text.slice(node.range[0], node.range[1]) : '\n';
      if (source.includes('\n')) return;
      const [before, write] = [node.toJS(doc), node.toString.bind(node)];
      node.toString = (ctx, ...rest) =>
        isDeepStrictEqual(node.toJS(doc), before) ? source : write(ctx && { ...ctx, flowCollectionPadding: /^.\s/.test(source) ? ' ' : '' }, ...rest);
    },
  });
  return doc;
}

/** The text of a file with this value in it. Comments, the order of keys and unchanged values stay as they are. */
export function withValue<T>(file: string, content: string, value: T, { schema, parse }: Shape<T>): string {
  const text = content.replaceAll('\r\n', '\n');
  const doc = parseKeeping(text);
  if (doc.errors.length) parse(file, content);
  const cannot = () => new FileMistake(`${file} is written in a way that lgtm can't change without losing something. Change it in an editor`);
  const top = doc.contents ?? doc.createNode({});
  if (!isMap(top)) throw cannot();

  try {
    const raw = doc.toJS() ?? {};
    const read = schema.safeParse(raw);
    if (isSame(read.data, value)) return content;
    put(doc, top, read.data ?? raw, value);
    doc.contents = top as typeof doc.contents;
    const after = doc.toString({ lineWidth: 0 });
    if (isSame(parse(file, after), value)) return content.includes('\r\n') ? after.replaceAll('\n', '\r\n') : after;
  } catch {
    throw cannot();
  }
  throw cannot();
}
