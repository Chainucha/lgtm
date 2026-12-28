import { ReactFlow, ReactFlowProvider } from '@xyflow/react';
import { type Ref, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { DropdownMenuCheckboxItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu.tsx';
import { type Loaded, type SessionLine, type TaskLine, useKept } from '../api.ts';
import { type Card, cardsOf, levelAt, type Level, ZOOM } from '../board/cards.ts';
import { EDGE, FLY_MS, glide, MAX_ZOOM, MIN_ZOOM, useCanvas } from '../board/useCanvas.ts';
import { boardKeys, usePageKeys } from '../board/useKeys.ts';
import { SizeItems } from '../board/SizeItems.tsx';
import { EmptyState, GhostCards } from '../shell/EmptyState.tsx';
import { HeaderTools } from '../shell/HeaderTools.tsx';
import { ViewMenu } from '../shell/ViewMenu.tsx';
import { groupWork } from '../work.ts';
import { ChosenTask } from './ChosenTask.tsx';
import { type GraphLayout, layOutGraph, NODE } from './layout.ts';
import { firstUp, type Graph, graphOf, heldBy, type Kind, reach } from './links.ts';
import { type LaneNode, LaneView, type LinesNode, LinesView, type TaskNode, TaskView } from './nodes.tsx';
import { LinkCommand } from './LinkCommand.tsx';
import { AlsoAtWork, Overview } from './Overview.tsx';
import { TextForm } from './TextForm.tsx';

type GraphNode = TaskNode | LaneNode | LinesNode;
type Form = 'drawing' | 'text';
/** What the View menu can do with the drawing. */
type Canvas = { zoomTo: (level: Level) => void; showAll: () => void };
const KIND: Record<Kind, string> = { ready: 'ready', open: 'not ready yet', never: 'abandoned' };
const VIEWPORT = 'lgtm.graph.viewport';
const nodeTypes = { card: TaskView, lane: LaneView, lines: LinesView };
/** A few tasks fill the page only so far, or they would shout. */
const LARGEST = 1.25;
const keyOf = (id: number) => `task ${id}`;
const inAddress = () => Number(/^#\/graph\/(\d+)$/.exec(location.hash)?.[1] ?? 0) || null;

/** `listed`: what needs you stands in the list beside the page. */
type Props = { tasks: Loaded<TaskLine[]>; sessions: Loaded<SessionLine[]>; listed: boolean };

export function GraphPage({ tasks, sessions, listed }: Props) {
  if (!tasks.value) return tasks.problem ? <EmptyState title="Nothing to show">{tasks.problem.message}</EmptyState> : <GhostCards />;
  return <Loaded tasks={tasks.value} sessions={sessions.value ?? []} listed={listed} />;
}

function Loaded({ tasks, sessions, listed }: { tasks: TaskLine[]; sessions: SessionLine[]; listed: boolean }) {
  const [form, setForm] = useKept<Form>('graph.form', 'drawing');
  const [chosen, setChosen] = useState(inAddress);
  const [found, setFound] = useState<{ id: number } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<Canvas>(null);

  const graph = useMemo(() => graphOf(tasks), [tasks]);
  const all = useMemo(() => cardsOf(groupWork(tasks, sessions, Date.now())), [tasks, sessions]);
  const cards = useMemo(() => new Map(all.flatMap((card) => (card.item.kind === 'task' ? [[card.item.task.id, card] as const] : []))), [all]);
  const layout = useMemo(() => layOutGraph(graph), [graph]);

  const choose = useCallback((id: number | null) => {
    setChosen(id);
    history.replaceState(null, '', id === null ? '#/graph' : `#/graph/${id}`);
  }, []);
  const task = chosen === null ? null : (graph.byId.get(chosen) ?? null);
  const find = (id: number) => {
    choose(id);
    setFound({ id });
  };
  const text = form === 'text';
  // The row you pressed may be gone now, so the keyboard goes on at the task itself.
  useEffect(() => {
    if (!found) return;
    const row = text ? document.querySelector<HTMLElement>(`[data-task="${found.id}"]`) : heading.current;
    row?.scrollIntoView({ block: 'nearest' });
    row?.focus({ preventScroll: true });
  }, [found]);

  if (!graph.links.length) {
    const [first, second] = tasks.filter(({ open }) => open).sort((a, b) => a.id - b.id);
    return (
      <main className="flex-1 overflow-y-auto">
        <h1 className="sr-only">Order</h1>
        <EmptyState title="No task waits for another">
          {first && second ? <>To let one wait, tell Claude in its terminal, or type:<LinkCommand first={first.id} second={second.id} /></> : 'One can wait for another once two tasks are open.'}
        </EmptyState>
        {/* The list at the left leaves it to this page. */}
        {listed && <section aria-label="At work" className="mx-auto max-w-md px-4 pt-10 pb-8"><AlsoAtWork title="At work" graph={graph} cards={all} now={Date.now()} /></section>}
      </main>
    );
  }

  const panel = (
    <aside aria-label="Order of work" className="w-80 shrink-0 overflow-y-auto bg-panel p-4">
      {task
        ? <ChosenTask key={task.id} task={task} graph={graph} cards={cards} onChoose={choose} heading={heading} />
        : (
          <>
            {chosen !== null && !task && <p role="status" className="mb-4 text-soft">No task waits for <a href={`#/task/${chosen}`} className="text-primary underline underline-offset-4">task {chosen}</a>, and it waits for none.</p>}
            {listed ? <AlsoAtWork graph={graph} cards={all} now={Date.now()} /> : <Overview graph={graph} cards={cards} now={Date.now()} onFind={find} />}
          </>
        )}
    </aside>
  );
  return (
    <ReactFlowProvider>
      <h1 className="sr-only">Order</h1>
      <HeaderTools>
        <ViewMenu>
          {!text && <SizeItems onLevel={(level) => canvas.current?.zoomTo(level)} onShowAll={() => canvas.current?.showAll()} />}
          {!text && <DropdownMenuSeparator />}
          <DropdownMenuCheckboxItem checked={text} onCheckedChange={(on) => setForm(on ? 'text' : 'drawing')}>Show as text</DropdownMenuCheckboxItem>
        </ViewMenu>
      </HeaderTools>
      <div className="flex min-h-0 flex-1">
        <main className="relative min-h-0 min-w-0 flex-1 overflow-y-auto">
          {text && <TextForm graph={graph} cards={cards} chosen={chosen} onChoose={choose} />}
          {!text && <Drawing canvas={canvas} graph={graph} layout={layout} cards={cards} chosen={task?.id ?? null} found={found} onChoose={choose} toPanel={() => heading.current?.focus()} />}
        </main>
        {panel}
      </div>
    </ReactFlowProvider>
  );
}

type DrawingProps = {
  canvas: Ref<Canvas>;
  graph: Graph; layout: GraphLayout; cards: Map<number, Card>; chosen: number | null; found: { id: number } | null;
  onChoose: (id: number | null) => void; toPanel: () => void;
};

function nameOf(graph: Graph, card: Card, id: number): string {
  const before = graph.links.filter(({ to }) => to === id).map(({ from, kind }) => `${graph.byId.get(from)!.title}, ${KIND[kind]}`);
  const held = heldBy(graph, id).length;
  return [`${card.title}, task ${id}, ${card.status}.`, before.length ? `Waits for: ${before.join('. ')}.` : '', held ? `${held} ${held === 1 ? 'task waits' : 'tasks wait'} for this.` : ''].filter(Boolean).join(' ');
}

function Drawing({ canvas, graph, layout, cards, chosen, found, onChoose, toPanel }: DrawingProps) {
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
    ...layout.lanes.map((lane): LaneNode => ({ id: `lane ${lane.name}`, type: 'lane', position: { x: lane.x, y: lane.y }, width: lane.width, height: lane.height, zIndex: 0, data: { lane } })),
    { id: 'lines', type: 'lines', position: { x: 0, y: 0 }, width: layout.right, height: layout.bottom, zIndex: 1, data: { lines: layout.lines, chosen: chain } },
    ...[...layout.cards].map(([id, { x, y }]): TaskNode => {
      const card = cards.get(id)!;
      const look = chosen === null ? 'normal' : id === chosen ? 'chosen' : chain.includes(id) ? 'linked' : card.alert === 'grey' ? 'faded' : 'normal';
      return { id: keyOf(id), type: 'card', position: { x, y }, ...NODE, zIndex: 2, data: { task: graph.byId.get(id)!, card, name: nameOf(graph, card, id), look, stop: tabStop === keyOf(id), onPick } };
    }),
  ], [graph, layout, cards, chosen, chain, tabStop, onPick]);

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
    const fits = Math.min(LARGEST, room.width / layout.right);
    const zoom = levelAt(fits) === 'far' ? Math.max(ZOOM.far, Math.min(fits, room.height / layout.bottom)) : fits;
    const middle = (free: number, taken: number) => EDGE + Math.max(0, (free - taken * zoom) / 2);
    return { x: middle(room.width, layout.right), y: EDGE, zoom };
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
  usePageKeys(boardKeys({ flow, needs: firstUp(graph).map(({ task }) => keyOf(task.id)), focus: (id) => (setStop(id), focus(id)), along, zoom: zoomTo, showAll }));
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
        proOptions={{ hideAttribution: true }}
      />
      {kinds.size > 1 && <Legend kinds={kinds} />}
      <p role="status" className="sr-only">{chosen !== null && chain.length > 1 ? `${chain.length} tasks belong to this chain.` : ''}</p>
    </div>
  );
}

const LEGEND: { kind: Kind; text: string }[] = [{ kind: 'ready', text: 'Ready' }, { kind: 'open', text: 'Not ready yet' }, { kind: 'never', text: 'Abandoned' }];
const Legend = ({ kinds }: { kinds: Set<Kind> }) => (
  <ul className="pointer-events-none absolute bottom-4 left-4 flex gap-4 rounded-md bg-header px-3 py-1.5 text-small text-dim">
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
