import { ChevronDown, Ellipsis, Plus } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu.tsx';
import { Input } from '@/components/ui/input.tsx';
import type { Team } from '../../core/loop.ts';
import { READY_MADE } from '../../core/ready-made.ts';
import type { TeamLine } from '../../server/teams.ts';
import { useOffline } from '../api.ts';
import { ActButton } from '../components/ActButton.tsx';
import { Choice } from '../components/Choice.tsx';
import { EmptyState, GhostCards } from '../shell/EmptyState.tsx';
import { Sheet } from '../shell/Sheet.tsx';
import { useToast } from '../shell/Toasts.tsx';
import { useMedia } from '../shell/useMedia.ts';
import { addStep, changeStep, type Field, type Mode, modeOf, moveStep, problemsOf, removeStep, sameTeam, withMode } from './edit.ts';
import { LoopView, PhoneLoop } from './Loop.tsx';
import { StepEditor } from './StepEditor.tsx';
import { isNew, type TeamsState, useTeams } from './useTeams.ts';

const SAVED_FOR_MS = 6_000;
const addressOf = (id: string) => `#/teams/${id}`;
const inAddress = () => decodeURIComponent(/^#\/teams\/(.+)$/.exec(location.hash)?.[1] ?? '') || null;
const andList = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? ''));
const usedText = ({ usedBy }: { usedBy: string[] }) => (usedBy.length ? `Used by ${andList(usedBy)}` : '');

type Row = { id: string; name: string; line: TeamLine | null };

