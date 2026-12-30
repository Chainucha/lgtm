import { FieldRow } from '@/components/FieldRow.tsx';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select.tsx';
import { MAIN } from '../../core/loop.ts';
import { modelWords } from '../../core/models.ts';
import { type Review, useOffline } from '../api.ts';
import { whoIs } from '../words.ts';
import { modelNote, modelProblem, namesIn } from './story.ts';
import type { ModelChoices } from './useModelChoices.ts';

/** Which model each step of an agent gets and who chose it. What you choose here counts from the next start of the step. */
export function Models({ review, choices }: { review: Review; choices: ModelChoices }) {
  const { models, loop, steps } = review;
  if (!models.length) return null;
  const yours = loop.filter(({ who }) => who === MAIN);
  return (
    <section className="space-y-3">
      <h3 className="text-label font-bold">Models</h3>
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        {models.map((choice) => {
          const at = loop.findIndex(({ id }) => id === choice.step);
          const { name, who } = loop[at]!;
          // LGTM_MODEL is on top of every choice, so there is nothing to choose.
          if (choice.auto.by === 'LGTM_MODEL') return <div key={choice.step}><p className="font-medium">{name}</p><p className="mt-1 text-soft">{modelWords(choice.auto)}</p></div>;
          return <ModelRow key={choice.step} names={review.modelNames} label={`${name}, done by ${whoIs(who)}`} saved={choice} isPast={steps[at]!.state === 'past'} choices={choices} />;
        })}
      </div>
      {yours.length > 0 && <p className="text-small text-soft">{namesIn(yours)} {yours.length > 1 ? 'have' : 'has'} the model of your own chat.</p>}
    </section>
  );
}

/** On the page itself while the steps are closed, because saving can fail after you closed them. */
export const ModelProblems = ({ review: { models, loop }, choices }: { review: Review; choices: ModelChoices }) =>
  models.map(({ step, yours }) => {
    const problem = modelProblem(choices.of(step), yours);
    return problem && <p key={step} role="alert" className="break-words text-red">Model for {loop.find(({ id }) => id === step)?.name}: {problem}</p>;
  });

type RowProps ={ names: string[]; label: string; saved: Review['models'][number]; isPast: boolean; choices: ModelChoices };

function ModelRow({ names, label, saved, isPast, choices }: RowProps) {
  const offline = useOffline();
  const { step, auto } = saved;
  const chosen = choices.of(step);
  const yours = chosen && chosen.problem === undefined ? chosen.model : saved.yours;
  const problem = modelProblem(chosen, saved.yours);
  const note = modelNote({ ...saved, yours }, isPast);
  const help = (note || problem) && <>{note}{problem && <span role="alert" className="block text-red">{problem}</span>}</>;
  return (
    <FieldRow label={label} help={help}>
      {(props) => (
        <NativeSelect {...props} className="w-full" disabled={offline} value={yours ?? ''} onChange={(event) => choices.choose(step, event.target.value || null)}>
          <NativeSelectOption value="">{modelWords(auto)}</NativeSelectOption>
          {/* Your choice stays, also when its name left the list in Settings. */}
          {[...new Set([...names, ...(saved.yours ? [saved.yours] : [])])].map((name) => <NativeSelectOption key={name} value={name}>{name}{name === yours && ', your choice'}</NativeSelectOption>)}
        </NativeSelect>
      )}
    </FieldRow>
  );
}
