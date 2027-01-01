import { ChevronLeft } from 'lucide-react';
import { type CSSProperties, type ReactNode, useState } from 'react';
import { ActButton } from '@/components/ActButton.tsx';
import { Ask } from '@/components/Ask.tsx';
import { Choice } from '@/components/Choice.tsx';
import { Button } from '@/components/ui/button.tsx';
import { type ContestReview, messageOf, post, ask, type TaskLine, useContest, useSlow } from '../api.ts';
import { Bar } from '../review/Bar.tsx';
import { type Asking, ChangeSheet, sendChanges, useChanges } from '../review/Comments.tsx';
import { Changes } from '../review/Changes.tsx';
import { Checks } from '../review/Checks.tsx';
import { sizeOf } from '../review/files.ts';
import { isCalm, type Judged, Proof, savePick } from '../review/Proof.tsx';
import { ClaimMark } from '../review/Says.tsx';
import { LostTests, TimesLine } from '../review/Since.tsx';
import { lookAt } from '../review/Stops.tsx';
import { usedLine } from '../review/tokens.ts';
import { type Sending, useSending } from '../review/useSending.ts';
import { VerdictText } from '../review/Verdict.tsx';
import { ALERT_TEXT, count, splitDecision } from '../words.ts';
import { addressOf, contestIn } from '../work.ts';
import { AttemptHead } from './AttemptHead.tsx';
import { PickSheet } from './PickSheet.tsx';
import { type Attempt, databaseIn, decisionRows, heirWords, manifestLines, modelsOf } from './rows.ts';

type Props = { id: number; changedAt: string | undefined; next: TaskLine | null; desk: boolean };

/** All attempts of a contest side by side, and the place where you pick one. */
export function ContestPage({ id, changedAt, next, desk }: Props) {
  const { value, problem, load } = useContest(id, changedAt);
  const slow = useSlow(!value && !problem);
  if (value) return <Contest contest={value} problem={problem} reload={load} next={next} desk={desk} />;
  return (
    <main className="mx-auto w-full max-w-360 flex-1 p-4">
      {problem && <p role="alert" className="text-lead">{problem}</p>}
      {slow && <p role="status" className="text-soft">Loading the attempts</p>}
    </main>
  );
}

type Show = 'all' | number;
/** `at` is the attempt that the page asks about. It keeps what you saw when you pressed, so a newer version is never picked unseen. */
type Open = { what: 'pick'; of: Attempt } | { what: 'alone'; of: Attempt } | { what: 'none' } | { what: 'change'; of: Attempt; asking: Asking } | null;