export function TeamsPage() {
  const teams = useTeams();
  const { answer, problem, drafts } = teams;
  const [asked, setAsked] = useState(inAddress);
  /** A new team opens with its name ready to type. */
  const [fresh, setFresh] = useState<string | null>(null);
  const wide = useMedia('(min-width: 1280px)');
  useEffect(() => {
    const change = () => setAsked(inAddress());
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);

  if (!answer) return problem ? <EmptyState title="Nothing to show">{problem.message}</EmptyState> : <GhostCards />;

  const rows: Row[] = [
    ...answer.teams.map((line) => ({ id: line.id, name: drafts[line.id]?.team.name ?? line.team?.name ?? line.id, line })),
    ...Object.entries(drafts).filter(([id]) => isNew(id)).map(([id, { team }]) => ({ id, name: team.name, line: null })),
  ];
  const go = (id: string | null) => void (location.hash = id ? addressOf(id) : '#/teams');
  const create = (team: Team, name: string) => {
    const id = teams.create({ ...team, name });
    setFresh(id);
    go(id);
  };
  const row = asked ? rows.find(({ id }) => id === asked) : rows[0];
  const startNew = () => create(READY_MADE.build!, 'New team');

  const title = wide ? <h2 className="truncate text-title">{row?.name ?? 'Choose a team'}</h2> : (
    <DropdownMenu modal={false}>
      <h2 className="min-w-0">
        <DropdownMenuTrigger className="group/team flex max-w-full cursor-pointer items-center gap-2 rounded-md text-title focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11">
          <span className="truncate">{row?.name ?? 'Choose a team'}</span><ChevronDown aria-hidden className="size-5 shrink-0 text-soft group-data-[state=open]/team:rotate-180" />
        </DropdownMenuTrigger>
      </h2>
      <DropdownMenuContent align="start" className="max-w-[calc(100vw-2rem)] min-w-64 border-line shadow-float">
        {rows.map(({ id, name, line }) => (
          <DropdownMenuItem key={id} onSelect={() => go(id)} aria-current={id === row?.id || undefined} className="aria-[current]:bg-lift">
            <span className="min-w-0"><span className="block truncate font-medium">{name}</span><StateOf line={line} changed={!!drafts[id]} /></span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={startNew}><Plus aria-hidden />New team</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <>
      <h1 className="sr-only">Teams</h1>
      <div className="flex min-h-0 flex-1">
        {wide && (
          <aside aria-label="Teams" className="w-64 shrink-0 overflow-y-auto bg-panel p-4">
            <ul className="space-y-1">
              {rows.map(({ id, name, line }) => (
                <li key={id}>
                  <a href={addressOf(id)} aria-current={id === row?.id ? 'page' : undefined} className="block rounded-lg px-3 py-2 hover:bg-raised focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:bg-lift">
                    <span className="block truncate font-medium">{name}</span>
                    <StateOf line={line} changed={!!drafts[id]} />
                  </a>
                </li>
              ))}
            </ul>
            <Button variant="ghost" className="mt-2 w-full justify-start px-3" onClick={startNew}><Plus aria-hidden />New team</Button>
          </aside>
        )}
        {row
          ? row.line?.problem
            ? <Broken line={row.line} title={title} teams={teams} />
            : <Editor key={row.id} row={row} title={title} fresh={row.id === fresh} teams={teams} taken={rows} onGo={go} onCreate={create} />
          : asked
            ? <main className="p-4 sm:p-6">{title}<p className="mt-2">There is no team "{asked}".</p></main>
            : <EmptyState title="No teams here">lgtm writes the ready-made ones when it starts again.</EmptyState>}
      </div>
    </>
  );
}

const StateOf = ({ line, changed }: { line: TeamLine | null; changed: boolean }) => (
  <span className={`block truncate text-small empty:hidden ${line?.problem ? 'text-red' : changed ? 'text-amber' : 'text-soft'}`}>{line?.problem ? "Can't be read" : changed ? 'Not saved' : line && usedText(line)}</span>
);

/** `title` names the team, and is also the way to another one where there is no list beside it. */
type EditorProps = { row: Row; title: ReactNode; fresh: boolean; teams: TeamsState; taken: Row[]; onGo: (id: string | null) => void; onCreate: (team: Team, name: string) => void };

function Editor({ row: { id, line }, title, fresh, teams, taken, onGo, onCreate }: EditorProps) {
  const draft = teams.draftOf(id);
  const team = (draft?.team ?? line?.team)!;
  const saved = line?.team ?? null;
  const roles = teams.answer!.roles;
  const all = useMemo(() => problemsOf(team, roles), [team, roles]);
  // An empty field of a new step is not wrong until you leave it.
  const [unfinished, setUnfinished] = useState<string | null>(null);
  const problems = all.filter(({ step, field }) => !(team.steps[step]!.id === unfinished && field === 'hands_over'));
  const wrong = all.filter(({ tone }) => tone === 'red');
  const [picked, setPicked] = useState<string | null>(null);
  const chosen = team.steps.some((step) => step.id === picked) ? picked! : (team.steps[problems[0]?.step ?? 0]?.id ?? null);
  const at = team.steps.findIndex((step) => step.id === chosen);
  const [focus, setFocus] = useState<{ field: Field | null; n: number }>({ field: null, n: 0 });
  const [renaming, rename] = useState(fresh);
  const [sheet, setSheet] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const [justSaved, setJustSaved] = useState(false);
  const [told, setTold] = useState('');
  const roomy = useMedia('(min-width: 768px)');
  const offline = useOffline();
  const toast = useToast();
  const mode = modeOf(id, team);
  useEffect(() => {
    if (!justSaved) return;
    const timer = setTimeout(() => setJustSaved(false), SAVED_FOR_MS);
    return () => clearTimeout(timer);
  }, [justSaved]);

  const edit = (next: Team, said: string, step: string | null = null, typing?: string) => {
    setFailed('');
    setJustSaved(false);
    teams.edit(id, next, { said, step, ...(typing && { typing }) });
    if (!typing) setTold(mode === 'custom' || modeOf(id, next) !== 'custom' ? said : `${said} The loop is now Custom.`);
  };
  const focusStep = (step: string) => setTimeout(() => document.querySelector<HTMLElement>(`[data-step="${CSS.escape(step)}"]`)?.focus());
  const goToField = (step: string, field: Field | null) => {
    setPicked(step);
    if (!roomy) setSheet(true);
    setFocus(({ n }) => ({ field, n: n + 1 }));
  };
  const add = (index: number) => {
    const next = addStep(team, index);
    edit(next.team, index ? `New step added after ${team.steps[index - 1]!.name}.` : 'New step added at the start.', next.id);
    setUnfinished(next.id);
    goToField(next.id, null);
  };
  const move = (from: number, to: number) => {
    const step = team.steps[from]!;
    edit(moveStep(team, from, to), `${step.name} is now step ${to + 1} of ${team.steps.length}.`, step.id);
    setPicked(step.id);
    if (roomy) focusStep(step.id);
  };
  const remove = () => {
    const step = team.steps[at]!;
    const next = team.steps[at + 1] ?? team.steps[at - 1];
    edit(removeStep(team, step.id), `${step.name} removed.`, step.id);
    setSheet(false);
    if (next) {
      setPicked(next.id);
      focusStep(next.id);
    }
  };
  const undo = () => {
    const took = teams.undo(id);
    setFailed('');
    if (took?.step) setPicked(took.step);
    setTold(took ? `Took back: ${took.said}` : 'Back to the saved team.');
    if (isNew(id) && !teams.canUndo(id)) onGo(null);
  };
  const save = async () => {
    setUnfinished(null);
    const [first] = wrong;
    if (first) {
      setTold(`${wrong.length} ${wrong.length === 1 ? 'thing' : 'things'} to fix.`);
      return goToField(team.steps[first.step]!.id, first.field);
    }
    setBusy(true);
    const done = await teams.save(id);
    setBusy(false);
    if ('problem' in done) return setFailed(done.problem);
    setTold('Saved.');
    if (done.id === id) return setJustSaved(true);
    toast('Saved. The next task can use this team.');
    onGo(done.id);
  };
  const open = (step: string) => {
    setPicked(step);
    setSheet(true);
  };
  const actions = useRef({ save, undo });
  actions.current = { save, undo };
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey) return;
      const typing = (event.target as HTMLElement).closest?.('input, textarea');
      if (event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (draft) void actions.current.save();
      } else if (event.key.toLowerCase() === 'z' && !typing && draft) {
        event.preventDefault();
        actions.current.undo();
      }
    };
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, [draft]);

  const endName = useCallback((name: string | null) => {
    rename(false);
    if (name?.trim() && name.trim() !== team.name) edit({ ...team, name: name.trim() }, 'Renamed.');
  }, [team]);
  const deletable = !!line && !line.readyMade;
  const inUse = !!line?.usedBy.length;
  const doubled = taken.some((other) => other.id !== id && other.name === team.name);
  const readyMade = READY_MADE[id];
  const modes: { value: Mode; text: string }[] = [{ value: 'standard', text: 'Standard' }, { value: 'quick', text: 'Quick' }, ...(mode === 'custom' ? [{ value: 'custom' as const, text: 'Custom' }] : [])];

  const editor = at >= 0 && (
    <StepEditor
      team={team} at={at} roles={roles} problems={problems.filter(({ step }) => step === at)} focus={focus}
      savedWho={saved?.steps.find((step) => step.id === chosen)?.who ?? null}
      onChange={(change, typing) => edit(changeStep(team, chosen!, change), `${team.steps[at]!.name} changed.`, chosen, typing)}
      onLeaveField={() => (teams.endTyping(), team.steps[at]!.hands_over && setUnfinished(null))}
      onMove={(to) => move(at, to)} onAdd={() => add(at + 1)} onRemove={remove}
    />
  );
  const live = <p role="status" className="sr-only">{told}</p>;

  return (
    <main className="flex min-w-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1">
        {/* On a phone the head scrolls away with the loop. */}
        <section aria-label="Loop" className="flex min-w-0 flex-1 flex-col max-md:overflow-y-auto">
          <header className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 sm:px-6">
            <div className="min-w-0 max-sm:w-full">
              <div className="flex items-center gap-2">
                {renaming ? <NameField name={team.name} onDone={endName} /> : title}
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label="Team actions" title="Team actions"><Ellipsis aria-hidden /></Button></DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="border-line shadow-float">
                    {/* The menu gives the focus back when it closes, and the name field must have it. */}
                    <DropdownMenuItem onSelect={() => setTimeout(() => rename(true))}>Rename</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onCreate(team, `${team.name} copy`)}>Make a copy</DropdownMenuItem>
                    {draft && <DropdownMenuItem onSelect={() => (teams.drop(id), isNew(id) && onGo(null))}>{isNew(id) ? 'Throw this team away' : 'Go back to the saved team'}</DropdownMenuItem>}
                    <DropdownMenuCheckboxItem checked={team.adviser} onCheckedChange={(adviser) => edit({ ...team, adviser }, adviser ? 'The adviser is on.' : 'The adviser is off.')}>Ask the adviser after two failed tries</DropdownMenuCheckboxItem>
                    {readyMade && !sameTeam(team, readyMade) && <DropdownMenuItem onSelect={() => edit(readyMade, 'Reset to the ready-made team.')}>Reset to the ready-made team</DropdownMenuItem>}
                    {deletable && <DropdownMenuSeparator />}
                    {deletable && (
                      <DropdownMenuItem aria-disabled={inUse || undefined} className="aria-disabled:opacity-60" onSelect={(event) => (inUse ? event.preventDefault() : setAsking(true))}>
                        <span>Delete team{inUse && <span className="block text-small text-soft">{usedText(line!)}</span>}</span>
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              <p className="text-small text-soft empty:hidden">{[line ? usedText(line) : 'Not saved yet', team.adviser && 'Asks the adviser after two failed tries'].filter(Boolean).join('. ')}</p>
              {doubled && <p className="text-small text-amber">Another team has this name. The board shows them as one.</p>}
              {line && !inUse && (
                <details className="mt-1 text-small text-soft">
                  <summary className="w-fit content-center hover:text-text pointer-coarse:min-h-11">How to use it</summary>
                  <p className="mt-1 max-w-prose">For one task: type /lgtm and say "team {id}". For every task of a project: write <code className="font-mono">team: {id}</code> in that project's file in .lgtm/projects.</p>
                </details>
              )}
            </div>
            {mode && <div className="ml-auto max-sm:w-full"><Choice label="Loop" value={mode} options={modes} onChange={(to) => to !== 'custom' && to !== mode && edit(withMode(id, team, to), `The loop is now ${to === 'quick' ? 'Quick' : 'Standard'}.`)} /></div>}
          </header>
          <div className="px-4 py-4 sm:px-6 md:min-h-0 md:flex-1 md:overflow-y-auto">
            {roomy ? <LoopView team={team} problems={problems} chosen={chosen} onChoose={setPicked} onAdd={add} onMove={move} /> : <PhoneLoop team={team} problems={problems} onOpen={open} />}
          </div>
        </section>
        {roomy && <aside aria-label="Step" className="w-80 shrink-0 overflow-y-auto bg-panel p-5 xl:w-88">{editor}</aside>}
        {!roomy && sheet && (
          <Sheet title={`Step ${at + 1}, ${team.steps[at]?.name}`} onClose={() => setSheet(false)}>
            {editor}
            {live}
          </Sheet>
        )}
      </div>
      {(draft || justSaved) && (
        <div {...(draft && { 'data-bar': 'action' })} className="bar-in flex shrink-0 flex-wrap items-center justify-end gap-x-6 gap-y-3 border-t border-line bg-header px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6">
          {/* Long words take a line of their own above the buttons. */}
          <div className="min-w-0 flex-auto">
            <SaveText justSaved={justSaved && !draft} failed={failed} offline={offline} outOfDate={teams.isOutOfDate(id)}>
              {wrong.length > 0 && (
                <p>Fix this to save: {[...new Set(wrong.map(({ step }) => step))].map((step, i) => (
                  <span key={step}>{i > 0 && ', '}<button type="button" onClick={() => goToField(team.steps[step]!.id, wrong.find((one) => one.step === step)!.field)} className="inline cursor-pointer rounded-sm text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">{team.steps[step]!.name || `Step ${step + 1}`}</button></span>
                ))}</p>
              )}
            </SaveText>
          </div>
          {draft && (
            <div className="flex gap-2">
              <Button variant="outline" onClick={undo}>Undo</Button>
              <ActButton busy={busy} onClick={save}>{busy ? 'Saving' : 'Save team'}</ActButton>
            </div>
          )}
        </div>
      )}
      {asking && (
        <Ask
          title={`Delete ${team.name}?`} text="No project uses it. The file and your notes in it are gone." yes="Delete team" onNo={() => setAsking(false)}
          onYes={async () => {
            const wentWrong = await teams.remove(id);
            if (wentWrong) return wentWrong;
            toast(`${team.name} is deleted.`);
            onGo(null);
            return null;
          }}
        />
      )}
      {live}
    </main>
  );
}

function SaveText({ justSaved, failed, offline, outOfDate, children }: { justSaved: boolean; failed: string; offline: boolean; outOfDate: boolean; children: ReactNode }) {
  if (justSaved) return <p>Saved. The next task uses this loop. Running tasks keep their old one.</p>;
  if (offline) return <p className="text-soft">lgtm is not running. Your changes are kept here.</p>;
  if (outOfDate) return <p className="text-amber">The team's file changed after you started. Saving replaces it.</p>;
  if (failed) return <p role="alert" className="text-red">{failed}</p>;
  if (children) return children;
  return <><p className="font-medium">Not saved yet</p><p className="text-small text-soft max-sm:hidden">Running tasks keep their old loop. The next task uses this one.</p></>;
}

function NameField({ name, onDone }: { name: string; onDone: (name: string | null) => void }) {
  const ended = useRef(false);
  const end = (value: string | null) => {
    if (ended.current) return;
    ended.current = true;
    onDone(value);
  };
  return (
    <Input
      autoFocus aria-label="Team name" defaultValue={name} maxLength={60} className="w-56 font-bold"
      onFocus={(event) => event.target.select()}
      onBlur={(event) => end(event.target.value)}
      onKeyDown={(event) => (event.key === 'Enter' ? end(event.currentTarget.value) : event.key === 'Escape' && end(null))}
    />
  );
}

/** Only for what can't be undone. Everything else on this page has Undo. */
function Ask({ title, text, yes, onYes, onNo }: { title: string; text: string; yes: string; onYes: () => Promise<string | null>; onNo: () => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  return (
    <Sheet title={title} onClose={onNo}>
      <p className="text-soft">{text}</p>
      {problem && <p role="alert" className="mt-2 text-red">{problem}</p>}
      <div className="mt-6 flex justify-end gap-2">
        <Button data-first variant="outline" onClick={onNo}>Cancel</Button>
        <ActButton busy={busy} onClick={async () => {
          setBusy(true);
          setProblem((await onYes()) ?? '');
          setBusy(false);
        }}>{yes}</ActButton>
      </div>
    </Sheet>
  );
}

function Broken({ line, title, teams }: { line: TeamLine; title: ReactNode; teams: TeamsState }) {
  const [asking, setAsking] = useState(false);
  return (
    <main className="min-w-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
      {title}
      <p className="text-red">lgtm can't read this team, so no task can start with it.</p>
      <p className="rounded-lg bg-well p-4 font-mono text-small break-words whitespace-pre-wrap">{line.problem}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => void teams.load()}>Look again</Button>
        {line.readyMade && <Button variant="outline" onClick={() => setAsking(true)}>Reset to the ready-made team</Button>}
      </div>
      {asking && (
        <Ask
          title={`Reset ${READY_MADE[line.id]!.name}?`} text="This replaces the file, with everything you wrote in it." yes="Reset team" onNo={() => setAsking(false)}
          onYes={async () => {
            const wentWrong = await teams.reset(line.id);
            if (!wentWrong) setAsking(false);
            return wentWrong;
          }}
        />
      )}
    </main>
  );
}
