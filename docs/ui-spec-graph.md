# UI spec: Graph page

For one person who runs 2 or 3 projects alone. This page answers one question: **what is held up, and what do I do first to free it?** The Board answers "what needs me now", so the Graph must not repeat it.

- **Shared with `docs/ui-spec-board.md`:** tokens `well`, `raised`, `quiet`, `lift`, `dim`, `shadow-float`, `ease-settle`, its four text sizes, and `PageToolbar`, `Notice`, `EmptyState`, `GhostCards`, `useToast`, `StatusMark`, `StepTrack`, `Count`, `AtLevel`, the icons and the zoom control. They are new there, and defined there. This page needs step 1 of that build order first.
- **(new)** marks what is new here. No new token. All other tokens are in `theme.css` today.
- Files go in `src/web/graph/`. Sizes in the drawing are board units: one pixel at Middle.

## 1. What must be true first (server)
| Need | Why |
|---|---|
| `TaskLine.after: number[]` (new, a colleague builds it) | The links |
| `reviews.list()` also returns every task that an open task waits for (new) | `recentTasks()` returns open tasks plus the last 20 changed. An older finished task drops out, and its line with it |
| `alert: 'amber'` for a task that has not started and waits for an abandoned one (new) | It will never start by itself, so it needs the person. If only the Graph knew, the Board and the tab title would say "nothing needs you" |
| `DELETE /api/tasks/:id/after/:other` and `lgtm unlink 5 --after 3` (new, both call the same function) | See part 7 |
| The refusal in the terminal: `Task 3 already waits for task 5, so task 5 can't wait for task 3. Nothing changed.` With tasks in between: `Task 3 already waits for task 5 (3 after 8, 8 after 5), so ...` | It says why, and which link to change |

**"Ready" must mean the same here as in the scheduler.** One function decides it: `isReady(task) = task.state === 'done'`. If the scheduler also waits for the merge, change it to `task.state === 'done' && task.alert === 'grey'`, and the words for that case become `Done, merge it first`. A line that says "ready" while the next task does not start is worse than no line.

## 2. The page at 1440 px
    [ lgtm    Board 2    List    Graph    Teams                                       ]
    +---------------------------------------------------------------------------------+
    | [Drawing|Text]                                                     PageToolbar   |
    +-----------------+---------------------------------------------------------------+
    | Do this first   |  gamerank   1 needs you                                       |
    |                 |  +-------------+        +-------------+                       |
    | Ready for you   |  | Filter ...  |- - - ->| Remove old  |                       |
    | Filter rankings |  +-------------+   |    +-------------+                       |
    | without a reload|                    |    +-------------+                       |
    | 2 tasks wait    |                    '- ->| Share page  |                       |
    | for it.         |                         +-------------+                       |
    | [Open review]   |  Not linked                                                   |
    | [Find]          |  [Thai text wraps]  [Slow rank page]                          |
    | Also needs you  |                                                               |
    | Rank page ...   |  -- Ready  - - Not ready yet      [Far|Middle|Close][Show all]|
    +-----------------+---------------------------------------------------------------+
- **Time runs from left to right.** The task on the left goes first. An arrow points at the task that waits. Titles are wide, so columns side by side keep them readable.
- The panel has the place and size of the Board's: `w-80 shrink-0 border-r border-faint bg-panel`. It is always there, so choosing a task never moves the drawing.
- **No "Group by".** The mock-up had it. Grouping by team would cut a chain into pieces, and the chain is the point. Lanes are projects, in the order of their names.
- No notes and no dragging. Places come from the links. Places you make yourself would soon hide the order.

### Which tasks are shown
`open || alert !== 'grey' || an open task has it in its "after"`. Other finished and abandoned tasks are not shown, so chains get shorter while work gets done. Chats have no task and are only on the Board.

### The panel when nothing is chosen
Only tasks on this page count. `held(id)` = open tasks that come after it, directly or through others.

| Case | Heading, 20 px bold | Under it |
|---|---|---|
| A task needs you and holds up others | `Do this first` | Status in amber or red, title, `2 tasks wait for it.`, buttons. Then `Also needs you` with the others: status, title, `1 task waits for it.` or nothing, and `Find` |
| Tasks need you, but hold up nothing | `Needs you` and `Count` | `No other task waits for these.` once, then the list |
| Nothing needs you, some wait | `Nothing needs you` | `3 tasks wait. They start by themselves when the tasks before them are done.` |
| Nothing needs you, nothing waits | `Nothing needs you` | `No task waits for another.` |

