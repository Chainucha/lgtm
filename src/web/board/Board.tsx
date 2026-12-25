import { Background, type Node, type NodeProps, type OnNodesChange, ReactFlow, ReactFlowProvider, useReactFlow } from '@xyflow/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BoardView } from '../../store/board.ts';
import { keep, type Loaded, readKept, type SessionLine, type TaskLine, useKept } from '../api.ts';
import { Button } from '@/components/ui/button.tsx';
import { Choice } from '../components/Choice.tsx';
import { Loading } from '../components/Loading.tsx';
import { groupWork } from '../work.ts';
import { type CardNode, CardView, useLevel } from './Card.tsx';
import { CARD, cardsOf, keepLanes, type Lane, lanesOf, layOut, NOTE, ZOOM } from './cards.ts';
import { NeedsPanel } from './NeedsPanel.tsx';
import { type NoteActions, type NoteNode, NoteView } from './Note.tsx';
import { noteCard, type Places, type Spot, useBoard } from './useBoard.ts';

type LaneNode = Node<{ lane: Lane; toggle: (name: string) => void }, 'lane'>;
type BoardNode = CardNode | NoteNode | LaneNode;

const VIEWS: { value: BoardView; text: string }[] = [{ value: 'project', text: 'Project' }, { value: 'team', text: 'Team' }, { value: 'overall', text: 'Overall' }];
const FOUND_FOR_MS = 2_500;
const MOVE_MS = 350;
const ALL = { padding: '28px' as const, minZoom: 0.35, maxZoom: 1 };
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const glide = () => ({ duration: calm() ? 0 : MOVE_MS });
const viewportKey = (view: BoardView) => `board.${view}.viewport`;

function LaneView({ data: { lane, toggle } }: NodeProps<LaneNode>) {
  return (
    <section aria-label={lane.name} className="size-full rounded-2xl border border-faint bg-lane">
      <header className="flex items-baseline gap-3 px-5 pt-4">
        <h2 className="truncate text-xl font-bold">{lane.name}</h2>
        <span className="shrink-0 text-soft">{lane.note}</span>
        {lane.canFold && (
          <button type="button" aria-expanded={!lane.hidden} onClick={() => toggle(lane.key)} className="nopan pointer-events-auto ml-auto shrink-0 cursor-pointer rounded-md px-2 text-soft hover:text-text focus-visible:outline-2 focus-visible:outline-ring">
            {lane.hidden ? `Show ${lane.hidden} older` : 'Show fewer'}
          </button>
        )}
      </header>
    </section>
  );
}

const nodeTypes = { card: CardView, note: NoteView, lane: LaneView };

type Props = { tasks: Loaded<TaskLine[]>; sessions: Loaded<SessionLine[]> };

