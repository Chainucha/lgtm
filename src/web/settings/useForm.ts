import { useRef, useState } from 'react';
import { ask, keep, messageOf, OutOfDate, problemsIn, readKept, useKept } from '../api.ts';
import { onTopOf, type Read, sameText, without, type Wrong, wrongIn } from './forms.ts';

/** `from` is the saved text it started from, and `version` names that file. */
type Draft<T> = { text: T; from: T; version: string | null };
type Drafts = Record<string, Draft<object>>;
const DRAFTS = 'settings.drafts';

/** The project whose settings these are, or null for the general ones. A project may be called "general", so that has another name here. */
export type Place = string | null;
const keyOf = (place: Place) => place ?? '';
/** A project may be called "constructor" too. */
const draftIn = (drafts: Drafts, key: string) => (Object.hasOwn(drafts, key) ? drafts[key] : undefined);
/** Your changes live in this browser until you save, so nothing asks "leave without saving?". */
export function useDrafts(): (place: Place) => boolean {
  const [drafts] = useKept<Drafts>(DRAFTS, {}, { everyTab: true });
  return (place) => !!draftIn(drafts, keyOf(place));
}

type Options<T extends object, V> = {
  place: Place;
  /** The file as it is now. */
  saved: { text: T; version: string | null };
  read: (text: T) => Read<V>;
  path: string;
  bodyOf: (value: V) => object;
  /** Loads the file again. */
  load: () => Promise<void>;
};

/** The fields of one file: the saved text, with your changes on top. */
export function useForm<T extends object, V>({ place, saved, read, path, bodyOf, load }: Options<T, V>) {
  const key = keyOf(place);
  const [drafts] = useKept<Drafts>(DRAFTS, {}, { everyTab: true });
  const [wrong, setWrong] = useState<Wrong>({});
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  /** Goes up with each save that did not work, so that the page can go to what is wrong. */
  const [refused, setRefused] = useState(0);
  const latest = useRef(saved);
  latest.current = saved;

  // A draft from before an update of lgtm can lack a field.
  const whole = (draft: Draft<T> | undefined): Draft<T> | undefined => draft && { ...draft, text: { ...latest.current.text, ...draft.from, ...draft.text }, from: { ...latest.current.text, ...draft.from } };
  const draftNow = () => whole(draftIn(readKept<Drafts>(DRAFTS, {}), key) as Draft<T> | undefined);
  const put = (draft: Draft<T> | undefined) => {
    const { [key]: _, ...others } = readKept<Drafts>(DRAFTS, {});
    keep(DRAFTS, draft && !sameText(draft.text, draft.from) ? { ...others, [key]: draft } : others);
  };
  const forget = () => {
    setWrong({});
    setFailed('');
  };
  const refuse = (found: Wrong) => {
    setWrong(found);
    setRefused((n) => n + 1);
  };

  const draft = whole(draftIn(drafts, key) as Draft<T> | undefined);
  return {
    text: draft?.text ?? saved.text,
    changed: !!draft, wrong, failed, busy, justSaved, refused,
    /** The file changed after you started. */
    outOfDate: !!draft && !busy && draft.version !== saved.version,

    /** `place` is the field, or the list that got longer or shorter. */
    edit(change: (text: T) => T, place: string) {
      const base = draftNow() ?? { text: latest.current.text, from: latest.current.text, version: latest.current.version };
      put({ ...base, text: change(base.text) });
      setWrong((now) => without(now, place));
      setFailed('');
      setJustSaved(false);
    },
    /** Goes back to the file. Gives a way to have your changes again. */
    undo(): () => void {
      const old = draftNow();
      put(undefined);
      forget();
      // What you typed since then stays on top.
      return () => {
        const now = draftNow();
        put(old && now ? { ...old, text: onTopOf(old.text, now.text, now.from) } : (old ?? now));
      };
    },
    /** Your changes on the file as it is now. */
    takeNewest() {
      const old = draftNow();
      if (old) put({ text: onTopOf(latest.current.text, old.text, old.from), from: latest.current.text, version: latest.current.version });
      forget();
    },
    async save() {
      const sent = draftNow();
      if (!sent || busy) return;
      const { value, problems } = read(sent.text);
      forget();
      if (problems.length) return refuse(wrongIn(problems, sent.text, value));
      setBusy(true);
      try {
        const answer = await ask(path, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ version: sent.version, ...bodyOf(value) }) });
        const { version } = (await answer.json()) as { version: string | null };
        await load();
        // You may have typed on while it was sent.
        const now = draftNow();
        if (now) put({ text: now.text, from: sent.text, version });
        setJustSaved(true);
      } catch (error) {
        const found = problemsIn(messageOf(error));
        if (found) refuse(wrongIn(found, sent.text, value));
        else setFailed(messageOf(error));
        if (error instanceof OutOfDate) await load();
      } finally {
        setBusy(false);
      }
    },
  };
}
export type Form<T extends object> = Omit<ReturnType<typeof useForm<T, unknown>>, 'text'> & { text: T };
