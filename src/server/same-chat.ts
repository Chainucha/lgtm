import { resolve } from 'node:path';
import { isInside } from '../folders/copy.ts';
import type { Chat, Session } from '../host/host.ts';

/** One of each chat. The window with the latest change stands for a chat that is open twice. */
export const onceEach = (chats: Chat[]): Chat[] => [...new Map(chats.toSorted((a, b) => a.since - b.since).map((chat) => [chat.id, chat])).values()];

/**
 * Finds the Claude chat behind each Orca row, by row id. Orca doesn't give Claude's id of a chat, so this goes by, in this order:
 * a helper that both know, a name that only one row and one chat in a folder have, and the only row and chat left over in a folder.
 * A row that could be more than one chat is not in the answer.
 */
export function sameChats(sessions: Session[], chats: Chat[]): Map<string, Chat> {
  const found = new Map<string, Chat>();
  // A closed terminal runs nothing.
  let rows = sessions.filter(({ terminal }) => terminal !== null);
  let free = chats.filter(({ where }) => where === 'orca');

  function link(row: Session, chat: Chat): void {
    found.set(row.id, chat);
    rows = rows.filter((one) => one !== row);
    free = free.filter((one) => one !== chat);
  }

  for (const row of rows) {
    const owner = free.find(({ helpers }) => helpers.some(({ id }) => row.helperIds.includes(id)));
    if (owner) link(row, owner);
  }

  // A project can hold copies of itself, so the innermost folder counts.
  const folders = [...new Set(sessions.map(({ folder }) => resolve(folder)))].sort((a, b) => b.length - a.length);
  const folderOf = (path: string) => folders.find((folder) => isInside(folder, path));
  for (const folder of folders) {
    const here = () => ({ rows: rows.filter((row) => folderOf(row.folder) === folder), chats: free.filter((chat) => folderOf(chat.folder) === folder) });
    for (const row of here().rows) {
      const now = here();
      const named = now.chats.filter(({ title }) => title && title === row.title);
      if (named.length === 1 && now.rows.filter(({ title }) => title === row.title).length === 1) link(row, named[0]!);
    }
    const left = here();
    if (left.rows.length === 1 && left.chats.length === 1) link(left.rows[0]!, left.chats[0]!);
  }
  return found;
}