- "First" = the most tasks held up, then red before amber, then the oldest `changedAt`. This sort is the reason the page exists: the Board can't say which of two amber cards is worth more.
- Buttons for a task: the table in part 3.5 of the Board spec. In this panel the second button is `Find`: it chooses the task and brings it into view.
- A chat needs you too: one line at the end, `1 chat also needs you.` with a link `Board`.

## 3. A task in the drawing
`NODE = { width: 288, height: 128 }`. A task without links is a `SINGLE = { width: 288, height: 86 }`, as high as an older card on the Board. The card is one `<button aria-pressed>`, `rounded-lg text-left`, with the inside in `AtLevel`.

    Middle                                          SINGLE
    +--------------------------------+     +--------------------------------+
    | (o) Ready for you       task 3 |     | (o) Working             task 7 |
    | Filter rankings without a      |     | Thai text wraps badly on       |
    | reload                         |     | phones                         |
    | ■■■■■ ■■■■■ ■■■■■ ▬▬▬▬▬ -----  |     +--------------------------------+
    +--------------------------------+
    Far                       Close: as Middle, `p-5`, title 20 px, StepTrack with names
    +----------------+
    | (o) Ready for..|
    | Filter rankings|
    | without a rel..|
    +----------------+
- Middle: `p-3`, `StatusMark` 13 px, number 13 px `dim`, title 17 px on 2 lines (`SINGLE` 15 px), `StepTrack size="bar"`.
- Far (144 × 64 on screen): `px-2 py-1`, status and title 13 px, 2 lines, no number and no steps. `SINGLE`: `py-0.5`, 1 line. So the status is in words at every step. Use `short` from the Board spec.
- Status, title and alert come from `cardsOf(groupWork(...))`, so both pages use the same word. The Graph changes only the word `Waiting`, on a task that has not started (`state: 'ready'`):

| Case | Status on the card (Far) |
|---|---|
| Waits for one task | `Waiting for task 3` |
| Waits for more than one | `Waiting for 2 tasks`, only those that are not ready |
| The one it waits for has a red alert | `Waiting, task 3 stopped` (`Task 3 stopped`) |
| Waits for an abandoned task | `Task 3 was abandoned` (`Never starts`), in amber |

| State | Look |
|---|---|
| Normal, waiting, needs you, finished | As in 3.4 of the Board spec: `raised`, or `quiet` when it ended, amber or red border of 2 px |
| Mouse over | `bg-lift border-line`. Nothing else lights up, or the page would flicker while the mouse crosses it |
| Chosen | `bg-lift border-ring ring-2 ring-ring`. Amber and red keep their border, the ring is outside it |
| Before or after the chosen one | `border-ring` |
| Not in the chosen chain | `bg-quiet shadow-none`, title `text-soft font-normal`, the rest `text-dim` (6.4:1). No `opacity`: it would push small text below 4.5:1. **Amber and red cards never fade** |
| Keyboard focus | `outline-2 outline-offset-2 outline-ring`, on the chosen card `outline-offset-4`, so you see both |

## 4. Lines
**A line looks the same from start to end, because its state depends only on the task where it starts.**

    [Pick a database] ----------------->     solid: the result is ready
    [Board layout   ] - - - - - - - - ->     dashed: not ready yet
    [Orca commands  ] - x - - - - - - ->     dashed with a cross: abandoned, will never be ready
- All lines `stroke-input` (4.3:1 on `well`), no fill, corners with radius 8, 2 px wide, dashes `6 6`. Divide width and dashes by `ZOOM[level]`, so they look the same at Far. The arrow head is a separate solid chevron path, 6 px, so a dash can't cut it.
- The cross is two strokes of 10 px in amber on the first straight part, on a 14 px disc of `well`.
- A task that failed (`Stopped`, `Gone silent`) keeps a plain dashed line: you can still try again. Its card is red already. One problem gets one coloured thing, and the waiting card says it in words.
- Chosen chain: `stroke-primary`, 2.5 px, drawn on top. Other lines stay `stroke-input`: fainter would be below 3:1.
- Lines that come from one task share one track, because they always look the same. Lines into one task never join: they end 12 apart, so a solid line can't cover a dashed one.
- Legend, bottom left of the drawing, 13 px `dim` on `bg-header`: `Ready`, `Not ready yet`, `Abandoned`, each with 32 px of its line. Only the kinds that are on the page.