function Contest({ contest: { line, attempts }, problem, reload, next, desk }: { contest: ContestReview; problem: string | null; reload: () => Promise<void>; next: TaskLine | null; desk: boolean }) {
  const sending = useSending(reload);
  const [show, setShow] = useState<Show>('all');
  const [looks, setLooks] = useState<Record<string, number>>({});
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  const shown = desk || show === 'all' ? attempts : attempts.filter(({ id }) => id === show);
  const { shared, own } = decisionRows(attempts);
  const letterOf = ({ contest }: Attempt) => contest!.letter;
  const undecided = !!contestIn(line) && line.open;
  /** The one that goes on, because you picked it or because the others ended. */
  const heir = line.contest!.alone ? attempts.find(({ id }) => id === line.id) : undefined;
  const many = shown.length > 1;

  /** One thing about every attempt. On a phone they stand under each other, each with its letter. */
  const columns = desk ? { gridTemplateColumns: `repeat(${attempts.length}, minmax(0, 1fr))` } : undefined;
  const row = (title: string, cell: (attempt: Attempt, i: number) => ReactNode, big = false) => (
    <section key={title} aria-label={title} className="space-y-3 border-t border-faint pt-4">
      <h2 className={big ? 'text-lead break-words' : 'text-label font-bold break-words'}>{splitDecision(title).title}</h2>
      <div className="grid items-start gap-4" style={columns}>
        {shown.map((attempt) => (
          <div key={attempt.id} role="group" aria-label={`Attempt ${letterOf(attempt)}`} data-attempt={letterOf(attempt)} className="min-w-0 space-y-2">
            {!desk && many && <p aria-hidden className="text-small text-soft">Attempt {letterOf(attempt)}</p>}
            {cell(attempt, attempts.indexOf(attempt))}
          </div>
        ))}
      </div>
    </section>
  );
  const proof = (attempt: Attempt, judged: Judged) => (
    <>
      <p className="text-small"><VerdictText {...judged} calm={isCalm(attempt)} /></p>
      <Proof
        review={attempt} judged={judged} sending={sending}
        at={lookAt(attempt, judged, Object.fromEntries(Object.entries(looks).flatMap(([key, at]) => (key.startsWith(`${attempt.id} `) ? [[key.slice(`${attempt.id} `.length), at]] : []))))}
        onLook={(at) => setLooks((last) => ({ ...last, [`${attempt.id} ${judged.decision.id}`]: at }))}
        onPick={(text) => void sending.run(() => savePick(attempt, judged, text))}
      />
    </>
  );

  return (
    <>
      <main className={`min-h-0 w-full flex-1 [--room:28rem] ${desk ? 'overflow-y-auto' : ''}`}>
        <div className="mx-auto max-w-360 space-y-6 px-4 pt-2 pb-8 sm:px-6">
          <header>
            {!desk && <Button asChild variant="ghost" className="-ml-3 h-11 gap-1 pr-3 pl-2 text-label text-soft"><a href="#/"><ChevronLeft aria-hidden className="size-5" />Work</a></Button>}
            <h1 className="pt-1 text-title break-words">{line.title}</h1>
            <p className="text-small text-soft">{line.project}, contest of {line.contest!.of} attempts{attempts.length < line.contest!.of && `, ${line.contest!.of - attempts.length} removed`}</p>
            <p role="status" className={`mt-2 break-words ${ALERT_TEXT[line.alert]}`}>{heir ? `${heirWords(line)}. ${heir.now}` : line.now}</p>
            {problem && <p role="alert" className="mt-2 text-red">{problem}</p>}
          </header>
          {!desk && <div data-switch className="sticky top-0 z-10 -mx-4 bg-page px-4 py-2 sm:-mx-6 sm:px-6"><Choice<Show> label="Show" value={show} onChange={setShow} options={[{ value: 'all', text: 'All' }, ...attempts.map((one) => ({ value: one.id, text: letterOf(one), name: `Attempt ${letterOf(one)}` }))]} /></div>}

          {/* On a wide page the letters stay in sight, so you always know whose column you read. */}
          {desk && <div aria-hidden className="sticky top-0 z-10 grid gap-4 border-b border-line bg-page py-2 text-label font-bold" style={columns}>{attempts.map((attempt) => <p key={attempt.id}>Attempt {letterOf(attempt)}</p>)}</div>}
          <section aria-label="The attempts" className="grid items-start gap-4" style={columns}>
            {shown.map((attempt) => <AttemptHead key={attempt.id} attempt={attempt} titled={!desk} sending={sending} onAsk={(asking) => setOpen({ what: 'change', of: attempt, asking })} onAlone={() => setOpen({ what: 'alone', of: attempt })} />)}
          </section>
          {row('Checks', (attempt) => <ChecksOf attempt={attempt} />)}
          {shared.map(({ text, of }) => row(text, (attempt, i) => (of[i] ? proof(attempt, of[i]) : <p className="text-soft">This attempt does not have this decision.</p>), true))}
          {own.some((all) => all.length > 0) && row('Decided in one attempt only', (attempt, i) => (own[i]!.length
            ? <ul className="space-y-4">{own[i]!.map((judged) => <li key={judged.decision.id} className="space-y-2"><p className="break-words">{splitDecision(judged.decision.text).title}</p>{proof(attempt, judged)}</li>)}</ul>
            : <p className="text-soft">None.</p>))}
          {row('What changed', (attempt) => <ChangedIn attempt={attempt} />)}
          {row('Tests from before', ({ tests }) => (!tests ? <p className="text-soft">lgtm has no list of them.</p> : tests.gone.length + tests.skipped.length ? <LostTests tests={tests} /> : <p className="text-soft">None is gone, renamed or skipped.</p>))}
          {row('What the agent says it left out', ({ inShort: { notDone } }) => <LeftOut said={notDone.said} text={notDone.text} />)}
          {row('How it was made', (attempt) => <MadeBy attempt={attempt} />)}
          {undecided && <div className="border-t border-faint pt-2"><Button variant="ghost" className="-ml-4 h-11 text-soft" onClick={() => setOpen({ what: 'none' })}>Pick none</Button></div>}
        </div>
      </main>
      {heir
        ? <Bar wide><Button asChild size="lg" className="@max-2xl:flex-1"><a href={`#/task/${heir.id}`}>Open attempt {letterOf(heir)}</a></Button></Bar>
        : !line.open ? <Bar wide><Button asChild size="lg" className="@max-2xl:flex-1"><a href={next ? addressOf(next) : '#/'}><span className="truncate">{next ? `Next: ${next.title}` : 'Work'}</span></a></Button></Bar>
          : <PickBar attempts={shown} columns={columns} sending={sending} onPick={(of) => setOpen({ what: 'pick', of })} />}
      {open?.what === 'pick' && <PickSheet attempt={open.of} others={attempts.filter((one) => one.id !== open.of.id && one.open).map(letterOf)} reload={reload} onClose={close} />}
      {open?.what === 'change' && <ChangeSheet review={open.of} asking={open.asking} reload={reload} onClose={close} />}
      {open?.what === 'alone' && <Ask title={`Go on with attempt ${letterOf(open.of)} alone?`} text="The work on every other attempt ends. This one builds its plan, with the change of the database, and you check it when it is ready." yes={`Go on with ${letterOf(open.of)}`} onNo={close} onYes={() => doing(`/api/tasks/${open.of.id}/alone`, reload, close)} />}
      {open?.what === 'none' && <Ask title="Pick none of the attempts?" text="The work on all of them ends, and nothing is merged. Each attempt keeps its page." yes="Pick none" onNo={close} onYes={() => doing(`/api/contests/${line.contest!.id}/none`, reload, close)} />}
    </>
  );
}

