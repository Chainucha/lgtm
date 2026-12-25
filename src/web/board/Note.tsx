import type { Node, NodeProps } from '@xyflow/react';
import { memo } from 'react';

export type NoteActions = { write: (id: string, text: string) => void; flush: (id: string) => void; drop: (id: string) => void };
export type NoteNode = Node<{ id: string; text: string; actions: NoteActions; fresh: boolean }, 'note'>;

export const NoteView = memo(function NoteView({ data: { id, text, actions, fresh }, selected, dragging }: NodeProps<NoteNode>) {
  return (
    <div className={`flex size-full flex-col rounded-xl border border-line bg-note ${selected ? 'outline-3 outline-offset-2 outline-ring' : ''} ${dragging ? 'shadow-lifted' : 'shadow-card'}`}>
      <div className="flex h-9 shrink-0 cursor-grab items-center pl-3 text-[13px] text-soft active:cursor-grabbing">
        Note
        <button type="button" aria-label="Remove note" onClick={() => actions.drop(id)} className="nodrag ml-auto size-9 cursor-pointer rounded-md text-lg hover:text-text focus-visible:outline-2 focus-visible:outline-ring">×</button>
      </div>
      <textarea
        aria-label="Note"
        autoFocus={fresh}
        defaultValue={text}
        placeholder="Write a note"
        onChange={(event) => actions.write(id, event.target.value)}
        onBlur={() => actions.flush(id)}
        className="nodrag nowheel nopan flex-1 resize-none rounded-b-xl bg-transparent px-3 pb-3 text-text outline-none placeholder:text-soft"
      />
    </div>
  );
});