## 5. Layout: `layout.ts` (new, pure, no library)
`layOutGraph(tasks, links, unfolded)` returns lanes, places and one path per link. 60 tasks don't need a layout library, and this way the tests can hold the rules.
1. Column = the longest way from a task that waits for nothing. Columns run through all lanes, so a link between two projects still points right. If a loop gets in anyway, skip the link that closes it. It must never hang.
2. In a lane, chains are ordered by their smallest task number. In a column, tasks are ordered by the average row of what they wait for, then by number.
3. Rows, from left to right: `y = max(average y of what it waits for in this lane, end of the card above + 16)`. The first column stacks from the top.
4. A link that skips a column reserves an empty row of 24 in the lane of the waiting task, and runs through it. So no line goes behind a card.
5. The gap between columns is `max(72, 48 + 10 * (tracks - 1))`. Each task whose lines pass the gap gets its own track, 10 apart, starting 24 in. If the line of P ends at the height where the line of Q leaves its card, P's track goes right of Q's. If that is needed both ways, move that arrow end by 8.
6. Below the chains: the text `Not linked` (13 px `dim`), then `SINGLE` cards, 3 per row, 16 apart, by number. More than 6: show 6, plus every one that needs you, and `Show 12 more` in the lane head, as on the Board.
7. Lanes are one under the other, with `PAD`, `HEAD`, `LANE_GAP`, look and note (`1 needs you`, `2 at work`) of the Board spec.

**Status never changes a place.** Only a new or removed task or link does. You find a task by where it was. Three columns are 1040 wide, so they fit at Middle beside the panel.

## 6. Moving around
- Same as 4.5 of the Board spec: wheel moves, Ctrl and wheel or pinch zooms, dragging the ground moves, floating `Far / Middle / Close` and `Show all`, same limits, same dots. Coming back from a review shows the same spot.
- Start: top left corner in view, at Middle if the width fits, else Far.
- A click chooses. `Close`, Esc or a click on the ground ends it. The chosen task is in the address, `#/graph/5` (new, with `history.replaceState`), so Back from the review opens it again.
- `nodesDraggable`, `nodesConnectable`, `elementsSelectable`, `nodesFocusable`, `edgesFocusable` are `false`, `disableKeyboardA11y` is `true`. The cards bring their own button and keys. Give each node `handles`, or edges may not be drawn.

## 7. The panel when a task is chosen
The same panel, with other content. The Board opens `Details` over the card. Here that would cover the lines and neighbours you just asked for.

    Build the first version                      [X]
    (o) Waiting for 2 tasks
    lgtm, task 5, Build
    [Open task]  [Show terminal]

    Waits for
      Pick a database            Ready
      Board canvas layout        Not ready yet, Code review
      Orca commands              Abandoned, will never be ready
                                 [Stop waiting for task 8]
    Waiting for this
      Share with 2 or 3 people   Waiting for 2 tasks
    Steps
      | Plan          tech-lead, done
      | Do            your terminal, now
      : Check         lgtm
      : You check     you
- Title 20 px, `h2`. Then `task.now` in `text-soft` if it says more than the status. Each linked task is a button that chooses it. Direct links only, then `and 3 more before that`.
- Nothing there: `Waits for nothing.` / `Nothing waits for this.`
- Steps: a line on the left, solid up to now and dashed after it. The same language as in the drawing.
- **Links on the page.** Add: no. Deciding an order needs the content of both tasks, and Claude knows that in the terminal. Drawing lines with a mouse is slow, and a slip changes which agent starts. **Remove: yes, in one case only**, when the task before it was abandoned. The person has to decide here anyway, and it costs one click instead of finding a terminal and remembering two numbers.
- `Stop waiting for task 8` is an `<ActButton variant="outline" size="sm">`. Above it, what will happen: `Task 5 can then start right away.` or `Task 5 still waits for task 6.` No undo, because the agent may have started by then. After it, a toast without `Undo`: `Task 5 no longer waits for task 8.` If it fails, the message of the server under the button in `text-red`.

