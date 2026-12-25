import { isDeepStrictEqual } from 'node:util';
import { isMap, isScalar, isSeq, parseDocument, type YAMLMap, type YAMLSeq } from 'yaml';
import type { Step, Team } from '../core/loop.ts';
import { FileMistake, parseTeam, teamFile } from './files.ts';

type Fields = Record<string, unknown>;

/** Sets only what is different, so a value that stays also keeps how it is written. */
function setFields(map: YAMLMap, before: Fields, after: Fields): void {
  for (const key of Object.keys(map.toJSON() as Fields)) if (after[key] === undefined) map.delete(key);
  for (const [key, value] of Object.entries(after)) {
    if (value === undefined || value === before[key]) continue;
    const node = map.get(key, true);
    if (isScalar(node)) node.value = value;
    else map.set(key, value);
  }
}

/**
 * The parser hangs the comment above the first step on the list, and one below an indented comment on the step before it.
 * This gives them to the step they stand above, so they move with it, and leaves the last comment at the end.
 */
function giveCommentsToSteps(list: YAMLSeq, content: string): void {
  const steps = list.items.filter((item) => isMap(item));
  if (steps[0] && list.commentBefore) {
    const lines = list.commentBefore.split('\n');
    const besideTheKey = /^steps[ \t]*:[ \t]*#/m.test(content) ? lines.splice(0, 1) : [];
    if (lines.length) steps[0].commentBefore = [...lines, ...(steps[0].commentBefore ? [steps[0].commentBefore] : [])].join('\n');
    list.commentBefore = besideTheKey[0] ?? null;
  }

  steps.forEach((step, i) => {
    if (!step.comment) return;
    const next = steps[i + 1];
    const column = step.range![0] - content.lastIndexOf('\n', step.range![0]) - 1;
    const lines = content.slice(step.range![0], next?.range![0]).split('\n');
    if (next) lines.pop();
    const above: string[] = [];
    for (let line = lines.pop(); line !== undefined; line = lines.pop()) {
      const found = /^([ \t]*)(?:#(.*))?$/.exec(line);
      if (!found || (found[2] !== undefined && found[1]!.length >= column)) break;
      if (found[2] !== undefined || above[0]) above.unshift(found[2] ?? '');
    }
    const comment = above.join('\n').replace(/^\n+/, '');
    if (!comment || !step.comment.endsWith(comment)) return;
    const own = step.comment.slice(0, -comment.length);
    step.comment = own.trimEnd() || null;
    if (next) {
      next.commentBefore = [comment, ...(next.commentBefore ? [next.commentBefore] : [])].join('\n');
      next.spaceBefore ||= own.endsWith('\n\n');
    } else list.comment = [comment, ...(list.comment ? [list.comment] : [])].join('\n');
  });
}

function setSteps(list: YAMLSeq, before: Step[], after: Step[], make: (step: Step) => unknown): void {
  const first = list.items[0];
  const known = new Map(list.items.flatMap((item) => (isMap(item) ? [[item.get('id'), item] as const] : [])).reverse());
  list.items = after.map((step) => {
    const item = known.get(step.id);
    if (!item) return make(step);
    setFields(item, before.find(({ id }) => id === step.id) ?? {}, step);
    return item;
  });
  // The empty line between two steps belongs to the place, not to the step.
  const top = list.items[0];
  if (isMap(top) && isMap(first) && top !== first) [first.spaceBefore, top.spaceBefore] = [top.spaceBefore, false];
}

/** The text of a team file with this team in it. Comments, the order of keys and unchanged values stay as they are. */
export function withTeam(file: string, content: string, team: Team): string {
  const text = content.replaceAll('\r\n', '\n');
  const doc = parseDocument(text);
  if (doc.errors.length) parseTeam(file, content);
  const cannot = () => new FileMistake(`${file} is written in a way that lgtm can't change without losing something. Change it in an editor`);
  if (!isMap(doc.contents)) throw cannot();

  try {
    const read = teamFile.safeParse(doc.toJS());
    if (isDeepStrictEqual(read.data, team)) return content;
    const { steps, ...fields } = team;
    const list = doc.get('steps');
    const { steps: stepsBefore = [], ...fieldsBefore } = read.data ?? {};
    if (isSeq(list)) {
      giveCommentsToSteps(list, text);
      setSteps(list, stepsBefore, steps, (step) => doc.createNode(step));
    } else doc.set('steps', steps);
    setFields(doc.contents, { ...fieldsBefore, steps }, { ...fields, steps });
    const after = doc.toString({ lineWidth: 0 });
    if (isDeepStrictEqual(parseTeam(file, after), team)) return content.includes('\r\n') ? after.replaceAll('\n', '\r\n') : after;
  } catch {
    throw cannot();
  }
  throw cannot();
}
