import { type OnNodesChange, ReactFlow, ReactFlowProvider } from '@xyflow/react';
import { StickyNote, Undo2 } from 'lucide-react';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu.tsx';
import { type MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BoardView } from '../../store/board.ts';
import { type Loaded, type SessionLine, type TaskLine, useOffline } from '../api.ts';
import { Button } from '@/components/ui/button.tsx';
import { EmptyState, GhostCards } from '../shell/EmptyState.tsx';
import { HeaderTools, ToolButton } from '../shell/HeaderTools.tsx';
import { Notice } from '../shell/Notice.tsx';
import { focusRow } from '../shell/Sidebar.tsx';
import { useToast } from '../shell/Toasts.tsx';
import { usePointing } from '../shell/usePointing.ts';
import { Bento } from './Bento.tsx';
import { type Look, LOOKS, useLook } from './view.ts';
import { OneOf, ShowAsList, ViewMenu } from '../shell/ViewMenu.tsx';
import { groupWork, keepOrder, START } from '../work.ts';
import { useLevel } from './AtLevel.tsx';
import { type CardNode, CardView } from './Card.tsx';
import { type Card, cardsOf, type Drawn, holdStill, keepLanes, lanesOf, layOut, type Level, NOTE, type Shape, shapeFor, sizeOf, startZoom, ZOOM } from './cards.ts';
import { Details } from './Details.tsx';
import { type LaneNode, LaneView } from './Lane.tsx';
import { EDGE, FLY_MS, glide, MAX_ZOOM, MIN_ZOOM, useCanvas } from './useCanvas.ts';
import { type NoteActions, type NoteNode, NoteView } from './Note.tsx';
import { type Moves, noteCard, type Spot, useBoard } from './useBoard.ts';
import { boardKeys, usePageKeys } from './useKeys.ts';
import { SizeItems } from './SizeItems.tsx';

type BoardNode = CardNode | NoteNode | LaneNode;

/** Dropped this close to its own place, a card goes back into it. */
const NEAR = 24;
const UNDO_STEPS = 20;
const viewportKey = (view: BoardView) => `lgtm.board.${view}.viewport`;
const isNote = (id: string) => id.startsWith(noteCard(''));

const nodeTypes = { card: CardView, note: NoteView, lane: LaneView };

/** `listed`: what needs you stands in the list beside the board, so the board leaves it out. */
type Work = { tasks: TaskLine[]; sessions: SessionLine[]; listed: boolean };
/** `chosen`: you came here with the View menu of the other look. */
type Looks = { view: BoardView; setView: (to: Look) => void; chosen: boolean };
type CanvasProps = Work & Looks & { board: ReturnType<typeof useBoard> };

