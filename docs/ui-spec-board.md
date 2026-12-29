# UI spec: the Board, and the shell that all pages share

> Since 29 December 2026 the board opens by **Importance**, a bento of tiles that is described in the README. It took the place of **Overall**, which this spec still drew. Project and Team are as below.

For one person who runs 2 or 3 projects alone. The Board answers **what needs me now?** and leads to one action: open the review, or show the terminal.

- Paths are under `src/web/`. **(new)** means it does not exist yet. All other names are in the code today.
- Sizes are screen pixels unless it says "board units". One board unit is one pixel at zoom 1.
- Codes such as `1336465393` are recordings in open-ui. Part 6 says what came from each.

## 1. Why today's page looks like a skeleton
| Today (`home.png`, `WorkList.tsx`) | Fix |
|---|---|
| Two text sizes, 15 and 13 px. Group names, project names and details are all the same `text-soft` | Four sizes with one job each: 20, 17, 15, 13. A third grey, `dim`, for times and names |
| `panel` on `page` is 1.13:1, and chats have no surface at all. Nothing looks like an object | Three steps of depth: a sunken lane, a raised card, a floating layer with a shadow |
| One 848 px column. A third of a 1440 × 900 window is empty | The whole window: a 320 px panel, and a canvas that fills the rest |
| A task and a dead chat weigh the same | Live work is a 188 px card, older work an 86 px card. Two older cards are as tall as one live card |
| The header has a word and nothing else | Navigation with icons, a count of what needs you, and a toolbar |
| No icons. The arrow is the text character `▾` | One icon set, `lucide-react`, 16 px, always next to words |
| Nothing shows progress | A step track on every task card |
| Hover changes a shade you hardly see, and nothing moves. Rows change place without a word | Cards lift on hover, open in place, and fly to their new group |

Spacing uses 4, 8, 12, 16, 20 and 40. Inside a card 8, between cards 16, between lanes 40. Things that belong together stay close, groups stand apart.

## 2. The shell, then the board
### 2.1 New tokens in `theme.css`
```css
--color-well: #1c1e23;    /* lane: darker than the page, so cards rise from it */
--color-raised: #2e3139;  /* live card, from Quiet A */
--color-quiet: #282b32;   /* older card, from Quiet A */
--color-lift: #343842;    /* hover and open. Red text stays readable, on `secondary` it does not */
--color-dim: #a9aebb;     /* third text grey, from Quiet A: times, places, counts */
--color-note: #3b3c2c;    /* sticky note */
--color-note-line: #6b6c48;
--color-popover: #2e3139; /* the name shadcn/ui uses */
--color-popover-foreground: #f3f4f6;
--shadow-card: inset 0 1px 0 rgb(255 255 255 / .04), 0 1px 2px rgb(0 0 0 / .3), 0 4px 12px rgb(0 0 0 / .18);
--shadow-float: inset 0 1px 0 rgb(255 255 255 / .05), 0 8px 16px rgb(0 0 0 / .3), 0 20px 48px rgb(0 0 0 / .4);
--ease-settle: cubic-bezier(.2, .8, .2, 1);
```
Contrast, worked out from the hex values (text needs 4.5, a border that carries meaning needs 3):

| | on `raised` | on `lift` | on `quiet` | on `note` |
|---|---|---|---|---|
| `dim` | 5.9 | 5.3 | 6.4 | 5.1 |
| `red` | 5.2 | 4.7 | not used | 4.5, too close: a note never has red text |
| `amber` | 7.4 | 6.7 | not used | not used |

The note is a muted olive, not the bright yellow of the first mock-up. On a dark board that yellow would be louder than the one amber card you must see.

### 2.2 Type
| Role | Classes |
|---|---|
| Panel heading, title at Close and in the details | `text-[20px] leading-[26px] font-bold` |
| Card title, lane name | `text-[17px] leading-[23px] font-medium`, lane name `font-bold` |
| Text, buttons, navigation, title of an older card | `text-[15px] leading-[21px]` |
| Status, time, place, count | `text-[13px] leading-[18px]`, numbers with `tabular-nums` |

