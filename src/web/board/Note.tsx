import type { Node, NodeProps } from '@xyflow/react';
import { GripVertical, X } from 'lucide-react';
import { memo } from 'react';
import { useOffline } from '../api.ts';
import { IconButton } from '../shell/IconButton.tsx';
import { useLevel } from './AtLevel.tsx';
import { NOTE, ZOOM } from './cards.ts';

export type NoteActions = { write: (id: string, text: string) => void; flush: (id: string) => void; drop: (id: string) => void; pick: (id: string) => void };
export type NoteNode = Node<{ id: string; text: string; actions: NoteActions; fresh: boolean; stop: boolean }, 'note'>;

export const NoteView = memo(function NoteView({ data: { id, text, actions, fresh, stop }, dragging }: NodeProps<NoteNode>) {
  // Not AtLevel: the text field must stay the same one, or you lose the cursor while you zoom.
  const level = useLevel();
  const zoom = ZOOM[level];
  const offline = useOffline();
  return (
    <div
      style={{ width: NOTE.width * zoom, height: NOTE.height * zoom, transform: `scale(${1 / zoom})`, transformOrigin: '0 0' }}
      className={`flex flex-col rounded-md border border-note-line bg-note focus-within:border-ring ${dragging ? 'shadow-float' : 'shadow-card'} ${fresh ? 'card-in' : ''}`}
    >
      <div className="flex h-7 shrink-0 cursor-grab items-center justify-between px-0.5 text-dim active:cursor-grabbing">
        <IconButton name="Move note" size="icon-xs" data-title tabIndex={stop ? 0 : -1} onClick={() => actions.pick(id)}><GripVertical aria-hidden /></IconButton>
        <IconButton name="Remove note" size="icon-xs" className="nodrag" onClick={() => actions.drop(id)}><X aria-hidden /></IconButton>
      </div>
      <textarea
        aria-label="Note"
        autoFocus={fresh}
        maxLength={5000}
        readOnly={offline}
        defaultValue={text}
        placeholder="Write a note to yourself"
        onChange={(event) => actions.write(id, event.target.value)}
        onBlur={(event) => (event.target.value.trim() ? actions.flush(id) : actions.drop(id))}
        className={`nodrag nowheel nopan min-h-0 flex-1 resize-none bg-transparent px-3 pb-2 text-text outline-none placeholder:text-dim ${level === 'far' ? 'text-[13px] leading-[18px]' : 'text-[15px] leading-[21px]'}`}
      />
    </div>
  );
});