## 8. No links, no tasks, loading
**Tasks, but no links.** This is most days. A drawing of loose cards would be a worse Board, so the page shows what comes before you *inside* each task. No canvas, normal scrolling, `max-w-5xl`.

    No task waits for another                                            20 px bold
    You see how far each task is, and when it is your turn.
    gamerank
      Filter rankings without a reload     task 3        (o) Ready for you
      (*)------------(*)------------(*)------------(O)- - - - - - -( )
      Plan           Do             Check          You check       Code review
    ...
    To let a task wait, tell Claude in its terminal, or type:
    [ lgtm link 5 --after "3 | what it needs from task 3" ]  [Copy]
    Replace the words after | with your reason.
- `TaskTrack` (new) is a row `relative rounded-lg px-4 py-4 hover:bg-lift`. The title is a link to the task that covers the row. Steps are an `<ol>` with equal parts and dots of 12 px. Past: filled `bg-dim`, line solid. Now: filled `bg-text` with `ring-4 ring-secondary`, or amber or red as the alert says. Next: empty with `border-input`, line dashed. Names 13 px `dim`, now in `text-text`, your step in `font-medium`.
- In groups by project, needs you first, then by number. The panel stays on the left.
- The command uses the numbers of two real open tasks. With one task, leave this part out. `Copy` becomes `Copied` for 2 s (`role="status"`).

| State | Show |
|---|---|
| No task to show | `EmptyState` with two dashed cards and a dashed line between them. `No open tasks`, `Type /lgtm in a Claude terminal to start one. Here you will see its steps, and which task waits for which.` With chats, a link `See your 5 chats on the Board` |
| Loading | Nothing for 300 ms (`useSlow`), then `GhostCards`: three in a row, joined by dashed lines |
| lgtm is off | `Notice` and `EmptyState` as on the Board. An old drawing stays readable |
| The chosen task is gone | The choice ends. In the panel: `Task 5 is finished, and nothing waits for it any more.` |
| A task before it is not in the list | No line. In the panel `Task 3` as a link to `#/task/3` |

## 9. Text form and narrow windows
`Text` shows the same links as a list. It is the only form below 640 px, and anyone can choose it (`useKept('graph.form', 'drawing')`). The zoom control and the legend are hidden then.

    gamerank
    | Filter rankings without a reload              task 3
    | (o) Ready for you. 2 tasks wait for this.
    |   Remove old-design code                      task 5
    |   (o) Waiting for task 3, Filter rankings (not ready yet)
- One `<ol>` per project, in the order of the columns, `pl-6` per column, at most twice. Then `Not linked`. Each row is a button with `aria-expanded`. It opens part 7 in place under the row.
- **800 px (640 to 1023):** the drawing gets the full width, so two columns fit at Middle. The panel goes below it, `h-64 border-t border-faint overflow-y-auto`, in two columns: left the task and its buttons, right the links. The Board opens its panel over the canvas. Here you need both at once.
- **390 px (below 640):** the panel comes first with only its first entry, then `2 more need you` as a button, then the list. `TaskTrack` shows the bar and `Step 3 of 5: Check` instead of five names. Nothing scrolls sideways.
- `App.tsx`: `h-dvh` for the drawing, `min-h-screen` for text, no links and narrow.

## 10. Movement
It only explains what belongs together and what changed. All use `ease-settle`.

| Trigger | What moves | ms | From open-ui, and what I left out |
|---|---|---|---|
| You choose a task | It lights up at once, then the chain column by column, away from it, before and after at the same time | 150 each, 40 later per column, all done by 350 | `1487478210` Atlys: a path that reaches one stop after the other. `1785371863` Vercel: the rest goes back so one thing stands out. Left out: blur, automatic scrolling |
| You choose another, or none | The same without the delay | 100 | |
| A task gets done while you look | Its solid line is drawn over the dashed one, from start to end, once (`pathLength={1}`, `stroke-dashoffset` 1 to 0). Then the waiting card changes its words | 500 | `1843614415` Quartr: the rail fills along the chapters. `3487210426` Cursor: only one line is bright at a time |
| A task or link comes or goes | All cards fly at the same time (`data-moving` of the Board spec). Lines are hidden, then fade in | 320, lines 120 | `1336465393` Family: all cards move together, headings fade in at the new place. Left out: spring, cards on top of each other |
| `Find`, `Show all`, `Far / Middle / Close` | The view glides, as on the Board | 320, zoom 240 | `1654338123` Craft: a few fixed steps, and text you can read at each one |
| The panel changes | New content fades in, the frame stays still | 120 | `1205715542` Family: one tray whose content changes. Left out: dimmed page, change of size |
| The empty page | Nothing moves | 0 | `1119899933` Family: a dashed drawing and one line. Left out: the drawing that never stops moving |

