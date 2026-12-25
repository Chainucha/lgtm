import type { DatabaseSync } from 'node:sqlite';

export const BOARD_VIEWS = ['project', 'team', 'overall'] as const;
export type BoardView = (typeof BOARD_VIEWS)[number];

/** Where you put a card or a note yourself. Everything else is laid out by the page. */
export type BoardPlace = { view: BoardView; card: string; x: number; y: number };
/** Without a spot, the card goes back to its lane. */
export type BoardMove = { view: BoardView; card: string; x: number | null; y: number | null };
export type BoardNote = { id: string; text: string };
export type Board = { places: BoardPlace[]; notes: BoardNote[] };

export const BOARD_SCHEMA = `CREATE TABLE board_places (
     view TEXT NOT NULL,
     card TEXT NOT NULL,
     x REAL NOT NULL,
     y REAL NOT NULL,
     PRIMARY KEY (view, card)
   ) STRICT;
   CREATE TABLE board_notes (
     id TEXT PRIMARY KEY,
     at INTEGER NOT NULL,
     text TEXT NOT NULL
   ) STRICT;`;

export function createBoardStore(db: DatabaseSync) {
  const allPlaces = db.prepare('SELECT view, card, x, y FROM board_places');
  const allNotes = db.prepare('SELECT id, text FROM board_notes ORDER BY at, id');
  const savePlace = db.prepare(
    'INSERT INTO board_places (view, card, x, y) VALUES (?, ?, ?, ?) ON CONFLICT (view, card) DO UPDATE SET x = excluded.x, y = excluded.y',
  );
  const tidy = db.prepare("DELETE FROM board_places WHERE view = ? AND card NOT LIKE 'note %'");
  const forget = db.prepare('DELETE FROM board_places WHERE view = ? AND card = ?');
  const saveNote = db.prepare('INSERT INTO board_notes (id, at, text) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET text = excluded.text');
  const dropNote = db.prepare('DELETE FROM board_notes WHERE id = ?');

  return {
    read: (): Board => ({ places: allPlaces.all() as BoardPlace[], notes: allNotes.all() as BoardNote[] }),
    move: ({ view, card, x, y }: BoardMove) => void (x === null || y === null ? forget.run(view, card) : savePlace.run(view, card, x, y)),
    /** Puts the cards of one view back in their lanes. Notes stay where you left them. */
    tidy: (view: BoardView) => void tidy.run(view),
    /** The page makes the id, so sending the same note twice changes nothing. */
    saveNote: ({ id, text }: BoardNote, at = Date.now()) => void saveNote.run(id, at, text),
    /** Its place is kept, so undo brings the note back where it was. */
    dropNote: (id: string) => void dropNote.run(id),
  };
}
