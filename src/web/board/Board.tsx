import { Background, type OnNodesChange, ReactFlow, ReactFlowProvider, useReactFlow } from '@xyflow/react';
import { Maximize, PanelLeftOpen, StickyNote, Undo2 } from 'lucide-react';
import { type MouseEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { BoardView } from '../../store/board.ts';
import { type Loaded, type SessionLine, type TaskLine, useKept, useOffline } from '../api.ts';
import { Button } from '@/components/ui/button.tsx';
import { Choice } from '../components/Choice.tsx';
import { Count } from '../shell/Count.tsx';
import { EmptyState, GhostCards } from '../shell/EmptyState.tsx';
import { Notice } from '../shell/Notice.tsx';
import { PageToolbar } from '../shell/PageToolbar.tsx';
import { useToast } from '../shell/Toasts.tsx';
import { useMedia } from '../shell/useMedia.ts';
import { groupWork } from '../work.ts';
import { useLevel } from './AtLevel.tsx';
import { type CardNode, CardView } from './Card.tsx';
import { cardsOf, keepLanes, type Lane, lanesOf, layOut, type Level, NOTE, rowFor, sizeOf, startZoom, ZOOM } from './cards.ts';
import { Details } from './Details.tsx';
import { type LaneNode, LaneView } from './Lane.tsx';
import { NeedsPanel } from './NeedsPanel.tsx';
import { type NoteActions, type NoteNode, NoteView } from './Note.tsx';
import { type Moves, noteCard, type Spot, useBoard } from './useBoard.ts';
import { boardKeys } from './useKeys.ts';

type BoardNode = CardNode | NoteNode | LaneNode;

const VIEWS: { value: BoardView; text: string }[] = [{ value: 'project', text: 'Project' }, { value: 'team', text: 'Team' }, { value: 'overall', text: 'Overall' }];
const LEVELS: { value: Level; text: string }[] = [{ value: 'far', text: 'Far' }, { value: 'middle', text: 'Middle' }, { value: 'close', text: 'Close' }];
const FOUND_FOR_MS = 4_000;
const FLY_MS = 320;
const EDGE = 20;
const MIN_ZOOM = 0.4;
/** Dropped this close to its own place, a card goes back into it. */
const NEAR = 24;
const UNDO_STEPS = 20;
const glide = () => ({ duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : FLY_MS });
const viewportKey = (view: BoardView) => `lgtm.board.${view}.viewport`;
const isNote = (id: string) => id.startsWith(noteCard(''));

const nodeTypes = { card: CardView, note: NoteView, lane: LaneView };

type Work = { tasks: TaskLine[]; sessions: SessionLine[] };
type CanvasProps = Work & { view: BoardView; setView: (view: BoardView) => void; board: ReturnType<typeof useBoard> };

function Canvas({ tasks, sessions, view, setView, board }: CanvasProps) {
  const [now, setNow] = useState(Date.now);
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const [found, setFound] = useState<string | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [stop, setStop] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const undos = useRef<(() => void)[]>([]);
  const [undoable, setUndoable] = useState(false);
  const [held, setHeld] = useState(false);
  const [moving, setMoving] = useState(false);
  const [ready, setReady] = useState(false);
  const [told, setTold] = useState('');
  const [panel, setPanel] = useKept('board.panel', true);

  const toast = useToast();
  const offline = useOffline();
  const roomy = useMedia('(min-width: 1024px)');
  const phone = useMedia('(max-width: 639px)');
  // On a phone there is room for one thing, so it starts with what needs you.
  const [over, setOver] = useState(phone && tasks.some(({ alert }) => alert !== 'grey'));
  const flow = useReactFlow<BoardNode>();
  const level = useLevel();
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ width: 1080, height: 756 });
  useLayoutEffect(() => {
    const measure = () => {
      const { clientWidth, clientHeight } = box.current!;
      shown.current.row = null;
      setRoom({ width: clientWidth - EDGE * 2, height: clientHeight - EDGE * 2 });
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!found) return;
    const timer = setTimeout(() => setFound(null), FOUND_FOR_MS);
    return () => clearTimeout(timer);
  }, [found]);

  const cards = useMemo(() => cardsOf(groupWork(tasks, sessions, now)), [tasks, sessions, now]);
  const movedKeys = Object.keys(board.places).filter((id) => !isNote(id));
  const next = useMemo(() => lanesOf(cards, view, unfolded, new Set(movedKeys)), [cards, view, unfolded, movedKeys.join()]);
  const shown = useRef<{ view: BoardView; lanes: Lane[]; row: number | null }>({ view, lanes: next, row: null });
  const lanes = held && shown.current.view === view ? keepLanes(shown.current.lanes, next) : next;
  const row = rowFor(lanes, room, shown.current.view === view ? shown.current.row : null);
  useEffect(() => {
    shown.current = { view, lanes, row };
  });
  const layout = layOut(lanes, row);
  const onBoard = lanes.flatMap((lane) => lane.cards);
  const needs = cards.filter(({ group }) => group === 'needsYou');
  const tabStop = onBoard.some(({ key }) => key === stop) || board.notes.some(({ id }) => noteCard(id) === stop) ? stop : (onBoard[0]?.key ?? null);

  const setUndos = (next: (() => void)[]) => {
    undos.current = next.slice(-UNDO_STEPS);
    setUndoable(next.length > 0);
  };
  const remember = (undo: () => void) => setUndos([...undos.current, undo]);
  const forget = (undo: () => void) => setUndos(undos.current.filter((one) => one !== undo));
  const undo = () => {
    const last = undos.current.at(-1);
    if (last) forget(last);
    last?.();
  };
  const place = (id: string, spot: Spot | null) => {
    const before = board.placeOf(id);
    void board.move({ [id]: spot });
    remember(() => void board.move({ [id]: before }));
    setTold('Moved');
  };

  const actions = useRef<NoteActions>(null!);
  actions.current = {
    write: board.write,
    flush: board.flush,
    drop(id) {
      const note = board.notes.find((one) => one.id === id);
      if (!note || offline) return;
      const spot = flow.getNode(noteCard(id))!.position;
      board.dropNote(id);
      if (!note.text.trim()) return;
      const back = () => void board.addNote(spot, note);
      remember(back);
      toast('Note removed.', () => (back(), forget(back)));
    },
    pick: (id) => setPicked(noteCard(id)),
  };
  const stable = useRef<NoteActions>({ write: (...all) => actions.current.write(...all), flush: (id) => actions.current.flush(id), drop: (id) => actions.current.drop(id), pick: (id) => actions.current.pick(id) });
  const toggle = useCallback((name: string) => setUnfolded((last) => (last.has(name) ? new Set([...last].filter((one) => one !== name)) : new Set([...last, name]))), []);

  const wanted: BoardNode[] = [
    ...lanes.flatMap((lane): BoardNode[] => {
      const { x, y, width, height } = layout.lanes.get(lane.key)!;
      const head: LaneNode = { id: `lane ${view} ${lane.key}`, type: 'lane', position: { x, y }, width, height, data: { lane, box: layout.lanes.get(lane.key)!, toggle }, draggable: false, zIndex: 0 };
      return [head, ...lane.cards.map((card): CardNode => ({
        id: card.key, type: 'card', ...sizeOf(card), position: board.places[card.key] ?? layout.cards.get(card.key)!, zIndex: board.places[card.key] ? 2 : 1,
        data: { card, now, found: found === card.key, opened: opened === card.key, stop: tabStop === card.key, inProject: view === 'project', onOpen: setOpened },
      }))];
    }),
    ...board.notes.map(({ id, text }, i): NoteNode => ({
      id: noteCard(id), type: 'note', ...NOTE, position: board.places[noteCard(id)] ?? { x: layout.right + 40, y: i * (NOTE.height + 16) }, zIndex: 3,
      data: { id, text, actions: stable.current, fresh: fresh === id, stop: tabStop === noteCard(id) },
    })),
  ];

  // Cards fly to a new place. A card that you drag must follow the mouse without delay.
  const [nodes, setNodes] = useState(wanted);
  const dragging = nodes.some((node) => node.dragging);
  const flight = useRef<ReturnType<typeof setTimeout>>(undefined);
  const wantedKey = JSON.stringify(wanted.map(({ id, position, width, height, data }) => [id, position, width, height, data]));
  useEffect(() => {
    const before = new Map(nodes.map((node) => [node.id, node]));
    if (!dragging && wanted.some(({ id, position }) => before.has(id) && (before.get(id)!.position.x !== position.x || before.get(id)!.position.y !== position.y))) {
      setMoving(true);
      clearTimeout(flight.current);
      flight.current = setTimeout(() => setMoving(false), FLY_MS + 50);
    }
    setNodes((last) => {
      const kept = new Map(last.map((node) => [node.id, node]));
      return wanted.map((node) => {
        const old = kept.get(node.id);
        if (!old) return node;
        if (old.dragging) return { ...old, data: node.data } as BoardNode;
        const same = JSON.stringify([old.position, old.data, old.width, old.height]) === JSON.stringify([node.position, node.data, node.width, node.height]);
        return same ? old : ({ ...old, ...node } as BoardNode);
      });
    });
  }, [wantedKey]);

  const onNodesChange: OnNodesChange<BoardNode> = (changes) => setNodes((last) => changes.applyTo(last));
  const onDrop = (id: string, position: Spot) => {
    const slot = layout.cards.get(id);
    const near = slot && Math.abs(slot.x - position.x) < NEAR && Math.abs(slot.y - position.y) < NEAR;
    if (near) setNodes((last) => last.map((node) => (node.id === id ? { ...node, position: slot } : node)));
    if (!near || board.places[id]) place(id, near ? null : position);
  };

  const start = useRef(() => ({ x: 0, y: 0, zoom: 1 }));
  start.current = () => {
    const zoom = startZoom(layout, room);
    return { x: EDGE + Math.max(0, (room.width - layout.right * zoom) / 2), y: EDGE, zoom };
  };
  const first = useRef(true);
  useEffect(() => {
    const kept = sessionStorage.getItem(viewportKey(view));
    const options = first.current ? { duration: 0 } : glide();
    first.current = false;
    const timer = setTimeout(() => {
      void flow.setViewport(kept ? JSON.parse(kept) : start.current(), options);
      setReady(true);
    }, 30);
    return () => clearTimeout(timer);
  }, [view, flow]);
  const keepViewport = () => sessionStorage.setItem(viewportKey(view), JSON.stringify(flow.getViewport()));

  const element = (id: string) => box.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`) ?? null;
  const goTo = (id: string, zoom: number) => {
    const node = flow.getNode(id);
    if (node) void flow.setCenter(node.position.x + node.width! / 2, node.position.y + node.height! / 2, { zoom, ...glide() });
  };
  const focus = (id: string) => {
    const at = element(id);
    if (!at) return;
    setStop(id);
    at.querySelector<HTMLElement>('[data-title]')?.focus({ preventScroll: true });
    const [card, view] = [at.getBoundingClientRect(), box.current!.getBoundingClientRect()];
    if (card.left < view.left || card.right > view.right || card.top < view.top || card.bottom > view.bottom) goTo(id, flow.getZoom());
  };
  const find = (id: string) => {
    setOver(false);
    const lane = next.find((one) => one.cards.some(({ key }) => key === id));
    if (!lane) return;
    setFound(id);
    setTold(`Found: ${cards.find(({ key }) => key === id)?.title}`);
    goTo(id, Math.max(ZOOM.middle, flow.getZoom()));
    focus(id);
  };
  // The inside of a card is drawn again at another level. The focus must survive that.
  const hadFocus = useRef(false);
  useEffect(() => {
    if (hadFocus.current && document.activeElement === document.body && tabStop) element(tabStop)?.querySelector<HTMLElement>('[data-title]')?.focus({ preventScroll: true });
  }, [level]);

  const zoomTo = (to: Level) => {
    const about = opened ?? found ?? (hadFocus.current ? tabStop : null);
    if (about) goTo(about, ZOOM[to]);
    else void flow.zoomTo(ZOOM[to], glide());
  };
  // A board that is too big even at the smallest size starts at its top, where the work that needs you is.
  const showAll = () => {
    const { x, y, width, height } = flow.getNodesBounds(flow.getNodes());
    const zoom = Math.max(MIN_ZOOM, Math.min(1, room.width / width, room.height / height));
    void flow.setViewport({ x: EDGE + Math.max(0, (room.width - width * zoom) / 2) - x * zoom, y: EDGE - y * zoom, zoom }, glide());
  };
  const centreOf = (width: number, height: number): Spot => {
    const view = box.current!.getBoundingClientRect();
    const { x, y } = flow.screenToFlowPosition({ x: view.left + view.width / 2, y: view.top + view.height / 2 });
    return { x: x - width / 2, y: y - height / 2 };
  };
  const addNote = () => {
    setOver(false);
    setFresh(board.addNote(centreOf(NOTE.width, NOTE.height)));
  };
  const change = (to: BoardView) => {
    setView(to);
    setOpened(null);
    setTold(`Grouped by ${to}`);
  };
  const putBack = () => {
    const before: Moves = Object.fromEntries(movedKeys.map((id) => [id, board.places[id]!]));
    const back = () => void board.move(before);
    board.tidy();
    remember(back);
    toast('Cards are back in their lanes.', () => (back(), forget(back)));
  };
  const putDown = (event: MouseEvent<HTMLElement>) => {
    if (!picked || (event.target as HTMLElement).closest('[data-tools]')) return;
    event.stopPropagation();
    const { x, y } = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
    const { width = 0, height = 0 } = flow.getNode(picked) ?? {};
    place(picked, { x: x - width / 2, y: y - height / 2 });
    setPicked(null);
  };

  const pressed = useRef<(event: KeyboardEvent) => void>(null!);
  pressed.current = (event) => {
    if (event.key === 'Escape') {
      setPicked(null);
      setOver(false);
    }
    const typing = (event.target as HTMLElement).closest?.('textarea, input');
    if (event.key.toLowerCase() === 'z' && (event.ctrlKey || event.metaKey) && !event.shiftKey && !typing && undoable) {
      event.preventDefault();
      undo();
    }
  };
  useEffect(() => {
    const listen = (event: KeyboardEvent) => pressed.current(event);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);
  const onKeyDown = boardKeys({
    flow, needs: needs.map(({ key }) => key), focus, zoom: zoomTo, showAll,
    move: (id, by) => {
      const { x, y } = board.placeOf(id) ?? layout.cards.get(id) ?? flow.getNode(id)!.position;
      if (!offline) place(id, { x: x + by.x, y: y + by.y });
    },
  });

  const openedCard = onBoard.find(({ key }) => key === opened);
  const anchor = useRef({ getBoundingClientRect: () => new DOMRect() });
  anchor.current.getBoundingClientRect = () => element(opened ?? '')?.getBoundingClientRect() ?? new DOMRect();
  const panelShown = roomy ? panel : over;
  const showPanel = roomy ? setPanel : setOver;
  const loudest = needs.some(({ alert }) => alert === 'red') ? 'red' : 'amber';

  return (
    <>
      {board.problem && <Notice tone="red">{board.problem}</Notice>}
      <div className="relative flex min-h-0 flex-1">
        {panelShown && (
          <div className={roomy ? '' : 'absolute inset-y-0 left-0 z-20 shadow-float max-sm:inset-x-0'}>
            <NeedsPanel cards={cards} tasks={tasks} now={now} onFind={find} onHide={() => showPanel(false)} />
          </div>
        )}
        <main className="flex min-w-0 flex-1 flex-col" onPointerDown={() => setOver(false)}>
          <h1 className="sr-only">Board</h1>
          <PageToolbar
            left={
              <>
                {!panelShown && <Button variant="outline" size="sm" onPointerDown={(event) => event.stopPropagation()} onClick={() => showPanel(true)}><PanelLeftOpen aria-hidden />Needs you<Count n={needs.length} alert={loudest} /></Button>}
                <span aria-hidden className="text-dim max-md:hidden">Group by</span>
                <Choice even label="Group by" value={view} options={VIEWS} onChange={change} />
              </>
            }
            right={
              <>
                {undoable && <Button variant="ghost" size="sm" title="Ctrl+Z" onClick={undo}><Undo2 aria-hidden />Undo</Button>}
                {movedKeys.length > 0 && !phone && <Button variant="ghost" size="sm" onClick={putBack}>Put {movedKeys.length === 1 ? '1 card' : `${movedKeys.length} cards`} back</Button>}
                <Button variant="outline" size="sm" disabled={offline} onClick={addNote}><StickyNote aria-hidden />{phone ? 'Note' : 'Add note'}</Button>
              </>
            }
          />
          <div
            ref={box}
            role="group"
            aria-label="Board"
            data-moving={moving || undefined}
            data-picked={picked ? true : undefined}
            className={`relative min-h-0 flex-1 ${ready ? '' : 'opacity-0'}`}
            onPointerEnter={() => setHeld(true)}
            onPointerLeave={() => setHeld(false)}
            onKeyDown={onKeyDown}
            onClickCapture={putDown}
            onFocus={(event) => {
              const id = (event.target as HTMLElement).closest<HTMLElement>('.react-flow__node')?.dataset.id;
              hadFocus.current = !!id;
              if (id) setStop(id);
            }}
            onBlur={(event) => event.relatedTarget && (hadFocus.current = false)}
          >
            <ReactFlow<BoardNode>
              nodes={nodes}
              nodeTypes={nodeTypes}
              onNodesChange={onNodesChange}
              onNodeDragStart={() => setOpened(null)}
              onNodeDragStop={(_, node) => onDrop(node.id, node.position)}
              onMoveStart={(event) => event && setOpened(null)}
              onMoveEnd={keepViewport}
              minZoom={MIN_ZOOM}
              maxZoom={2}
              panOnScroll
              zoomOnDoubleClick={false}
              deleteKeyCode={null}
              selectionKeyCode={null}
              multiSelectionKeyCode={null}
              panActivationKeyCode={null}
              nodeDragThreshold={4}
              nodesDraggable={!offline}
              nodesConnectable={false}
              nodesFocusable={false}
              elementsSelectable={false}
              disableKeyboardA11y
              attributionPosition="bottom-left"
            >
              <Background gap={24} size={1.5} color="var(--color-faint)" />
            </ReactFlow>
            {!cards.length && !board.notes.length && (
              <div className="absolute inset-0 flex bg-page">
                <EmptyState title="No work yet">Open a terminal in Orca and start with Claude. Type /lgtm when you want proof at the end.</EmptyState>
              </div>
            )}
            {picked && (
              <div data-tools className="pointer-events-none absolute inset-x-0 top-4 z-10 flex justify-center">
                <p role="status" className="pointer-events-auto flex items-center gap-3 rounded-lg border border-line bg-header py-1.5 pr-2 pl-4 shadow-float">
                  Click where you want to put it.<Button variant="ghost" size="sm" onClick={() => setPicked(null)}>Cancel</Button>
                </p>
              </div>
            )}
            <div data-tools className="absolute right-4 bottom-4 flex items-center gap-1 rounded-lg border border-line bg-header p-1 shadow-float">
              <Choice even label="How close" value={level} options={LEVELS} onChange={zoomTo} />
              <Button variant="ghost" size="sm" onClick={showAll}><Maximize aria-hidden />Show all</Button>
            </div>
          </div>
        </main>
        {openedCard && (
          <Details
            card={openedCard}
            now={now}
            anchor={anchor}
            height={element(openedCard.key)?.getBoundingClientRect().height ?? 0}
            onClose={() => setOpened(null)}
            onClosed={() => element(openedCard.key)?.querySelector<HTMLElement>('[data-title]')?.focus({ preventScroll: true })}
            onMove={() => (setPicked(openedCard.key), setOpened(null))}
          />
        )}
        <p role="status" className="sr-only">{told}</p>
      </div>
    </>
  );
}

/** Your own places come first, or cards would jump right after the page opens. */
function Arranged(work: Work) {
  const [view, setView] = useKept<BoardView>('board.view', 'project');
  const board = useBoard(view);
  if (!board.loaded && !board.problem) return <GhostCards />;
  return <Canvas {...work} view={view} setView={setView} board={board} />;
}

type Props = { tasks: Loaded<TaskLine[]>; sessions: Loaded<SessionLine[]> };

export function BoardPage({ tasks, sessions }: Props) {
  // Late chats would push the lanes around, so the first picture waits for Orca, unless Orca does not answer.
  if (!tasks.value && tasks.problem) return <EmptyState title="Nothing to show">{tasks.problem.message}</EmptyState>;
  if (!tasks.value || (!sessions.value && !sessions.problem)) return <GhostCards />;
  return (
    <ReactFlowProvider>
      <Arranged tasks={tasks.value} sessions={sessions.value ?? []} />
    </ReactFlowProvider>
  );
}
