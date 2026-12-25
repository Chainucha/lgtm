import { useCallback, useEffect, useRef, useState } from 'react';
import type { Board, BoardNote, BoardView } from '../../store/board.ts';
import { messageOf, send } from '../api.ts';

export type Spot = { x: number; y: number };
export type Places = Record<string, Spot>;

const SAVE_TEXT_AFTER_MS = 500;
export const noteCard = (id: string) => `note ${id}`;

/** What you arranged yourself: moved cards and notes. The page shows a change at once and saves it behind it. */
export function useBoard(view: BoardView) {
  const [board, setBoard] = useState<Board | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const texts = useRef(new Map<string, { text: string; timer: ReturnType<typeof setTimeout> }>());

  const save = useCallback(async (...call: Parameters<typeof send>) => {
    try {
      await send(...call);
      setProblem(null);
    } catch (error) {
      setProblem(`This change is not saved. ${messageOf(error)}`);
    }
  }, []);

  useEffect(() => {
    let gone = false;
    const load = async () => {
      try {
        const answer = await fetch('/api/board');
        if (!answer.ok) throw new Error(await answer.text());
        const read = (await answer.json()) as Board;
        if (!gone) setBoard(read);
      } catch (error) {
        if (!gone) setProblem(messageOf(error));
      }
    };
    void load();
    return () => {
      gone = true;
    };
  }, []);

  const flush = useCallback((id: string) => {
    const waiting = texts.current.get(id);
    if (!waiting) return;
    clearTimeout(waiting.timer);
    texts.current.delete(id);
    void save('PUT', `/api/board/notes/${id}`, { text: waiting.text });
  }, [save]);

  useEffect(() => {
    const flushAll = () => [...texts.current.keys()].forEach(flush);
    window.addEventListener('pagehide', flushAll);
    return () => {
      window.removeEventListener('pagehide', flushAll);
      flushAll();
    };
  }, [flush]);

  const places: Places = {};
  for (const { view: on, card, x, y } of board?.places ?? []) if (on === view) places[card] = { x, y };

  const place = (moved: Places) =>
    setBoard((last) => last && {
      ...last,
      places: [...last.places.filter((one) => one.view !== view || !(one.card in moved)), ...Object.entries(moved).map(([card, spot]) => ({ view, card, ...spot }))],
    });

  return {
    loaded: board !== null,
    problem,
    places,
    notes: board?.notes ?? [],
    move(moved: Places) {
      place(moved);
      void save('PUT', '/api/board/places', { view, moved: Object.entries(moved).map(([card, spot]) => ({ card, ...spot })) });
    },
    tidy() {
      setBoard((last) => last && { ...last, places: last.places.filter((one) => one.view !== view || one.card.startsWith('note ')) });
      void save('DELETE', `/api/board/places/${view}`);
    },
    addNote(spot: Spot, note: BoardNote = { id: crypto.randomUUID(), text: '' }) {
      setBoard((last) => last && { ...last, notes: [...last.notes.filter(({ id }) => id !== note.id), note] });
      void save('PUT', `/api/board/notes/${note.id}`, { text: note.text });
      this.move({ [noteCard(note.id)]: spot });
      return note.id;
    },
    write(id: string, text: string) {
      setBoard((last) => last && { ...last, notes: last.notes.map((note) => (note.id === id ? { id, text } : note)) });
      clearTimeout(texts.current.get(id)?.timer);
      texts.current.set(id, { text, timer: setTimeout(() => flush(id), SAVE_TEXT_AFTER_MS) });
    },
    flush,
    dropNote(id: string) {
      flush(id);
      setBoard((last) => last && { ...last, notes: last.notes.filter((note) => note.id !== id) });
      void save('DELETE', `/api/board/notes/${id}`);
    },
  };
}