function Canvas({ tasks, sessions }: { tasks: TaskLine[]; sessions: SessionLine[] }) {
  const [view, setView] = useKept<BoardView>('board.view', 'project');
  const [now, setNow] = useState(Date.now);
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const [found, setFound] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [gone, setGone] = useState<{ text: string; undo: () => void } | null>(null);
  const [held, setHeld] = useState(false);
  const [moving, setMoving] = useState(false);
  const board = useBoard(view);
  const flow = useReactFlow<BoardNode>();
  const level = useLevel();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!found) return;
    const timer = setTimeout(() => setFound(null), FOUND_FOR_MS);
    return () => clearTimeout(timer);
  }, [found]);

  const groups = useMemo(() => groupWork(tasks, sessions, now), [tasks, sessions, now]);
  const next = useMemo(() => lanesOf(cardsOf(groups), view, unfolded), [groups, view, unfolded]);
  const shown = useRef<{ view: BoardView; lanes: Lane[] }>({ view, lanes: next });
  const lanes = held && shown.current.view === view ? keepLanes(shown.current.lanes, next) : next;
  useEffect(() => {
    shown.current = { view, lanes };
  });
  const layout = layOut(lanes);

  const actions = useRef<NoteActions>(null!);
  actions.current = {
    write: board.write,
    flush: board.flush,
    drop(id) {
      const note = board.notes.find((one) => one.id === id)!;
      const spot = flow.getNode(noteCard(id))!.position;
      board.dropNote(id);
      setGone({ text: 'Note removed.', undo: () => board.addNote(spot, note) });
    },
  };
  const stable = useRef<NoteActions>({ write: (...all) => actions.current.write(...all), flush: (id) => actions.current.flush(id), drop: (id) => actions.current.drop(id) });
  const toggle = useCallback((name: string) => setUnfolded((last) => (last.has(name) ? new Set([...last].filter((one) => one !== name)) : new Set([...last, name]))), []);

  const wanted: BoardNode[] = [
    ...lanes.map((lane): LaneNode => {
      const { x, y, width, height } = layout.lanes.get(lane.key)!;
      return { id: `lane ${lane.key}`, type: 'lane', position: { x, y }, width, height, data: { lane, toggle }, draggable: false, selectable: false, focusable: false, zIndex: -1 };
    }),
    ...lanes.flatMap(({ cards }) => cards).map((card): CardNode => ({
      id: card.key, type: 'card', ...CARD, position: board.places[card.key] ?? layout.cards.get(card.key)!,
      data: { card, now, found: found === card.key, where: view === 'project' ? (card.item.kind === 'task' ? `Task ${card.item.task.id}` : card.item.session.workspace) : card.item.project },
      ariaLabel: `${card.status}: ${card.title}`,
    })),
    ...board.notes.map(({ id, text }, i): NoteNode => ({
      id: noteCard(id), type: 'note', ...NOTE, position: board.places[noteCard(id)] ?? { x: layout.right + 40, y: i * (NOTE.height + 16) },
      data: { id, text, actions: stable.current, fresh: fresh === id }, ariaLabel: `Note: ${text || 'empty'}`,
    })),
  ];

  const [nodes, setNodes] = useState(wanted);
  const wantedKey = JSON.stringify(wanted.map(({ id, position, width, height, data }) => [id, position, width, height, data]));
  useEffect(() => {
    setNodes((last) => {
      const before = new Map(last.map((node) => [node.id, node]));
      return wanted.map((node) => {
        const old = before.get(node.id);
        if (!old) return node;
        if (old.dragging) return { ...old, data: node.data } as BoardNode;
        const same = JSON.stringify([old.position, old.data, old.width, old.height]) === JSON.stringify([node.position, node.data, node.width, node.height]);
        return same ? old : ({ ...old, ...node } as BoardNode);
      });
    });
  }, [wantedKey]);

  const onNodesChange: OnNodesChange<BoardNode> = (changes) => {
    setNodes((last) => changes.applyTo(last));
    const moved: Places = {};
    for (const change of changes) if (change.type === 'position' && !change.dragging && change.position) moved[change.id] = change.position;
    if (Object.keys(moved).length) board.move(moved);
  };

  // Cards fly to their new place when you group them in another way.
  const glideCards = () => {
    setMoving(true);
    setTimeout(() => setMoving(false), MOVE_MS + 50);
  };
  const showAll = () => flow.fitView({ ...ALL, ...glide() });
  const change = (to: BoardView) => {
    glideCards();
    setView(to);
  };
  const first = useRef(true);
  useEffect(() => {
    const kept = readKept<{ x: number; y: number; zoom: number } | null>(viewportKey(view), null);
    const options = first.current ? { duration: 0 } : glide();
    first.current = false;
    const timer = setTimeout(() => void (kept ? flow.setViewport(kept, options) : flow.fitView({ ...ALL, ...options })), 30);
    return () => clearTimeout(timer);
  }, [view, flow]);

  const goTo = (id: string, zoom = flow.getZoom()) => {
    const node = flow.getNode(id);
    if (!node) return;
    void flow.setCenter(node.position.x + node.width! / 2, node.position.y + node.height! / 2, { zoom, ...glide() });
    box.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
  };
  const find = (id: string) => {
    setFound(id);
    goTo(id, Math.max(ZOOM.middle, flow.getZoom()));
  };
  const centre = (): Spot => {
    const { left, top, width, height } = box.current!.getBoundingClientRect();
    return flow.screenToFlowPosition({ x: left + width / 2, y: top + height / 2 });
  };
  const addNote = () => {
    const { x, y } = centre();
    setFresh(board.addNote({ x: x - NOTE.width / 2, y: y - NOTE.height / 2 }));
  };
  const tidy = () => {
    const before = board.places;
    const cards = Object.fromEntries(Object.entries(before).filter(([card]) => !card.startsWith('note ')));
    glideCards();
    board.tidy();
    setGone({ text: 'Cards are back in their lanes.', undo: () => (glideCards(), board.move(cards)) });
  };
  const wasMoved = Object.keys(board.places).some((card) => !card.startsWith('note '));

  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <NeedsPanel groups={groups} tasks={tasks} now={now} onFind={find} />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b border-faint px-4 py-2">
          <Choice label="Group by" value={view} options={VIEWS} onChange={change} />
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {wasMoved && <Button variant="ghost" size="sm" onClick={tidy}>Tidy up</Button>}
            <Button variant="ghost" size="sm" onClick={showAll}>Show all</Button>
            <Choice label="How close" value={level} options={[{ value: 'far', text: 'Far' }, { value: 'middle', text: 'Middle' }, { value: 'close', text: 'Close' }]} onChange={(to) => void flow.zoomTo(ZOOM[to], glide())} />
            <Button variant="outline" size="sm" onClick={addNote}>Add note</Button>
          </div>
        </div>
        <div ref={box} className={`relative min-h-0 flex-1 ${moving ? 'board-moving' : ''}`} onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}>
          <ReactFlow<BoardNode>
            nodes={nodes}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onMoveEnd={(event, viewport) => event && keep(viewportKey(view), viewport)}
            minZoom={0.25}
            maxZoom={2}
            panOnScroll
            zoomOnDoubleClick={false}
            deleteKeyCode={null}
            nodeDragThreshold={4}
            nodesConnectable={false}
            aria-label="Board"
          >
            <Background gap={24} size={1.5} color="var(--color-faint)" />
          </ReactFlow>
          {(gone || board.problem) && (
            <div role={board.problem ? 'alert' : 'status'} className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-4 rounded-xl border border-line bg-header px-4 py-2 shadow-lifted">
              <span className={board.problem ? 'text-red' : ''}>{board.problem ?? gone!.text}</span>
              {!board.problem && <Button variant="outline" size="sm" onClick={() => (gone!.undo(), setGone(null))}>Undo</Button>}
              {!board.problem && <Button variant="ghost" size="sm" onClick={() => setGone(null)}>Close</Button>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function BoardPage({ tasks, sessions }: Props) {
  // The first picture should be the whole board, so it waits for Orca unless Orca does not answer.
  if (!tasks.value || (!sessions.value && !sessions.problem)) return tasks.problem ? null : <Loading />;
  return (
    <ReactFlowProvider>
      <Canvas tasks={tasks.value} sessions={sessions.value ?? []} />
    </ReactFlowProvider>
  );
}