async function doing(path: string, reload: () => Promise<void>, close: () => void): Promise<string | null> {
  try {
    await ask(path, post());
  } catch (error) {
    return messageOf(error);
  }
  await reload();
  close();
  return null;
}

/** One button for each attempt that is ready, on a wide page below its column. They stand in the order of their letters, and none of them is the better one. */
function PickBar({ attempts, columns, sending, onPick }: { attempts: Attempt[]; columns: CSSProperties | undefined; sending: Sending; onPick: (attempt: Attempt) => void }) {
  const ready = attempts.filter(({ yourTurn }) => yourTurn);
  if (!ready.length) return null;
  const button = (attempt: Attempt) => <PickButton key={attempt.id} attempt={attempt} sending={sending} onPick={onPick} />;
  return (
    <Bar problem={sending.problem} wide>
      {columns ? <div className="grid flex-1 gap-4" style={columns}>{attempts.map((attempt) => <div key={attempt.id}>{attempt.yourTurn && button(attempt)}</div>)}</div> : ready.map(button)}
    </Bar>
  );
}

/** A pick and a change can't go together, so a change that you did not send takes its place. */
function PickButton({ attempt, sending, onPick }: { attempt: Attempt; sending: Sending; onPick: (attempt: Attempt) => void }) {
  const changes = useChanges(attempt);
  const { letter } = attempt.contest!;
  const className = 'px-3 @max-2xl:min-w-0 @max-2xl:flex-1 @max-2xl:whitespace-normal';
  if (!changes.length) return <ActButton size="lg" variant="outline" busy={sending.busy} className={className} onClick={() => onPick(attempt)}>Pick {letter}</ActButton>;
  return (
    <ActButton size="lg" busy={sending.busy} className={className} onClick={() => void sending.run(() => sendChanges(attempt, changes))}>
      Send {changes.length === 1 ? 'the change' : `${changes.length} changes`} to {letter}
    </ActButton>
  );
}