- Nothing moves when the page opens. You open it many times a day.
- Cards fly only after 4 s without a mouse move or key, as on the Board, so a click hits what you see. Colours and words change at once.
- **Reduced motion:** every time becomes 0, also the `duration` of `zoomTo` and `setCenter`. The end picture is the same.

## 11. Keyboard and screen reader
The drawing is **one** Tab stop. With 60 cards, 60 stops would be a trap.

| Key | Does |
|---|---|
| Tab | Into the drawing: the chosen card, else the first one. Again: to the zoom control |
| Right / Left | First task that waits for this / first task this waits for. On a card without links, the next in the row |
| Up / Down | Next card above or below in the same column, across lanes |
| Enter or Space | Choose. On the chosen card: focus goes to the title in the panel (`tabIndex={-1}`). A mouse click there does nothing (`event.detail` is 0 for a key) |
| Esc | End the choice. From the panel, focus goes back to the card |
| Home, `N`, `1` `2` `3` `0` | As on the Board |

- Focus moves the view only as far as needed to show the card. Call `focus({ preventScroll: true })`, or the browser scrolls the canvas itself.
- Order in the page: header, toolbar, panel, drawing, zoom. "Do this first" comes before the drawing, because it is the main thing. Page heading `<h1 className="sr-only">Graph</h1>`. From 640 to 1023 px the panel gets `max-lg:order-last`.
- The drawing is `role="group"` with `aria-label="Tasks, and which one waits for which"`. A card is named `Build the first version, task 5, waiting for 2 tasks. Waits for: Pick a database, ready. Board canvas layout, not ready yet. 1 task waits for this.` Lines are `aria-hidden`: every link is in these names, in the panel and in `Text`.
- After a choice, one `aria-live="polite"` line: `4 tasks belong to this chain.` When a line becomes ready: `Pick a database is done. Build the first version can start.`, the second sentence only when nothing else holds it up.

## 12. Files, tests, build order
1. **`links.ts`** (new, pure): shown tasks, `isReady`, line state, tasks before and after, `held`, the "first" sort, statuses. Tests: every row of the tables in 2 and 3, a chain of 4, a loop.
2. **`TextForm.tsx`, `Panel.tsx`, `TaskTrack.tsx`** and the route `#/graph` in `App.tsx`. Now the page is complete without a drawing, and good for most days.
3. **`layout.ts`** with tests: no two cards overlap, no line crosses a card, lines of two different tasks never lie on top of each other, a change of status changes no place, 60 tasks with 90 links under 200 ms.
4. **`GraphPage.tsx`, `GraphNode.tsx`, `GraphLine.tsx`**: drawing, choice, keys.
5. `Stop waiting for task 8` with its route.
6. Movement last. Then look at it with 1, 4 and 60 tasks, at 390, 800 and 1440 px, with a Thai title, with reduced motion and with the keyboard only.

## 13. Not checked
- I ran nothing. Contrast is worked out by hand from the hex values. The 200 ms are a test to write, not a measurement.
- `after` was not in the code yet. I assumed that a waiting task keeps `state: 'ready'`, and that the scheduler starts it when the tasks before it are done.
- The code in `src/web/board/` still says `lane`, `card`, `card-loud` and `shadow-lifted` where the Board spec says `well`, `raised`, `lift` and `shadow-float`. This spec uses the names of the Board spec.
- From open-ui I looked at eight frames each of the six recordings above with the name Family, Quartr, Cursor or Craft. Quartr's guide says the fill goes from left to right, but the frames show a rail that fills downwards. Of Atlys and Vercel I know only the guide and one still picture, which does not show the movement. Times are mine or the Board's: the guides give none.
