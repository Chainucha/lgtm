import { ChevronLeft } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select.tsx';
import { PERIODS, type Statistics, type TaskRow, type Usual } from '../../core/statistics.ts';
import { amount } from '../../core/weigh.ts';
import { useRepeated } from '../api.ts';
import { Choice } from '../components/Choice.tsx';
import { EmptyState, GhostCards } from '../shell/EmptyState.tsx';
import { useMedia } from '../shell/useMedia.ts';
import { count, dayOf, lasted } from '../words.ts';
import { type Chosen, countedWords, doneWords, firstReviews, fixWords, KIND, ofWords, queryOf, readChosen, usualWords, WAIT } from './words.ts';

/** Only the end of a task changes these numbers. */
const EVERY_MS = 60_000;
const ROWS_FIRST = { wide: 20, phone: 10 };
const LINK = 'rounded-sm underline underline-offset-4 decoration-dim hover:decoration-text focus-visible:outline-2 focus-visible:outline-ring';
/** 13 px, because the numbers of this page are all in text of this size. */
const NOTE = 'text-label font-normal text-soft';
/** A table needs more room than a phone has, so its rows are a list there. */
const useWide = () => useMedia('(min-width: 640px)');

/** What your ended tasks took. It changes nothing, and every number comes from their history. */
export function StatisticsPage() {
  const [chosen, setChosen] = useState(() => readChosen(location.hash));
  useEffect(() => {
    const change = () => location.hash.startsWith('#/statistics') && setChosen(readChosen(location.hash));
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  const { value, problem } = useRepeated<Statistics>(`/api/statistics${queryOf(chosen)}`, EVERY_MS);
  if (!value) return problem ? <EmptyState title="Nothing to show">{problem.message}</EmptyState> : <GhostCards />;
  const isOld = queryOf(value.chosen) !== queryOf(chosen);
  const hasUsual = 'usual' in value.time.all || 'usual' in value.tokens.all;
  return (
    // The hidden names of the tables stay inside this part, or the window would scroll into nothing.
    <main className="relative mx-auto w-full max-w-4xl flex-1 space-y-8 p-4 sm:p-6">
      <header className="space-y-1">
        <Button asChild variant="ghost" size="sm" className="-ml-2 text-soft sm:hidden"><a href="#/settings"><ChevronLeft aria-hidden />Back to Settings</a></Button>
        <h1 className="text-title">Statistics</h1>
        <p className="text-soft">What your tasks took, from their history. A task counts on the day it ended.{hasUsual && ' “Usual” is the middle value: half of the tasks took more, half less.'}</p>
      </header>
      {value.projects.length > 0 ? (
        <>
          <Choices value={value} chosen={chosen} />
          {isOld && problem && <p role="status">These are still the numbers of what you chose before. {problem.message}</p>}
          <div aria-busy={isOld} className={`space-y-10 transition-opacity duration-(--fade) ${isOld ? 'opacity-60' : ''}`}><Numbers value={value} /></div>
        </>
      ) : (
        <p className="rounded-lg bg-raised p-4">When a task has ended, this page shows how long your tasks take, what they wait for, what needed a fix, and how many tokens they use.{value.gone > 0 && ` ${goneWords(value.gone)}`}</p>
      )}
    </main>
  );
}

function Choices({ value: { projects }, chosen }: { value: Statistics; chosen: Chosen }) {
  const choose = (change: Partial<Chosen>) => void (location.hash = `#/statistics${queryOf({ ...chosen, ...change })}`);
  const all = chosen.project === null || projects.includes(chosen.project) ? projects : [...projects, chosen.project];
  return (
    <div role="group" aria-label="What the numbers are about" className="flex flex-wrap items-center gap-3">
      <NativeSelect aria-label="Project" value={chosen.project === null ? '' : `p:${chosen.project}`} onChange={({ target }) => choose({ project: target.value ? target.value.slice(2) : null })} className="max-w-60">
        <NativeSelectOption value="">All projects</NativeSelectOption>
        {all.map((project) => <NativeSelectOption key={project} value={`p:${project}`}>{project}</NativeSelectOption>)}
      </NativeSelect>
      <Choice label="Ended in the last" className="max-sm:w-full" value={chosen.days ?? 0} options={PERIODS.map((days) => ({ value: days ?? 0, text: days === null ? 'Everything' : `${days} days` }))} onChange={(days) => choose({ days: PERIODS.find((one) => one === days) ?? null })} />
    </div>
  );
}

const goneWords = (gone: number) => `Up to ${count(gone, 'removed task')} ${gone === 1 ? 'is' : 'are'} missing in all numbers.`;

function Numbers({ value }: { value: Statistics }) {
  const { ended, open, gone, time, tries, tokens, tasks } = value;
  const left = [open > 0 && `${count(open, 'open task')} ${open === 1 ? 'is' : 'are'} not in these numbers yet.`, gone > 0 && goneWords(gone)].filter(Boolean).join(' ');
  if (!ended.all) return <p className="rounded-lg bg-raised p-4">No task of this choice has ended. {left}</p>;
  const reviews = firstReviews(tries);
  return (
    <>
      <Part title="How much got done">
        <dl className="grid gap-3 sm:grid-cols-3">
          <Tile name="Tasks done" says={String(ended.done)} about={doneWords(ended)} />
          {time.all.of > 0 && <Tile name="From start to end" says={usualWords(time.all)} about={ofWords(time.all)} />}
          {time.all.of > 0 && <Tile name="Of that, waited for you" says={usualWords(time.yours)} about={ofWords(time.yours)} />}
        </dl>
        {left && <p className={NOTE}>{left}</p>}
      </Part>
      {time.works.length > 0 && (
        <Part title="Where the time goes" about={`For each task that is done, all tries of a step together.${'usual' in time.all ? ' Each row has its own middle, so the rows do not add up to the time of a task.' : ''}`}>
          <Amounts name="Work of agents and lgtm" rows={time.works.map(({ kind, ms }) => ({ name: KIND[kind], values: ms }))} say={lasted} most="Longest" bars />
          {time.lost > 0 && <p className={NOTE}>In {count(time.lost, 'task')} a try broke, and lgtm does not know when it stopped. That time is in no row here.</p>}
          {time.waits.length > 0 && <Amounts name="Waits" rows={time.waits.map(({ what, ms }) => ({ name: WAIT[what], values: ms }))} say={lasted} most="Longest" />}
        </Part>
      )}
      {tries.length > 0 && (
        <Part title="What needed a fix" about={`${reviews ? `${reviews} ` : ''}${fixWords(tries)} Tasks that ended without being done count too.`}>
          <Tries rows={tries} />
          {tries.some(({ cut }) => cut > 0) && <p className={NOTE}>A try has no result when a program, the usage limit or you ended it, or when its worker gave up. Nobody judged its work, so that is no fix.</p>}
        </Part>
      )}
      <Part title="What it used" about={countedWords(tokens.all.of, tokens.tasks)}>
        {tokens.all.of > 0 ? (
          <>
            <dl className="sm:w-fit sm:min-w-64"><Tile name="Weighted tokens for a task" says={usualWords(tokens.all, amount)} about={ofWords(tokens.all, amount, 'most')} /></dl>
            <Amounts name="By step" rows={tokens.kinds.map(({ kind, used }) => ({ name: KIND[kind], values: used }))} say={amount} most="Most" bars />
            <Amounts name="By model" rows={tokens.models.map(({ model, used }) => ({ name: model, values: used }))} say={amount} most="Most" />
            <p className={NOTE}>A weighted token costs as much as one input token of the same model. It is no amount of money, and the models can’t be compared by it, because their tokens cost different amounts.</p>
          </>
        ) : tokens.tasks > 0 && <p className="rounded-lg bg-raised p-4">lgtm has a whole count of none of these tasks yet. A task that began before lgtm counted tokens has no count, and one that ended just now gets it in a minute.</p>}
      </Part>
      <Part title={count(tasks.length, 'task')} about="The one that ended last comes first."><Tasks tasks={tasks} /></Part>
    </>
  );
}

const Part = ({ title, about, children }: { title: string; about?: string; children: ReactNode }) => (
  <section aria-label={title} className="space-y-3">
    <div className="space-y-1">
      <h2 className="text-lead font-semibold">{title}</h2>
      {about && <p className={NOTE}>{about}</p>}
    </div>
    {children}
  </section>
);

const Tile = ({ name, says, about }: { name: string; says: string; about: string }) => (
  <div className="rounded-lg bg-raised p-4">
    <dt className="text-label text-soft">{name}</dt>
    <dd className="mt-1 text-headline">{says}</dd>
    {about && <dd className={NOTE}>{about}</dd>}
  </div>
);

const HEAD = 'py-2 align-bottom text-label font-normal text-soft';
const CELL = 'py-2 align-baseline tabular-nums';

/** One row for each name, with a bar for its usual value where the rows can be compared. Every value is in the text too, so a bar needs no words of its own. */
function Amounts({ name: title, rows, say, most, bars = false }: { name: string; rows: { name: string; values: Usual }[]; say: (value: number) => string; most: string; bars?: boolean }) {
  const wide = useWide();
  const top = Math.max(0, ...rows.flatMap(({ values }) => ('usual' in values ? [values.usual] : [])));
  const bar = (values: Usual) => bars && 'usual' in values && top > 0 && (
    <span aria-hidden data-bar-of={values.usual} className="block h-2 min-w-0.5 rounded-r-sm bg-soft" style={{ width: `${(values.usual / top) * 100}%` }} />
  );
  if (!wide) {
    return (
      <div className="space-y-2">
        <h3 className="text-label font-bold">{title}</h3>
        <dl className="divide-y divide-faint rounded-lg bg-raised px-4">
          {rows.map(({ name, values }) => (
            <div key={name} className="flex flex-wrap justify-between gap-x-4 gap-y-1.5 py-3">
              <dt className="min-w-0 font-medium wrap-anywhere">{name}</dt>
              <dd className="ml-auto text-right tabular-nums">{usualWords(values, say)}</dd>
              {bars && 'usual' in values && <dd className="w-full">{bar(values)}</dd>}
              <dd className={`w-full ${NOTE}`}>{ofWords(values, say, most.toLowerCase())}</dd>
            </div>
          ))}
        </dl>
      </div>
    );
  }
  const isFew = rows.every(({ values }) => 'each' in values);
  return (
    <table className="w-full rounded-lg bg-raised">
      <caption className="pb-2 text-left text-label font-bold">{title}</caption>
      <thead>
        <tr className="border-b border-line">
          <td />
          {bars && !isFew && <td className="w-2/5" />}
          {isFew ? <th scope="col" className={`${HEAD} pl-3 text-right`}>Each task</th> : <><th scope="col" className={`${HEAD} w-32 pl-3 text-right`}>Usual</th><th scope="col" className={`${HEAD} w-32 pl-3 text-right`}>{most}</th></>}
          <th scope="col" className={`${HEAD} w-20 pr-4 pl-3 text-right`}>Tasks</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-faint">
        {rows.map(({ name, values }) => (
          <tr key={name} className="hover:bg-lift">
            <th scope="row" className={`${CELL} pl-4 text-left font-medium`}>{name}</th>
            {bars && !isFew && <td className="py-2 pl-4 align-middle">{bar(values)}</td>}
            {'usual' in values
              ? <><td className={`${CELL} pl-3 text-right whitespace-nowrap`}>{say(values.usual)}</td><td className={`${CELL} pl-3 text-right whitespace-nowrap text-soft`}>{say(values.most)}</td></>
              : <td colSpan={isFew ? 1 : 2} className={`${CELL} pl-3 text-right`}>{!isFew && <span className="text-label text-soft">{values.of === 1 ? 'only' : 'each'} </span>}{usualWords(values, say)}</td>}
            <td className={`${CELL} pr-4 pl-3 text-right text-soft`}>{values.of}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const NOT_JUDGED = <><span aria-hidden>–</span><span className="sr-only">judges nothing</span></>;
const zero = (n: number) => (n ? '' : 'text-soft');

function Tries({ rows }: { rows: Statistics['tries'] }) {
  if (!useWide()) {
    return (
      <dl className="divide-y divide-faint rounded-lg bg-raised px-4">
        {rows.map(({ kind, tries, cut, judged }) => (
          <div key={kind} className="py-3">
            <dt className="font-medium">{KIND[kind]}</dt>
            <dd className="tabular-nums">{count(tries, 'try', 'tries')}{judged && `, ${judged.fixes} asked for a fix`}{cut > 0 && `, and ${cut} more without a result`}</dd>
            {!!judged?.tasks && <dd className={NOTE}>Passed the first time in {judged.first} of {count(judged.tasks, 'task')}</dd>}
          </div>
        ))}
      </dl>
    );
  }
  return (
    <table className="w-full rounded-lg bg-raised">
      <caption className="sr-only">Tries of each step</caption>
      <thead>
        <tr className="border-b border-line">
          <td />
          {['Tries', 'Asked for a fix', 'No result', 'Passed the first time'].map((name, i) => <th key={name} scope="col" className={`${HEAD} pl-2 text-right ${i === 3 ? 'pr-4' : ''}`}>{name}</th>)}
        </tr>
      </thead>
      <tbody className="divide-y divide-faint">
        {rows.map(({ kind, tries, cut, judged }) => (
          <tr key={kind} className="hover:bg-lift">
            <th scope="row" className={`${CELL} pl-4 text-left font-medium`}>{KIND[kind]}</th>
            <td className={`${CELL} pl-2 text-right`}>{tries}</td>
            <td className={`${CELL} pl-2 text-right ${zero(judged?.fixes ?? 0)}`}>{judged ? judged.fixes : NOT_JUDGED}</td>
            <td className={`${CELL} pl-2 text-right ${zero(cut)}`}>{cut}</td>
            <td className={`${CELL} pr-4 pl-2 text-right ${judged ? '' : 'text-soft'}`}>{!judged ? NOT_JUDGED : judged.tasks ? `${judged.first} of ${count(judged.tasks, 'task')}` : 'no result'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const againWords = ({ again }: TaskRow) => again || 'none';
const usedWords = ({ used }: TaskRow) => (used === null ? 'not known' : used ? amount(used) : 'none');
const reviewWords = ({ reviews, fixes }: TaskRow) => (reviews ? `${fixes} of ${reviews}` : 'no review');

function Tasks({ tasks }: { tasks: TaskRow[] }) {
  const [all, setAll] = useState(false);
  const wide = useMedia('(min-width: 768px)');
  const shown = all ? tasks : tasks.slice(0, wide ? ROWS_FIRST.wide : ROWS_FIRST.phone);
  const name = ({ id, title }: TaskRow) => <a href={`#/task/${id}`} className={`${LINK} break-words`}>{title}</a>;
  const about = ({ project, endedAt, isDone }: TaskRow) => `${project}, ${isDone ? 'done' : 'ended without being done'} on ${dayOf(endedAt)}`;
  return (
    <>
      {wide ? (
        <table className="w-full rounded-lg bg-raised">
          <caption className="sr-only">Tasks that ended</caption>
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className={`${HEAD} pl-4 text-left`}>Task</th>
              {['Time', 'Waited for you', 'Steps done again', 'Reviews asking for a fix', 'Weighted tokens'].map((name, i) => <th key={name} scope="col" className={`${HEAD} pl-4 text-right ${i === 2 ? 'w-24' : ''} ${i === 3 ? 'w-28' : ''} ${i === 4 ? 'pr-4' : ''}`}>{name}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-faint">
            {shown.map((task) => (
              <tr key={task.id} className="hover:bg-lift">
                <th scope="row" className="py-2 pl-4 text-left align-baseline font-medium">{name(task)}<p className={NOTE}>{about(task)}</p></th>
                <td className={`${CELL} pl-4 text-right whitespace-nowrap`}>{lasted(task.all)}</td>
                <td className={`${CELL} pl-4 text-right whitespace-nowrap`}>{task.yours ? lasted(task.yours) : 'not at all'}</td>
                <td className={`${CELL} pl-4 text-right ${zero(task.again)}`}>{againWords(task)}</td>
                <td className={`${CELL} pl-4 text-right whitespace-nowrap ${task.fixes ? '' : 'text-soft'}`}>{reviewWords(task)}</td>
                <td className={`${CELL} pr-4 pl-4 text-right whitespace-nowrap ${task.used ? '' : 'text-soft'}`}>{usedWords(task)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <ul className="divide-y divide-faint rounded-lg bg-raised px-4">
          {shown.map((task) => (
            <li key={task.id} className="space-y-2 py-3">
              <p className="font-medium">{name(task)}<span className={`block ${NOTE}`}>{about(task)}</span></p>
              <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 text-label font-normal">
                {[['Time', lasted(task.all)], ['Waited for you', task.yours ? lasted(task.yours) : 'not at all'], ['Steps done again', againWords(task)], ['Reviews asking for a fix', reviewWords(task)], ['Weighted tokens', usedWords(task)]].map(([name, says]) => (
                  <div key={name} className="contents"><dt className="text-soft">{name}</dt><dd className="text-right tabular-nums">{says}</dd></div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      )}
      {shown.length < tasks.length && <Button variant="outline" onClick={() => setAll(true)}>Show {tasks.length - shown.length} more</Button>}
    </>
  );
}