function ChecksOf({ attempt }: { attempt: Attempt }) {
  const { checks, inShort } = attempt;
  if (!checks.length) return <p className="text-soft">lgtm did not run them yet.</p>;
  const [failed, passed] = [checks.filter(({ ok }) => !ok), checks.filter(({ ok }) => ok)];
  return (
    <>
      {failed.length > 0 && <Checks review={attempt} checks={failed} first />}
      {passed.length > 0 && <p className="break-words"><span className="text-soft">Passed:</span> {passed.map(({ name, tests }) => (tests ? `${name}, ${count(tests.passed, 'test')}` : name)).join('. ')}</p>}
      {inShort.checked.changed && <p className={isCalm(attempt) ? 'text-soft' : 'text-amber'}>The code changed after that.</p>}
    </>
  );
}

function ChangedIn({ attempt }: { attempt: Attempt }) {
  const { files, found } = attempt;
  const [manifests, database] = [manifestLines(files), databaseIn(attempt)];
  const other = found.filter(({ changesDatabase }) => !changesDatabase);
  return (
    <div className="space-y-2">
      <p className={files.length || !attempt.yourTurn ? '' : 'text-amber'}>{files.length ? sizeOf(files) : 'It changed nothing'}</p>
      <dl className="space-y-1 text-label">
        <div><dt className="inline text-soft">Files that name dependencies: </dt><dd className="inline">{manifests.length ? manifests.map(({ path }) => path).join(', ') : 'none changed'}</dd></div>
        {manifests.map(({ path, lines }) => lines.length > 0 && <dd key={path}><pre className="overflow-x-auto rounded-md bg-well p-2 font-mono text-small">{lines.join('\n')}</pre></dd>)}
        <div><dt className="inline text-soft">Database: </dt><dd className={`inline ${database.length ? 'text-amber' : ''}`}>{database.join(', ') || 'no change that lgtm knows of'}</dd></div>
        {other.length > 0 && <div><dt className="inline text-soft">Risky in this project: </dt><dd className="inline text-amber">{other.map(({ name }) => name).join(', ')}</dd></div>}
      </dl>
      {files.length > 0 && (
        <details>
          <summary className="min-h-11 py-2 text-label text-soft">Show the files</summary>
          <Changes files={files} />
        </details>
      )}
    </div>
  );
}

const LeftOut = ({ said, text }: { said: Attempt['inShort']['notDone']['said']; text: string }) => (
  <div className="space-y-1">
    {said && <p><ClaimMark /></p>}
    <p className={`break-words ${said?.length ? '' : 'text-soft'}`}>{text}</p>
  </div>
);

function MadeBy({ attempt }: { attempt: Attempt }) {
  const { id, contest, tokens, times, open } = attempt;
  const models = modelsOf(attempt);
  return (
    <div className="space-y-1 text-small text-soft">
      <p className="break-words">Its way: {contest!.way}</p>
      {models.length > 0 && <p className="break-words">{models.length === 1 ? 'Model' : 'Models'}: {models.join(', ')}</p>}
      {tokens && <p>Weighted tokens: {usedLine(tokens)}</p>}
      <TimesLine times={times} open={open} />
      <p><a href={`#/task/${id}`} className="inline-flex min-h-11 items-center text-label text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">Open the full page of attempt {contest!.letter}</a></p>
    </div>
  );
}
