import { useState } from 'react';
import { FieldRow } from '@/components/FieldRow.tsx';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select.tsx';
import { MAIN } from '../../core/loop.ts';
import { modelWords } from '../../core/models.ts';
import { ask, post, type Review, useOffline } from '../api.ts';
import { whoIs } from '../words.ts';
import { modelNote, namesIn } from './story.ts';
import type { Sending } from './useSending.ts';

/** Which model each step of an agent gets and who chose it. What you choose here counts from the next start of the step. */
export function Models({ review, sending }: { review: Review; sending: Sending }) {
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
          const note = modelNote(choice, steps[at]!.state === 'past');
          // LGTM_MODEL is on top of every choice, so there is nothing to choose.
          if (choice.auto.by === 'LGTM_MODEL') return <div key={choice.step}><p className="font-medium">{name}</p><p className="mt-1 text-soft">{modelWords(choice.auto)}</p></div>;
          return <ModelRow key={choice.step} task={review.id} names={review.modelNames} label={`${name}, done by ${whoIs(who)}`} choice={choice} note={note} sending={sending} />;
        })}
      </div>
      {yours.length > 0 && <p className="text-small text-soft">{namesIn(yours)} {yours.length > 1 ? 'have' : 'has'} the model of your own chat.</p>}
      {sending.problem && <p role="alert" className="text-small text-red">{sending.problem}</p>}
    </section>
  );
}

type RowProps = { task: number; names: string[]; label: string; choice: Review['models'][number]; note: string; sending: Sending };

function ModelRow({ task, names, label, choice: { step, auto, yours }, note, sending }: RowProps) {
  const offline = useOffline();
  /** What you just chose, until the answer of lgtm is here. */
  const [picked, setPicked] = useState<string | null>(null);
  const choose = async (value: string) => {
    if (sending.busy) return;
    setPicked(value);
    await sending.run(() => ask(`/api/tasks/${task}/model`, post({ step, model: value || null })));
    setPicked(null);
  };
  return (
    <FieldRow label={label} help={note}>
      {(props) => (
        <NativeSelect {...props} className="w-full" disabled={offline} value={picked ?? yours ?? ''} onChange={(event) => void choose(event.target.value)}>
          <NativeSelectOption value="">{modelWords(auto)}</NativeSelectOption>
          {/* Your choice stays, also when its name left the list in Settings. */}
          {[...new Set([...names, ...(yours ? [yours] : [])])].map((name) => <NativeSelectOption key={name} value={name}>{name}{name === yours && ', your choice'}</NativeSelectOption>)}
        </NativeSelect>
      )}
    </FieldRow>
  );
}
