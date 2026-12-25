import { ArrowDown, ArrowUp, ChevronRight, ChevronsUpDown } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { Input } from '@/components/ui/input.tsx';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select.tsx';
import { Textarea } from '@/components/ui/textarea.tsx';
import { isAgent, LGTM, MAIN, type Step, type Team, YOU } from '../../core/loop.ts';
import type { Role } from '../../server/teams.ts';
import { IconButton } from '../shell/IconButton.tsx';
import { whoIs } from '../words.ts';
import { failText, type Field, isWork, type StepProblem } from './edit.ts';
import { iconOf } from './Loop.tsx';
import { WhoPicker } from './WhoPicker.tsx';

type Props = {
  team: Team;
  at: number;
  roles: Role[];
  problems: StepProblem[];
  /** The step's agent as saved. Only a new choice of an agent without commands is worth a warning. */
  savedWho: string | null;
  focus: { field: Field | null; n: number };
  onChange: (change: { [K in keyof Step]?: Step[K] | undefined }, typing?: string) => void;
  onLeaveField: () => void;
  onMove: (to: number) => void;
  onAdd: () => void;
  onRemove: () => void;
};

export function StepEditor({ team, at, roles, problems, savedWho, focus, onChange, onLeaveField, onMove, onAdd, onRemove }: Props) {
  const step = team.steps[at]!;
  const [picking, setPicking] = useState(false);
  const [extra, setExtra] = useState(false);
  const form = useRef<HTMLDivElement>(null);
  const whoButton = useRef<HTMLButtonElement>(null);
  const yours = step.who === YOU;
  const problem = (field: Field) => problems.find((one) => one.field === field);
  const failing = problem('if_fails');
  const role = roles.find(({ name }) => name === step.who);
  const earlier = team.steps.slice(0, at);
  const target = team.steps.find(({ id }) => id === step.if_fails);

  useEffect(() => (setPicking(false), setExtra(false)), [step.id]);
  useEffect(() => {
    if (!focus.n) return;
    const field = form.current?.querySelector<HTMLInputElement>(`[data-field="${focus.field ?? 'name'}"]`);
    field?.focus();
    if (field?.tagName === 'INPUT' && !focus.field) field.select();
  }, [focus]);

  if (picking) {
    const back = () => {
      setPicking(false);
      setTimeout(() => whoButton.current?.focus());
    };
    return <WhoPicker step={step.name} who={step.who} roles={roles} onBack={back} onPick={(who) => (who !== step.who && onChange({ who }), back())} />;
  }

  const Icon = iconOf(step.who);
  const wayBack = (
    <FieldRow label={yours ? 'When you want changes' : 'If it fails'} problem={failing}>
      {(props) => (
        <NativeSelect {...props} data-field="if_fails" className="w-full" value={step.if_fails ?? ''} onChange={(event) => onChange({ if_fails: event.target.value || undefined })}>
          {yours ? !step.if_fails && <NativeSelectOption value="">Choose a step</NativeSelectOption> : <NativeSelectOption value="">Try this step again</NativeSelectOption>}
          {/* A broken choice stays visible, so you see what it was. */}
          {step.if_fails && !earlier.includes(target!) && <NativeSelectOption value={step.if_fails} disabled>{target ? `${target.name}, which comes later` : 'A step that is gone'}</NativeSelectOption>}
          {earlier.map(({ id, name }) => <NativeSelectOption key={id} value={id}>Go back to {name}</NativeSelectOption>)}
        </NativeSelect>
      )}
    </FieldRow>
  );
  return (
    <div ref={form} className="space-y-5" onBlur={onLeaveField}>
      <div key={step.id} className="level-in space-y-5">
        <header>
          <p className="text-[13px] text-dim">Step {at + 1} of {team.steps.length}</p>
          <h3 className="text-[17px] leading-[23px] font-medium break-words">{step.name || 'No name yet'}</h3>
          {problems.filter(({ field }) => !field).map(({ text }) => <p key={text} className="mt-1 text-[13px] text-red">{text}</p>)}
        </header>
        <FieldRow label="Step name" problem={problem('name')}>
          {(props) => <Input {...props} data-field="name" value={step.name} maxLength={60} onChange={(event) => onChange({ name: event.target.value }, `${step.id} name`)} />}
        </FieldRow>
        {yours ? (
          <div><p className="font-medium">Who does it</p><p className="mt-1 text-soft">You. Nobody else can say yes, so this step stays.</p></div>
        ) : (
          <FieldRow
            label="Who does it"
            problem={problem('who')}
            help={role && !role.canRunCommands && isWork(team, at) ? <span className={step.who !== savedWho ? 'text-amber' : ''}>{step.who} can't run commands, so it can't start or test what it makes.</span> : undefined}
          >
            {(props) => (
              <button {...props} ref={whoButton} type="button" data-field="who" onClick={() => setPicking(true)} className="flex w-full cursor-pointer items-center gap-3 rounded-md border border-input bg-input/20 px-3 py-2 text-left hover:bg-input/35 focus-visible:outline-2 focus-visible:outline-ring aria-invalid:border-red">
                <Icon aria-hidden className="size-4 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{whoIs(step.who)}</span>
                  <span className="block truncate text-[13px] leading-[18px] text-soft">{role?.description ?? (step.who === MAIN ? 'The Claude chat where you decided' : step.who === LGTM ? "Runs your project's checks" : 'No description')}</span>
                </span>
                <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-dim" />
              </button>
            )}
          </FieldRow>
        )}
        {problem('who')?.short === 'Must come after your step' && <Button variant="outline" size="sm" onClick={() => onMove(team.steps.findIndex(({ who }) => who === YOU))}>Move after {team.steps.find(({ who }) => who === YOU)?.name}</Button>}
        <FieldRow label="What it hands over" problem={problem('hands_over')} help="The next step gets this. The loop shows it between the two.">
          {(props) => <Input {...props} data-field="hands_over" value={step.hands_over} maxLength={200} onChange={(event) => onChange({ hands_over: event.target.value }, `${step.id} hands_over`)} />}
        </FieldRow>
        {yours ? wayBack : (
          <details open={!!failing || undefined} className="group">
            <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md text-soft hover:text-text focus-visible:outline-2 focus-visible:outline-ring"><ChevronRight aria-hidden className="size-4 shrink-0 group-open:rotate-90" />If it fails: {failText(team, step)}</summary>
            <div className="mt-4 space-y-5 pl-6">
              {at > 0 && wayBack}
              <FieldRow label="Stop and ask you" help={step.tries === 1 && target ? `It then goes back to ${target.name} only when you press "Try again".` : undefined}>
                {(props) => (
                  <NativeSelect {...props} className="w-full" value={step.tries} onChange={(event) => onChange({ tries: Number(event.target.value) })}>
                    <NativeSelectOption value={1}>The first time it fails</NativeSelectOption>
                    {[...new Set([2, 3, 4, 5, step.tries])].filter((n) => n > 1).sort((a, b) => a - b).map((n) => <NativeSelectOption key={n} value={n}>After {n} failed tries</NativeSelectOption>)}
                  </NativeSelect>
                )}
              </FieldRow>
            </div>
          </details>
        )}
        {step.extra !== undefined || extra ? (
          <FieldRow label="Extra instructions" help={isAgent(step) || step.who === MAIN ? "Only in this team. The agent's own file stays the same." : "lgtm doesn't read this at this step."}>
            {(props) => <Textarea {...props} autoFocus={extra} rows={4} value={step.extra ?? ''} onChange={(event) => (setExtra(true), onChange({ extra: event.target.value || undefined }, `${step.id} extra`))} />}
          </FieldRow>
        ) : (isAgent(step) || step.who === MAIN) && <Button variant="ghost" size="sm" className="-ml-2" onClick={() => setExtra(true)}>Add extra instructions</Button>}
      </div>
      <footer className="flex flex-wrap items-center gap-2 border-t border-faint pt-4">
        <IconButton name={`Move ${step.name} up`} variant="outline" size="icon" aria-disabled={!at || undefined} className="aria-disabled:opacity-50" onClick={() => at && onMove(at - 1)}><ArrowUp aria-hidden /></IconButton>
        <IconButton name={`Move ${step.name} down`} variant="outline" size="icon" aria-disabled={at === team.steps.length - 1 || undefined} className="aria-disabled:opacity-50" onClick={() => at < team.steps.length - 1 && onMove(at + 1)}><ArrowDown aria-hidden /></IconButton>
        <Button variant="ghost" size="sm" onClick={onAdd}>Add step after</Button>
        {!yours && <Button variant="ghost" size="sm" onClick={onRemove}>Remove step</Button>}
      </footer>
    </div>
  );
}

type RowProps = { id: string; 'aria-invalid': true | undefined; 'aria-describedby': string | undefined };
function FieldRow({ label, help, problem, children }: { label: string; help?: ReactNode; problem?: StepProblem | undefined; children: (props: RowProps) => ReactNode }) {
  const id = useId();
  const wrong = problem?.tone === 'red';
  return (
    <div>
      <label htmlFor={id} className="font-medium">{label}</label>
      <div className="mt-1.5">{children({ id, 'aria-invalid': wrong || undefined, 'aria-describedby': help || problem ? `${id}-help` : undefined })}</div>
      <div id={`${id}-help`} className="mt-1 text-[13px] leading-[18px]">
        {help && <p className="text-soft">{help}</p>}
        {problem && <p className={wrong ? 'text-red' : 'text-amber'}>{problem.text}</p>}
      </div>
    </div>
  );
}
