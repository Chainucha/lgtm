import { Background, ReactFlow, ReactFlowProvider } from '@xyflow/react';
import { type Ref, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { DropdownMenuCheckboxItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu.tsx';
import { type Loaded, type SessionLine, type TaskLine, useKept } from '../api.ts';
import { type Card, cardsOf, levelAt, type Level, ZOOM } from '../board/cards.ts';
import { EDGE, FLY_MS, glide, MAX_ZOOM, MIN_ZOOM, useCanvas } from '../board/useCanvas.ts';
import { boardKeys, usePageKeys } from '../board/useKeys.ts';
import { SizeItems, ViewMenu } from '../board/ViewMenu.tsx';
import { EmptyState, GhostCards } from '../shell/EmptyState.tsx';
import { HeaderTools } from '../shell/HeaderTools.tsx';
import { useMedia } from '../shell/useMedia.ts';
import { groupWork } from '../work.ts';
import { ChosenTask } from './ChosenTask.tsx';
import { type GraphLayout, layOutGraph, NODE, SINGLE } from './layout.ts';
import { firstUp, type Graph, graphOf, heldBy, type Kind, reach } from './links.ts';
import { type LaneNode, LaneView, type LinesNode, LinesView, type TaskNode, TaskView } from './nodes.tsx';
import { Overview } from './Overview.tsx';
import { TaskTracks } from './TaskTracks.tsx';
import { TextForm } from './TextForm.tsx';

type GraphNode = TaskNode | LaneNode | LinesNode;
type Form = 'drawing' | 'text';
/** What the View menu can do with the drawing. */
type Canvas = { zoomTo: (level: Level) => void; showAll: () => void };
const KIND: Record<Kind, string> = { ready: 'ready', open: 'not ready yet', never: 'abandoned' };
const VIEWPORT = 'lgtm.graph.viewport';
const nodeTypes = { card: TaskView, lane: LaneView, lines: LinesView };
const keyOf = (id: number) => `task ${id}`;
const inAddress = () => Number(/^#\/graph\/(\d+)$/.exec(location.hash)?.[1] ?? 0) || null;

type Props = { tasks: Loaded<TaskLine[]>; sessions: Loaded<SessionLine[]> };

export function GraphPage({ tasks, sessions }: Props) {
  if (!tasks.value) return tasks.problem ? <EmptyState title="Nothing to show">{tasks.problem.message}</EmptyState> : <GhostCards />;
  return <Loaded tasks={tasks.value} sessions={sessions.value ?? []} />;
}

function Loaded({ tasks, sessions }: { tasks: TaskLine[]; sessions: SessionLine[] }) {
  const [form, setForm] = useKept<Form>('graph.form', 'drawing');
  const [chosen, setChosen] = useState(inAddress);
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const [found, setFound] = useState<{ id: number } | null>(null);
  const phone = useMedia('(max-width: 639px)');
  const heading = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<Canvas>(null);

  const graph = useMemo(() => graphOf(tasks), [tasks]);
  const all = useMemo(() => cardsOf(groupWork(tasks, sessions, Date.now())), [tasks, sessions]);
  const cards = useMemo(() => new Map(all.flatMap((card) => (card.item.kind === 'task' ? [[card.item.task.id, card] as const] : []))), [all]);
  const layout = useMemo(() => layOutGraph(graph, unfolded), [graph, unfolded]);
  const toggle = useCallback((name: string) => setUnfolded((last) => (last.has(name) ? new Set([...last].filter((one) => one !== name)) : new Set([...last, name]))), []);

  const choose = useCallback((id: number | null) => {
    setChosen(id);
    history.replaceState(null, '', id === null ? '#/graph' : `#/graph/${id}`);
  }, []);
  const task = chosen === null ? null : (graph.byId.get(chosen) ?? null);
  const chats = all.filter(({ group, item }) => group === 'needsYou' && item.kind === 'session').length;
  const find = (id: number) => {
    choose(id);
    setFound({ id });
  };

  if (!graph.tasks.length) {
    return (
      <EmptyState title="No open tasks">
        Type /lgtm in a Claude terminal to start one. Here you will see its steps, and which task waits for which.
        {sessions.length > 0 && <> Your chats are on the <a href="#/" className="text-primary underline underline-offset-4">Board</a>.</>}
      </EmptyState>
    );
  }

  const linked = graph.links.length > 0;
  const text = phone || form === 'text';
  const panel = (
    <aside aria-label="Order of work" className="shrink-0 border-faint bg-panel p-4 max-sm:border-b sm:max-lg:order-last sm:max-lg:h-64 sm:max-lg:border-t sm:overflow-y-auto lg:w-80 lg:border-r">
      {task && !text
        ? <ChosenTask key={task.id} task={task} graph={graph} cards={cards} onChoose={choose} heading={heading} />
        : (
          <>
            {chosen !== null && !task && <p role="status" className="mb-4 text-soft">Task {chosen} has ended, and nothing waits for it any more.</p>}
            <Overview graph={graph} cards={cards} chats={chats} onFind={linked ? find : (id) => void (location.hash = `#/task/${id}`)} short={phone} />
          </>
        )}
    </aside>
  );
  return (
    <ReactFlowProvider>
      <h1 className="sr-only">Order</h1>
      {linked && !phone && (
        <HeaderTools>
          <ViewMenu>
            {!text && <SizeItems onLevel={(level) => canvas.current?.zoomTo(level)} onShowAll={() => canvas.current?.showAll()} />}
            {!text && <DropdownMenuSeparator />}
            <DropdownMenuCheckboxItem checked={text} onCheckedChange={(on) => setForm(on ? 'text' : 'drawing')}>Show as text</DropdownMenuCheckboxItem>
          </ViewMenu>
        </HeaderTools>
      )}
      <div className="flex min-h-0 flex-1 flex-col max-sm:overflow-y-auto lg:flex-row">
        {panel}
        <main className="relative min-h-0 min-w-0 flex-1 sm:overflow-y-auto">
          {!linked && <TaskTracks graph={graph} cards={cards} />}
          {linked && text && <TextForm graph={graph} layout={layout} cards={cards} chosen={chosen} onChoose={choose} />}
          {linked && !text && <Drawing canvas={canvas} graph={graph} layout={layout} cards={cards} chosen={task?.id ?? null} found={found} onChoose={choose} toPanel={() => heading.current?.focus()} toggle={toggle} />}
        </main>
      </div>
    </ReactFlowProvider>
  );
}

type DrawingProps = {
  canvas: Ref<Canvas>;
  graph: Graph; layout: GraphLayout; cards: Map<number, Card>; chosen: number | null; found: { id: number } | null;
  onChoose: (id: number | null) => void; toPanel: () => void; toggle: (name: string) => void;
};

function nameOf(graph: Graph, card: Card, id: number): string {
  const before = graph.links.filter(({ to }) => to === id).map(({ from, kind }) => `${graph.byId.get(from)!.title}, ${KIND[kind]}`);
  const held = heldBy(graph, id).length;
  return [`${card.title}, task ${id}, ${card.status}.`, before.length ? `Waits for: ${before.join('. ')}.` : '', held ? `${held} ${held === 1 ? 'task waits' : 'tasks wait'} for this.` : ''].filter(Boolean).join(' ');
}

function Drawing({ canvas, graph, layout, cards, chosen, found, onChoose, toPanel, toggle }: DrawingProps) {
  const { flow, box, room, goTo, reveal, focus, showAll } = useCanvas<GraphNode>();
  const [stop, setStop] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [moving, setMoving] = useState(false);

  const chain = useMemo(() => (chosen === null ? [] : [chosen, ...reach(graph.links, chosen, 'before'), ...reach(graph.links, chosen, 'after')]), [graph, chosen]);
  const tabStop = stop && layout.cards.has(Number(stop.slice(5))) ? stop : chosen !== null ? keyOf(chosen) : keyOf([...layout.cards.keys()][0]!);

  const latest = useRef<(id: number, byKey: boolean) => void>(null!);
  latest.current = (id, byKey) => (id !== chosen ? onChoose(id) : byKey && toPanel());
  const onPick = useCallback((id: number, byKey: boolean) => latest.current(id, byKey), []);

  const nodes = useMemo((): GraphNode[] => [
    ...layout.lanes.map((lane): LaneNode => {
      const needs = lane.tasks.filter(({ alert }) => alert !== 'grey');
      return { id: `lane ${lane.name}`, type: 'lane', position: { x: lane.x, y: lane.y }, width: lane.width, height: lane.height, zIndex: 0, data: { lane, needs: needs.length, red: needs.some(({ alert }) => alert === 'red'), toggle } };
    }),
    { id: 'lines', type: 'lines', position: { x: 0, y: 0 }, width: layout.right, height: layout.bottom, zIndex: 1, data: { lines: layout.lines, chosen: chain } },
    ...[...layout.cards].map(([id, { x, y, single }]): TaskNode => {
      const card = cards.get(id)!;
      const look = chosen === null ? 'normal' : id === chosen ? 'chosen' : chain.includes(id) ? 'linked' : card.alert === 'grey' ? 'faded' : 'normal';
      return { id: keyOf(id), type: 'card', position: { x, y }, ...(single ? SINGLE : NODE), zIndex: 2, data: { task: graph.byId.get(id)!, card, single, name: nameOf(graph, card, id), look, stop: tabStop === keyOf(id), onPick } };
    }),
  ], [graph, layout, cards, chosen, chain, tabStop, onPick, toggle]);

  // When a task or a link comes or goes, all cards fly to their new place together.
  const places = JSON.stringify([...layout.cards]);
  const placed = useRef(places);
  useEffect(() => {
    if (placed.current === places) return;
    placed.current = places;
    setMoving(true);
    const timer = setTimeout(() => setMoving(false), FLY_MS + 50);
    return () => clearTimeout(timer);
  }, [places]);

  const start = useRef(() => ({ x: 0, y: 0, zoom: 1 }));
  start.current = () => {
    const fits = Math.min(1, room.width / layout.right);
    const zoom = levelAt(fits) === 'far' ? Math.max(ZOOM.far, Math.min(fits, room.height / layout.bottom)) : fits;
    return { x: EDGE + Math.max(0, (room.width - layout.right * zoom) / 2), y: EDGE, zoom };
  };
  useEffect(() => {
    const timer = setTimeout(() => {
      const kept = sessionStorage.getItem(VIEWPORT);
      void flow.setViewport(kept ? JSON.parse(kept) : start.current());
      setReady(true);
    }, 30);
    return () => clearTimeout(timer);
  }, [flow]);
  useEffect(() => {
    if (!found) return;
    reveal(keyOf(found.id));
    setStop(keyOf(found.id));
  }, [found]);

  const zoomTo = (to: Level) => (chosen !== null ? goTo(keyOf(chosen), ZOOM[to]) : void flow.zoomTo(ZOOM[to], glide()));
  const along = (id: string, arrow: string) => {
    const from = Number(id.slice(5));
    const next = arrow === 'ArrowRight' ? graph.links.find((link) => link.from === from)?.to : arrow === 'ArrowLeft' ? graph.links.find((link) => link.to === from)?.from : undefined;
    return next === undefined ? null : keyOf(next);
  };
  useImperativeHandle(canvas, () => ({ zoomTo, showAll }));
  usePageKeys(boardKeys({ flow, needs: firstUp(graph).map(({ task }) => keyOf(task.id)).filter((id) => layout.cards.has(Number(id.slice(5)))), focus: (id) => (setStop(id), focus(id)), along, zoom: zoomTo, showAll }));
  const kinds = new Set(layout.lines.map(({ kind }) => kind));

  return (
    <div
      ref={box}
      role="group"
      aria-label="Tasks, and which one waits for which"
      data-moving={moving || undefined}
      className={`absolute inset-0 ${ready ? '' : 'opacity-0'}`}
      onKeyDown={(event) => event.key === 'Escape' && onChoose(null)}
    >
      <ReactFlow<GraphNode>
        nodes={nodes}
        nodeTypes={nodeTypes}
        onPaneClick={() => onChoose(null)}
        onMoveEnd={() => sessionStorage.setItem(VIEWPORT, JSON.stringify(flow.getViewport()))}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        panOnScroll
        zoomOnDoubleClick={false}
        deleteKeyCode={null}
        selectionKeyCode={null}
        multiSelectionKeyCode={null}
        panActivationKeyCode={null}
        nodesDraggable={false}
        nodesConnectable={false}
        nodesFocusable={false}
        elementsSelectable={false}
        disableKeyboardA11y
        attributionPosition="top-right"
      >
        <Background gap={24} size={1.5} color="var(--color-faint)" />
      </ReactFlow>
      <Legend kinds={kinds} />
      <p role="status" className="sr-only">{chosen !== null && chain.length > 1 ? `${chain.length} tasks belong to this chain.` : ''}</p>
    </div>
  );
}

const LEGEND: { kind: Kind; text: string }[] = [{ kind: 'ready', text: 'Ready' }, { kind: 'open', text: 'Not ready yet' }, { kind: 'never', text: 'Abandoned' }];
const Legend = ({ kinds }: { kinds: Set<Kind> }) => (
  <ul className="pointer-events-none absolute bottom-4 left-4 flex gap-4 rounded-lg bg-header px-3 py-2 text-[13px] text-dim">
    {LEGEND.filter(({ kind }) => kinds.has(kind)).map(({ kind, text }) => (
      <li key={kind} className="flex items-center gap-2">
        <svg aria-hidden width="32" height="12" fill="none" className="stroke-input" strokeWidth="2">
          <path d="M0 6H32" strokeDasharray={kind === 'ready' ? undefined : '6 6'} />
          {kind === 'never' && <path d="M11 1L21 11M11 11L21 1" className="stroke-amber" />}
        </svg>
        {text}
      </li>
    ))}
  </ul>
);