function Canvas({ tasks, sessions, listed, view, setView, chosen, board }: CanvasProps) {
  const [now, setNow] = useState(Date.now);
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const [opened, setOpened] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [stop, setStop] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const undos = useRef<(() => void)[]>([]);
  const [undoable, setUndoable] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const held = usePointing(area);
  const [moving, setMoving] = useState(false);
  const [ready, setReady] = useState(false);
  const [told, setTold] = useState('');

  const toast = useToast();
  const offline = useOffline();
  const { flow, box, room, element, goTo, focusOn, focus, showAll } = useCanvas<BoardNode>();
  const level = useLevel();

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const all = useMemo(() => cardsOf(groupWork(tasks, sessions, now)), [tasks, sessions, now]);
  const shown = useRef<(Drawn & { view: BoardView; needs: Card[]; shape: Shape; room: typeof room; unfolded: typeof unfolded }) | null>(null);
  const movedKeys = Object.keys(board.places).filter((id) => !isNote(id));
  // A card that you read in stays, also when it begins to need you.
  const cards = useMemo(() => (listed ? all.filter(({ group, key }) => group !== 'needsYou' || key === opened) : all), [all, listed, opened]);
  const next = useMemo(() => lanesOf(cards, view, unfolded, new Set(movedKeys)), [cards, view, unfolded, movedKeys.join()]);
  const before = shown.current?.view === view ? shown.current : null;
  const sameRoom = before?.room === room;
  const arrange = (): Drawn & { shape: Shape } => {
    // Only you can change the board while you point at it: another window size, or more cards of a lane.
    // A notice above the board takes some of its height, and that is no reason to move the cards.
    if (held && before?.lanes.length && before.room.width === room.width && before.unfolded === unfolded) {
      const sizes = new Map(all.map((card) => [card.key, sizeOf(card)]));
      const placed = Object.entries(board.places).flatMap(([id, spot]) => (isNote(id) || sizes.has(id) ? [{ ...spot, ...(sizes.get(id) ?? NOTE) }] : []));
      return { ...holdStill(before, next, all, placed), shape: before.shape };
    }
    const lanes = held && before ? keepLanes(before.lanes, next) : next;
    const shape = shapeFor(lanes, room, before && sameRoom ? before.shape : null);
    return { lanes, loose: [], layout: layOut(lanes, shape), shape };
  };
  const { lanes, loose, layout, shape } = arrange();
  useEffect(() => {
    shown.current = { view, lanes, loose, layout, needs, shape, room, unfolded };
  });
  const onBoard = [...lanes.flatMap((lane) => lane.cards), ...loose];
  // With the list beside the board, N goes through the list.
  const nextNeeds = listed ? [] : cards.filter(({ group }) => group === 'needsYou');
  const needs = held ? keepOrder(shown.current?.needs ?? [], nextNeeds) : nextNeeds;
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

  const nodeOf = (card: Card): CardNode => ({
    id: card.key, type: 'card', ...sizeOf(card), position: board.places[card.key] ?? layout.cards.get(card.key)!, zIndex: board.places[card.key] ? 2 : 1,
    data: { card, now, opened: opened === card.key, stop: tabStop === card.key, inProject: view === 'project', onOpen: setOpened },
  });
  const wanted: BoardNode[] = [
    ...lanes.flatMap((lane): BoardNode[] => {
      const { x, y, width, height } = layout.lanes.get(lane.key)!;
      const head: LaneNode = { id: `lane ${view} ${lane.key}`, type: 'lane', position: { x, y }, width, height, data: { lane, box: layout.lanes.get(lane.key)!, toggle }, draggable: false, zIndex: 0 };
      return [head, ...lane.cards.map(nodeOf)];
    }),
    ...loose.map(nodeOf),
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

  // The inside of a card is drawn again at another level. The focus must survive that.
  const hadFocus = useRef(false);
  useEffect(() => {
    if (hadFocus.current && document.activeElement === document.body && tabStop) focusOn(tabStop);
  }, [level]);

  const zoomTo = (to: Level) => {
    const about = opened ?? (hadFocus.current ? tabStop : null);
    if (about) goTo(about, ZOOM[to]);
    else void flow.zoomTo(ZOOM[to], glide());
  };
  const centreOf = (width: number, height: number): Spot => {
    const view = box.current!.getBoundingClientRect();
    const { x, y } = flow.screenToFlowPosition({ x: view.left + view.width / 2, y: view.top + view.height / 2 });
    return { x: x - width / 2, y: y - height / 2 };
  };
  const addNote = () => {
    setFresh(board.addNote(centreOf(NOTE.width, NOTE.height)));
  };
  const change = (to: Look) => {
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
    if (event.key === 'Escape') setPicked(null);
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
  usePageKeys(boardKeys({
    flow, needs: needs.map(({ key }) => key), focus, zoom: zoomTo, showAll,
    move: (id, by) => {
      const { x, y } = board.placeOf(id) ?? layout.cards.get(id) ?? flow.getNode(id)!.position;
      if (!offline) place(id, { x: x + by.x, y: y + by.y });
    },
  }));

  const openedCard = onBoard.find(({ key }) => key === opened);
  const anchor = useRef({ getBoundingClientRect: () => new DOMRect() });
  anchor.current.getBoundingClientRect = () => element(opened ?? '')?.getBoundingClientRect() ?? new DOMRect();

  return (
    <>
      {board.problem && <Notice tone="red">{board.problem}</Notice>}
      <HeaderTools>
        {undoable && <ToolButton name="Undo" Icon={Undo2} title="Ctrl+Z" onClick={undo} />}
        <ViewMenu autoFocus={chosen}>
          <OneOf label="Group by" value={view} options={LOOKS} onChange={change} />
          <DropdownMenuSeparator />
          <SizeItems onLevel={zoomTo} onShowAll={showAll} />
          <DropdownMenuSeparator />
          <ShowAsList on={false} />
          {movedKeys.length > 0 && <DropdownMenuItem inset onSelect={putBack}>Put {movedKeys.length === 1 ? '1 card' : `${movedKeys.length} cards`} back</DropdownMenuItem>}
        </ViewMenu>
        <ToolButton name="Note" aria-label="Add note" Icon={StickyNote} disabled={offline} onClick={addNote} />
      </HeaderTools>
      <div ref={area} className="relative flex min-h-0 flex-1">
        <main className="flex min-w-0 flex-1 flex-col">
          <h1 className="sr-only">Board</h1>
          <div
            ref={box}
            role="group"
            aria-label="Board"
            data-moving={moving || undefined}
            data-picked={picked ? true : undefined}
            className={`relative min-h-0 flex-1 ${ready ? '' : 'opacity-0'}`}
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
              maxZoom={MAX_ZOOM}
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
              proOptions={{ hideAttribution: true }}
            />
            {!onBoard.length && !board.notes.length && (
              <div className="absolute inset-0 flex bg-page">
                {all.length ? <EmptyState title="Nothing is at work">All your work waits for you, in the list at the left.</EmptyState> : <EmptyState title="No work yet">{START}</EmptyState>}
              </div>
            )}
            {/* Often out of sight. You can't press it, because what stands under it must still get your click. */}
            {loose.length > 0 && (
              <p role="status" className="pointer-events-none absolute inset-x-0 bottom-4 z-10 mx-auto w-fit rounded-lg border border-line bg-header px-4 py-1.5 text-label shadow-float">
                {loose.length === 1 ? '1 new card' : `${loose.length} new cards`} below. {loose.length === 1 ? 'It gets its' : 'They get their'} place when the mouse leaves the board.
              </p>
            )}
            {picked && (
              <div data-tools className="pointer-events-none absolute inset-x-0 top-4 z-10 flex justify-center">
                <p role="status" className="pointer-events-auto flex items-center gap-3 rounded-lg border border-line bg-header py-1.5 pr-2 pl-4 shadow-float">
                  Click where you want to put it.<Button variant="ghost" size="sm" onClick={() => setPicked(null)}>Cancel</Button>
                </p>
              </div>
            )}
          </div>
        </main>
        {openedCard && (
          <Details
            key={openedCard.key}
            card={openedCard}
            now={now}
            anchor={anchor}
            height={element(openedCard.key)?.getBoundingClientRect().height ?? 0}
            onClose={() => setOpened(null)}
            onClosed={() => (listed && !held && openedCard.group === 'needsYou' ? focusRow : focusOn)(openedCard.key)}
            onMove={() => (setPicked(openedCard.key), setOpened(null))}
          />
        )}
        <p role="status" className="sr-only">{told}</p>
      </div>
    </>
  );
}

/** Your own places come first, or cards would jump right after the page opens. */
function Arranged(props: Work & Looks) {
  const board = useBoard(props.view);
  if (!board.loaded && !board.problem) return <GhostCards />;
  return <Canvas {...props} board={board} />;
}

type Props = { tasks: Loaded<TaskLine[]>; sessions: Loaded<SessionLine[]>; listed: boolean };

export function BoardPage({ tasks, sessions, listed }: Props) {
  const [look, keepLook] = useLook();
  const [chosen, setChosen] = useState(false);
  const setLook = (to: Look) => {
    setChosen(true);
    keepLook(to);
  };
  // Late chats would push the lanes around, so the first picture waits for Orca, unless Orca does not answer.
  if (!tasks.value && tasks.problem) return <EmptyState title="Nothing to show">{tasks.problem.message}</EmptyState>;
  if (!tasks.value || (!sessions.value && !sessions.problem)) return <GhostCards />;
  if (look === 'importance') return <Bento tasks={tasks.value} sessions={sessions.value ?? []} setLook={setLook} chosen={chosen} />;
  return (
    <ReactFlowProvider>
      <Arranged tasks={tasks.value} sessions={sessions.value ?? []} listed={listed} view={look} setView={setLook} chosen={chosen} />
    </ReactFlowProvider>
  );
}