### 2.3 Shared pieces, for Board, Graph and Teams
All **(new)**, in `shell/`. Add with `npm install lucide-react` and `npx shadcn@latest add popover tooltip`. Don't add `sonner`: it writes its own `<style>` into the page, and the page's security rules block that.

| Piece | What it is |
|---|---|
| `AppHeader` | Wordmark and navigation, with the count of what needs you |
| `PageToolbar` | A 48 px bar under the header. Left: how you look at the page. Right: what you can do |
| `Notice` | A full-width line under the header, `tone="red"` or `"amber"` |
| `EmptyState`, `GhostCards` | Faint shapes of the real content, one heading, one sentence, at most one button. `GhostCards` are the shapes alone, for loading |
| `Toasts`, `useToast()` | One message at a time, with an optional `Undo`. Built on `Toast` from `radix-ui`, already installed |
| `StatusMark`, `Count` | Icon and words of a status in its colour. A number in a pill that shows when it changes |
| `StepTrack` | The steps of a task as a bar, `size="bar"` or `"named"` |
| `Details` | The card that opens in place (3.5) |

### 2.4 Header, 56 px
`flex h-14 shrink-0 items-stretch gap-8 border-b border-faint bg-header px-4`

    lgtm    [#] Board 2    [=] List    [o-o] Graph    [oo] Teams
            ==========
- Wordmark `text-[22px] font-bold text-wordmark`, link to `#/`.
- Addresses: `#/` Board, `#/list` List, `#/graph`, `#/teams`, `#/task/3` as today. Show Graph and Teams only once they exist. The link `All work` in `App.tsx` goes away, in `ReviewPage.tsx` it becomes `Board`.
- Item: `relative flex items-center gap-2 px-3 text-soft hover:text-text`. Icons `LayoutGrid`, `List`, `Waypoints`, `Users`.
- Current page: `aria-current="page"`, `font-bold text-text`, and a 3 px `bg-text` bar on the bottom line. Hover: a 1 px bar in `soft`. The user prefers the bar to the boxed button in Quiet A. Stack a hidden bold copy of the label in the same grid cell, so bold text doesn't move its neighbours.
- `Count` sits after `Board` on every page, also in a review: `h-5 min-w-5 rounded-full px-1.5 text-[13px] font-bold bg-amber text-primary-foreground`, `bg-red` when something is red, gone at 0. Hidden text: `2 need you`.

### 2.5 The Board page at 1440 × 900
    +--------------------------------------------------------------------------+
    | lgtm   Board 1   List   Graph   Teams                                 56 |
    +--------------------------------------------------------------------------+
    | Group by [Importance|Project|Team]          Undo  Put 2 cards back  Note |48
    +--------------+-----------------------------------------------------------+
    | Needs you  1 |  +- ranking-site  1 needs you -+ +- gamerank  3 older ---+|
    | +----------+ |  | +---------+                 | | +--------+ +--------+ ||
    | | Ready    | |  | | task    |                 | | | chat   | | chat   | ||
    | | Slice 5b | |  | |         |                 | | +--------+ +--------+ ||
    | | [Open]   | |  | +---------+                 | | | chat   |            ||
    | +----------+ |  +-----------------------------+ +-----------------------+|
    |              |                                                           |
    | 0 at work    |                    [Far|Middle|Close] [Show all]          |
    +--------------+-----------------------------------------------------------+
         320                              1120 × 796
- Page: `flex h-dvh flex-col overflow-hidden`. Below it `flex min-h-0 flex-1`, with the panel and `<main className="relative min-w-0 flex-1">`.
- Canvas `bg-page` with `<Background gap={24} size={1} color="var(--color-faint)" />`. Import `@xyflow/react/dist/base.css` and set `--xy-background-color: transparent`, or it paints the canvas `#141414`.

### 2.6 Changes in `board/cards.ts`
```ts
ZOOM = { far: 0.5, middle: 1, close: 1.6 }     // far was 0.55
levelAt: far below 0.75, close from 1.3        // was 0.7
CARD = { width: 320, height: 188 }             // stays
OLD = { width: 320, height: 86 }               // new. 86 + 16 + 86 = 188
PAD = 16; HEAD = 52; GAP = 16; LANE_GAP = 40   // were 20, 60
OLDER_HEAD = 48                                // new, the line between live and older work
```
- **A lane** is its head, the live cards in a grid, `OLDER_HEAD`, then the older cards in a grid with the same columns. A lane with only older cards has no `OLDER_HEAD`. Export `sizeOf(card)`: `OLD` when `card.group === 'older'`, else `CARD`.
- **Columns** come from live cards plus at most `OLDER_SHOWN` older ones. So `Show 4 more` only adds rows, and no card changes column.
- **Row width** is 1080 for up to 24 cards (hidden ones count) with at most 3 columns, and 2088 above that. It goes back to 1080 below 16, so it doesn't jump on the edge. 1080 is one screen at Middle, 2088 is one screen at Far.
- **Lane note:** `1 needs you`, else `2 at work`, else `1 finished`, else `5 older`. Today it says `Quiet` even with finished work in it. `cards.test.ts` line 43 expects `Quiet`.
- `Card` gets `short` **(new)** for Far: `Waits for you in Orca` becomes `Waits for you`, `Finished, not looked at yet` becomes `Finished`. All others stay. A card you moved is never folded away. `lanesOf` needs the moved keys for that.
- **What fits at 1440 × 900.** Today, 1 task and 7 older chats, say in four projects: two rows of lanes, about 1080 × 560, all at Middle. The screen looks used, not empty. A day with 60 live cards in 7 projects: 4 lanes with 36 cards at Far, the rest is one scroll away. What needs you is always in the panel.

## 3. The card
### 3.1 Drawn in screen pixels
Text inside a zoomed canvas shrinks with it: 15 px at Far would be 7.5 px. So `AtLevel` **(new, `board/`)** draws the inside at its real size for that level and scales it back:
```tsx
const z = ZOOM[level];
<div style={{ width: size.width * z, height: size.height * z, transform: `scale(${1 / z})`, transformOrigin: '0 0' }}>
```
You write normal classes, text is sharp at all three steps, and the card keeps its size on the board. Border, corners and shadow are inside `AtLevel` too. Lane heads and notes use it as well.

| | Far | Middle | Close |
|---|---|---|---|
| Live card | 160 × 94 | 320 × 188 | 512 × 301 |
| Older card | 160 × 43 | 320 × 86 | 512 × 138 |
| Lane head | 26 high | 52 | 83 |
| Note | 130 × 85 | 260 × 170 | 416 × 272 |

Frame: `<article className="group relative size-full rounded-lg border border-faint bg-raised shadow-card">`. The title is a `<button>` with `after:absolute after:inset-0`, so the whole card is one target. Other buttons in the card get `relative z-10 nodrag`.

### 3.2 A task
Far, `px-2.5 py-2`. Status is `card.short`, title `text-[13px] leading-[17px] font-medium line-clamp-3`, the track 3 px high:

    +----------------------+
    | (o) Ready for you    |
    | Slice 5b: the 5a     |
    | follow-ups           |
    | ■■■■ ■■■■ ▬▬▬▬ ---- |
    +----------------------+
Middle, `p-4`. Title 2 lines, `card.about` 2 lines in `soft`, the track 4 px high at the bottom:

    +------------------------------------------+
    | (o) Ready for you                  6 min |
    | Slice 5b: the 5a follow-ups              |
    | 4 of 6 decisions proven                  |
    |                                          |
    | ■■■■■■■■ ■■■■■■■■ ■■■■■■■■ ▬▬▬▬▬▬▬▬ ---- |
    | Step 4 of 5                 shop, task 3 |
    +------------------------------------------+
Close, `p-5`. Title 20 px on 2 lines, `about` 3 lines, steps with names, buttons `h-9`:

    +----------------------------------------------------------+
    | (o) Ready for you                                  6 min |
    | Slice 5b: the 5a follow-ups                              |
    | 4 of 6 decisions proven                                  |
    | shop, task 3, Build                                      |
    | ■■■■■■■■ ■■■■■■■■ ■■■■■■■■ ▬▬▬▬▬▬▬▬▬ -------------      |
    | Plan     Do       Check    You check  Code review        |
    | [eye Open review] [>_ Show terminal]  Heard from 2 min ago |
    +----------------------------------------------------------+
- Time: `<Time at={item.at} now={now} />` from `SessionRow.tsx`, in `dim`. Its class is fixed to `text-soft` today, so let it take a class.
- Place: the lane already says part of it. Project view `task 3`, Team `shop, task 3`.
- `StepTrack` reads `task.steps`. Past `bg-dim`, now `bg-text` and 6 px high, next `bg-line`. `role="img"`, `aria-label="Step 4 of 5, You check"`. More than 6 steps at Close: only the name of the step it is on.
- Right of the buttons, one line: `Heard from 2 min ago` when `task.heardAt` is set (`Heard from just now` below a minute), else `4 of 6 decisions proven` when `task.proven` is set and `about` doesn't say it already.

### 3.3 A chat
Far has status and title as above, without a track. Middle and Close:

    +------------------------------------------+
    | (?) Waits for you                  6 min |
    | Filter the ranking by Genre              |
    | Should I also delete the old table?      |
    | feature/genre                       shop |
    +------------------------------------------+
    +----------------------------------------------------------+
    | (?) Waits for you                                  6 min |
    | Filter the ranking by Genre                              |
    | shop, feature/genre                                      |
    | You asked  Let people filter the list by Genre, and ...  |
    | It said    The filter works. Should I also delete the    |
    |            old table?                                    |
    | [>_ Show terminal]                                       |
    +----------------------------------------------------------+
- Middle: `about` gets 3 lines, because there is no track. Bottom left `session.branch`, else `session.workspace`, with `truncate`.
- Close: `You asked` and `It said` in `dim`, 2 lines each, cleaned with `lines` from `work.ts` (export it). While it waits for you, `It said` shows the last 2 lines, because the question is at the end. Terminal closed (`!session.open`): no button, but `Its terminal is closed.` in `dim`.
- **Outside your projects:** icon `Lock`, title `A chat outside your projects`, below it `lgtm doesn't show what it is about.` `Show terminal` still works. No branch and no texts.
- **Older card at Middle**, `px-4 py-2.5 bg-quiet`: line 1 title 15 px `truncate` and the time, lines 2 and 3 `about` in 13 px `dim`. At Far: title, then the time. At Close: also project and branch. An older task looks the same and has no track.

### 3.4 States
| State | Look | Icon |
|---|---|---|
| Needs you, amber | `border-2 border-amber`, status `text-amber font-medium`, title `font-bold` | `Eye` ready, `MessageSquare` waits in Orca, `GitMerge` ready to merge |
| Needs you, red | The same in `red` | `OctagonAlert` stopped, `Unplug` gone silent |
| Working, code review | `raised`, status in `soft` | `CircleDot`. It doesn't spin: `Heard from` says more |
| Waiting | `raised`, title in `soft`, status in `dim` | `Clock` |
| Finished, not looked at yet | `raised`, title `font-bold text-text`. News, so no colour | `CircleCheck` |
| Older | `OLD` size, `quiet`, no shadow, title in `soft`. Its status shows only when it says something: `Done`, `Abandoned`, `Stopped halfway`, `Finished, not looked at yet`. `Looked at` is hidden text, because the lane says `older` once | none, `CirclePause` for halfway |
| Hover | `bg-lift border-line` | |
| Focus | `outline-2 outline-offset-2 outline-ring`, for keyboard only | |
| Selected, so open | `bg-lift border-ring` while its details are open | |
| Found | `ring-4 ring-ring`, until the next click or key | |
| Dragged | `shadow-float`, 2% larger, on top. Its lane shows a dashed empty place | |

Amber and red keep their border in every state, so a selected card still says it needs you.

### 3.5 Click: the card opens in place
A click opens `Details` over the card, at any zoom. It doesn't jump to Orca at once: a click on a map must not pull another window to the front. What needs you has a one-click button in the panel.
- `Popover` anchored on the card: `side="bottom" align="start"`, `sideOffset` is minus the card's height on screen, `collisionPadding={16}`. `w-[512px] max-w-[calc(100vw-2rem)] max-h-[min(32rem,70dvh)] overflow-y-auto rounded-xl bg-popover border border-line shadow-float p-5`.
- Inside: the Close card, with the full `task.now`, or the full `asked` and `said` as in `SessionRow` (`max-h-40` each) and workspace and branch. A `Move` button (ghost) and `Close` (`X`) at the top right.
- Buttons, a pair of the same size with icon and word. The first is `default`, the second `outline`:

| Card | First | Second |
|---|---|---|
| Ready for you | `Open review` | `Show terminal` |
| Waits for you in Orca | `Show terminal` | `Open task` |
| Stopped, gone silent, ready to merge, all other tasks | `Open task` | `Show terminal` |
| Chat | `Show terminal` | none |
- `Show terminal` for a task only when `task.open && session?.open`, as today. It uses `useShow`, and its answer shows beside the button: `Orca shows it now.`
- Esc, a click beside it, moving the canvas and zooming close it. Focus goes back to the card.

## 4. Panel, lanes, notes, tools
### 4.1 Needs you
`<aside aria-label="Needs you" className="flex w-80 shrink-0 flex-col border-r border-faint bg-panel">`. The list scrolls, the last line stays.

    Needs you  2                    [<]
    +--------------------------------+
    | (?) Waits for you        6 min |
    | Filter the ranking by Genre    |
    | Should I also delete the old   |
    | table?                         |
    | shop                           |
    | [>_ Show terminal] [+ Find]    |
    +--------------------------------+
    Finished, not looked at yet
    Gamerank redesign phase 2      3 h
    ----------------------------------
    4 at work
    Each one heard from in the last 3 min
- Head `flex h-14 items-center gap-2 px-4`, heading 20 px, `Count`, then `Hide` (`PanelLeftClose`, tooltip `Hide this panel`). It is kept with `useKept('board.panel', true)`. While hidden, the toolbar starts with a button `Needs you 2`.
- Item: `rounded-lg bg-raised p-3 shadow-card`, no amber border, because the board has it already. Title and text 2 lines each. Order as in `groupWork`: red first, then the longest wait.
- Buttons `h-9 flex-1`, the first from the table in 3.5, then `Find` (`LocateFixed`, `aria-label="Find <title> on the board"`). Only the first item's button is `default`, the others are `outline`: one clear next step.
- **Up to 3 items are all open. From 4, one is open at a time**, the first to begin with. The others show status, title and time in 64 px. A click opens one and closes the other. So 6 items fit without scrolling.
- Finished: up to 5 rows (`h-10`, title and time), then `2 more on the board`. A click does the same as `Find`.
- Last line, `border-t border-faint p-4`: `4 at work` and `Each one heard from in the last 3 min`, the oldest `heardAt` of the working tasks. No `heardAt`: leave the second line out. None: `Nothing is at work.`
- **Nothing needs you:** heading `Nothing needs you`, below it `You can work on something else. This board lights up when you are needed.` No picture, no big tick: this happens many times a day.

### 4.2 Lanes
- `rounded-xl bg-well`, no border. Head `flex h-full items-center gap-2 px-4`: name, note (`dim`, `amber` or `red` when something in it needs you). At Far the name is 15 px, and the note shows only when something needs you.
- Fold button: `ghost`, `h-8`, at Far `h-6`: `Show 4 more` / `Show fewer`, `aria-expanded`. It is on the line `Older, 7`, or in the lane head when the lane has only older cards.
- Lanes can't be moved. A lane is a fact (project, team, stage), so a card dropped on another lane changes nothing but its place.

### 4.3 Moving cards
- Drag from anywhere on a card, from 4 px on. Below that it is a click. The place is saved when you let go, for this view only.
- Its slot stays as `rounded-lg border border-dashed border-line`. Nothing closes up, so nothing else moves. Dropped less than 24 px from its slot, it goes back and its place is forgotten.
- The server can only clear a whole view today. `PUT /api/board/places` must accept `x: null, y: null` for one card and delete its row **(new)**. Undo needs that too. `send` in `api.ts` needs `PUT` **(new)**.

### 4.4 Notes
- `rounded-md border border-note-line bg-note shadow-card`, `z` above cards. Top strip 28 px: a grip button (`GripVertical`, `aria-label="Move note"`) and `Remove note` (`X`), both 24 × 24. Below it a `<textarea aria-label="Note" maxLength={5000}>` without a border, `nodrag nowheel resize-none`, 15 px, at Far 13 px. Keep the same element at every level, or you lose the cursor while zooming.
- `Add note` puts it in the middle of what you see and puts the cursor in it. Placeholder `Write a note to yourself`.
- Saved 600 ms after the last key and when you leave it. Not saved: `Not saved yet. lgtm tries again.` in `soft` on the strip. Left empty: it goes away without a message. Removed with text: toast `Note removed.` with `Undo`.
- In a view where a note has no place yet, it stands right of the lanes: `x = layout.right`, one under the other, 16 apart.

### 4.5 Toolbar, zoom, undo, toast
`PageToolbar`: `flex h-12 shrink-0 items-center gap-3 border-b border-faint px-4`.
- Left: `Group by` in `dim`, then `Choice` with `Importance`, `Project`, `Team`, kept with `useLook`. The first is Importance.
- Right: `Undo` (`Undo2`, only when there is something to undo, tooltip `Undo move` or `Undo remove`, then `Ctrl+Z`), `Put 2 cards back` (`ghost`, only when cards were moved in this view, then a toast `Cards are back in their lanes.` with `Undo`), `Add note` (`StickyNote`, `outline`, `size="sm"`).
- Undo keeps the last 20 moves and removals of this visit. A move shows no toast, or you would see one all day.
- Zoom: floating, `absolute right-4 bottom-4 flex gap-2 rounded-lg border border-line bg-header p-1 shadow-float`. `Choice` with `Far`, `Middle`, `Close`, then `Show all` (`Maximize`), which fits all lanes in the window but never goes below 0.4, where titles stop being readable.
- Mouse: wheel moves, Ctrl and wheel or pinch zooms freely between 0.4 and 2, dragging empty canvas moves. `panOnScroll`, `zoomOnDoubleClick={false}`, `nodeDragThreshold={4}`, `nodesConnectable={false}`, `elementsSelectable={false}`, `nodesFocusable={false}`, `deleteKeyCode={null}`.
- `translateExtent` is the content plus 400 on each side, so you can't get lost. Leave `onlyRenderVisibleElements` off, so Ctrl+F and screen readers find every card.
- Start: content 20 px from the top and centred, at Middle when it is at most one screen, else Far. The level is kept (`board.level`). The exact place is kept while the tab is open, so you come back from a review to the same spot.
- `Toasts`: bottom centre, 16 px from the edge, `flex h-12 items-center gap-3 rounded-lg border border-line bg-header pl-4 pr-2 shadow-float`. Text, `Undo` (`ghost`, `text-primary`), `Close`. Gone after 8 s, and it waits while you point at it or focus it. A new one replaces the old one.

## 5. Other states
| State | Show |
|---|---|
| Loading | Nothing for 300 ms (`useSlow`), then two lanes with `GhostCards`: `well`, and card shapes in `raised` with two bars, `motion-safe:animate-pulse`. Hidden text `Loading` |
| Tasks are here, chats not | Wait up to 2 s, because late chats push lanes around. Then draw the tasks with `Loading chats from Orca` in the panel's last line |
| Nothing at all | `EmptyState`: heading `No work yet`, text `Open a terminal in Orca and start with Claude. Type /lgtm when you want proof at the end.` Three ghost cards behind it that fade out downwards. No button, because work starts in a terminal |
| lgtm is off, old data | `Notice` red: the text of `Offline`, then `You see how it was at 14:05.` Cards stay readable. No dragging, notes are `readOnly`, buttons use `ActButton`. Text you typed stays and is saved when lgtm is back |
| lgtm is off, nothing loaded | `EmptyState` with heading `lgtm is not running` and `Start it with "npm start" in the lgtm folder. This page connects again by itself.` |
| Orca silent, no chats yet | `Notice` amber: `Orca does not answer, so you only see lgtm tasks. Is Orca open?` |
| Orca silent, chats known | `Notice` amber: `Orca does not answer. You see the chats as they were at 14:05. Is Orca open?` Today's text is wrong here, because `useSessions` keeps the old chats |
| A place was not saved | The card goes back. Toast `Not saved. Move it again.` |

`Notice`: `flex items-center gap-2 border-b border-faint bg-panel px-4 py-2`, with an icon, `role="alert"` for red and `role="status"` for amber. Moved here from `App.tsx`.

**Narrow windows**
- **Below 1024 px, so also 800:** the panel is closed. `Needs you 2` in the toolbar opens it over the canvas (`absolute inset-y-0 left-0 z-20 shadow-float`). `Find`, Esc and a click beside it close it. Two columns of cards fit at Middle.
- **Below 640 px, so also 390:** one thing at a time. The toolbar starts with `Choice` `Needs you 2` | `Board`, and opens on `Needs you`, full width. `Group by` moves to a second row and only shows with `Board`. `Add note` is an icon with a tooltip. In the header each icon stands above its word (13 px), four items of 64 px. `Details` is as wide as the window minus 32 px. `Find` switches to `Board`.

## 6. Movement
A change moves once, then stands still. Reduced motion (`prefers-reduced-motion`): every row below changes at once, and camera moves use `duration: 0`. All use `ease-settle`.

| Trigger | What moves | ms | From, and what I left out |
|---|---|---|---|
| Other `Group by` | The same cards fly to their new lanes. Key and node id stay the same, only the position changes. New lanes fade in after 120 ms. The camera goes to the start | 320 | `1336465393`: cards keep their identity while groups appear around them. Left out: bounce, and cards starting one after another. With 60 cards that takes too long. The same flight when work changes stage, but only after 4 s without a mouse move or key (`keepLanes` until then) |
| `Far`, `Middle`, `Close` | `zoomTo` around the open or found card, else the middle. The inside of the cards fades over when the level changes | 240, fade 120 | `1654338123`: fixed steps, and content that follows at once. Left out: the dots. Words say what you get |
| Click on a card | `Details` grows from the card's rectangle (transform and opacity), and shrinks back into it | 180, back 140 | `1745417042` and `1205715542`: it opens where it was, and what you had stays behind it. Left out: blur and dimming, because the neighbours are why you are on a board |
| Item in the panel | Opens in place (`grid-template-rows` 0fr to 1fr), the other one closes | 180 | `1317709420`: a row becomes its content. Left out: the sheet from below |
| Drag | The card lifts at once (2%, shadow). On letting go it settles | 120 | `1973607389`: lift, shadow, settle. Left out: selecting first, and neighbours that make room |
| `Add note` | The note grows from the button to its place. The cursor is in it from the start, so you can type while it moves | 220 | `1926076783`: the button becomes the new thing. Left out: dragging the button |
| Hide or show the panel | It slides out while `Needs you 2` appears in the toolbar | 200 | `1847992053`: the sheet shrinks to a small pill that brings it back. Left out: dragging the edge |
| The count changes | The new number slides up 6 px and fades in, the pill takes its new width | 160 | `1439201877`: one pill that changes in place. Left out: its repeating movement. A count must stand still |
| Other choice in `Choice` | The filled part slides under the new word | 160 | `1010964595`: the marker moves, the row doesn't |
| A step is done | Its part of the track fills from left to right | 240 | `1843614415`: a rail fills step by step. Left out: a bar that moves all the time |
| `Find` | The camera moves there (at least Middle), then the ring shows and fades to 40% and back once | 320, then 400 | own |
| New card | Fades in from 96% size | 160 | own |
- An empty board doesn't move. `1119899933` and `1010964595` gave it the faint shapes of what will come, and one line. Left out: the picture that never stops.
- Flying: put `data-moving` on the canvas for the 320 ms, with `[data-moving] .react-flow__node { transition: transform 320ms var(--ease-settle) }`. Never leave it on, or dragging feels slow.
- `Choice` slides only when its parts have the same width. Add `even` **(new prop)**: `grid auto-cols-fr grid-flow-col`, and one `bg-secondary` layer moved by its index times 100%. `Compare.tsx` stays as it is.
- No sounds, no confetti, no light that blinks when something needs you. Amber on a grey board is enough.

## 7. Keyboard and screen reader
- Tab goes: header, toolbar, panel, canvas (one stop), zoom. First in the page: a hidden link `Skip to the board`.
- The canvas is `role="group" aria-label="Board"`. One card has `tabIndex={0}`, the others `-1`. Arrow keys go to the nearest card or note in that direction. Home goes to the first, `N` to the next one that needs you. The camera follows when the card is outside the view, with `focus({ preventScroll: true })`.

| Key | Does | Works when |
|---|---|---|
| Enter | Opens the card with the focus on its first button. So Enter twice opens the review | On a card |
| Esc | Closes the details, or stops a move | Always |
| Shift + arrows | Moves the card or note by 24 | On a card or on a note's grip |
| `1` `2` `3`, `0` | Far, Middle, Close, Show all | Focus is in the canvas, not in a note |
| Ctrl+Z | Undo | Not while you type, there it undoes text |
- **Moving without dragging** (WCAG 2.5.7): `Move` in the details, or a click on a note's grip. A toast says `Click a free spot to put it there. Esc stops.`
- Name of a card's button: `<title>. <status>. <project>.` Order in the page: lane head as `<h2>`, its cards, the next lane. Page heading `<h1 className="sr-only">Board</h1>`.
- `useNews` moves from `WorkList.tsx` to `App.tsx`, so `<title> needs you` is announced on every page, once. Also announced: `Grouped by team, 4 lanes`, `Moved`, `Found: <title>`.
- Every target is at least 24 × 24, also at Far. Icon-only buttons have an `aria-label` and a tooltip. `List` shows the same work as a plain list. It is the way around if a canvas doesn't work for you.

## 8. Build order
Each step can ship, and the biggest visible gain comes first. After steps 2, 6 and 8, look at three days at 1440, 800 and 390 px: today's 1 task and 7 older chats, 60 cards, and nothing at all.
1. **Tokens, type, icons, `AppHeader`, `PageToolbar`, `Notice`.** `#/list` shows today's list. Every page looks better after this.
2. **The canvas with lanes and Middle cards:** `sizeOf`, the new `layOut`, `StatusMark`, `StepTrack`, hover, start position. Zoom stays at 1 until step 6. This is the step that stops it from being a skeleton. Test in `cards.test.ts`: no overlap with live and older cards mixed, and unfolding moves no card to another column.
3. **The Needs you panel** with `Find` and `Count`.
4. **`Details` in place,** with all buttons.
5. **Flying cards** on `Group by`, and the sliding `Choice`.
6. **`AtLevel`, Far and Close,** and the zoom control.
7. **Moving, notes, undo, `Toasts`,** and the two changes to saving in 4.3. Needs `useBoard()` in `api.ts` **(new)** for `GET /api/board`.
8. **Empty, loading, offline and narrow,** then the keyboard and the other movements. Tab, Enter and focus rings belong to steps 1 to 4 already.

## 9. Left out, and not checked
**Left out:** search on the board (the panel finds what needs you, `List` works with Ctrl+F). A small map (`Show all` does that with one click). Colours for projects or teams, because colour means "you". Starting work from the board, dragging a card to change its state, redo.

**Not checked:** nothing here ran in a browser. See whether Orca's own tab sends pinch and Ctrl+wheel to the page, and whether `Popover` sits well over a card with a minus `sideOffset`. The icon names are from memory. Long Thai titles need a look at Far, because Thai needs more line height than 17 px.
