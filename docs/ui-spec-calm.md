# UI spec: calmer lgtm, agents at work, chats outside Orca, one task as a flow

For one person who runs 2 or 3 projects alone. They come back to the screen, look for five seconds, and decide. Everything here serves that look.

- Paths are under `src/web/`. **(new)** means it does not exist yet. The look (Quiet A), the font and the tokens in `theme.css` stay. **No new token.**
- This spec wins where it differs from `ui-spec.md`, `ui-spec-board.md`, `ui-spec-graph.md` and `ui-spec-teams.md`.
- Every page is judged twice: with the real day (1 task, about 7 older chats) and with a full one (60 cards).

> **Changed on 2026-12-25, after the user's review.** Agents, the flowchart and the decision tree are blocks with arrows, like a Mermaid diagram, and they show right away. Sections 5.3, 7 and 8 still describe the lists that came before. What counts now is `src/web/shell/Blocks.tsx`, `LoopShape.tsx` and their tests.

## 1. Build order
Each step ships alone. The steps that take away the most load come first.

| # | Build | Done when |
|---|---|---|
| 1 | Header: `Work`, `More`. One bar instead of two (3.1, 3.2) | Every old address still opens. No page has a second bar at 1440 px |
| 2 | Needs you panel only when something needs you (4.1) | With 0 needs, the board starts at the left edge |
| 3 | Smaller card, quiet ground (4.2, 4.3) | `cards.test.ts` passes with the new sizes, nothing is cut off at the three sizes |
| 4 | Chats outside Orca, in words (part 6) | An outside chat never shows `Show terminal` |
| 5 | Agents page: chats and helpers, all words and states (5.1 to 5.6) | The four sketches in 5.3 look right with test data |
| 6 | Agents: folding, steady order, movement. Helper count on cards, helpers in the card's details (5.5, 5.7, 5.8) | Rows never move under the mouse |
| 7 | Task page: one place to decide, empty folds gone (4.5) | One green button on the page at any time |
| 8 | Steps and path of a task (part 7) | `Do, Check failed, Do, Check passed` can be read without opening anything else |
| 9 | Decisions that hang off others (part 8) | A task without parents looks the same as after step 7 |
| 10 | List rows with one look (4.4) | Times line up in one column |
| 11 | Order, Teams, Lessons (4.6 to 4.8) | |
| 12 | Look at all pages at 390, 800 and 1440 px, by keyboard only, and with reduced motion | |

Tests that change with it: lane notes and sizes in `board/cards.test.ts`, and the cards without links in `graph/graph.test.ts`.

## 2. Five rules, for every page
1. **A surface or a border, never both.** Something with its own ground (`panel`, `raised`, `well`) has no `border-faint` and no `shadow-card`. Borders stay on fields, `outline` buttons, floating layers, and cards that need you.
2. **Say it once.** A number, a status or a place that is already on the screen is not repeated.
3. **The normal case is silent, the exception speaks.** `In Orca`, `Not used yet`, `No checks` are normal, so they are not written.
4. **One green button per screen.** All others are `outline` or `ghost`.
5. **Rare things wait.** They show on hover, on focus, or in a menu. On touch they always show: `opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100`. Never `hidden`, or the keyboard can't reach them.

| Same thing, one value | Value |
|---|---|
| Page edge | `p-4 sm:p-6` |
| Between sections | 32 (`space-y-8`). Heading to its content 8 |
| Between cards or blocks | 16 |
| Row in a list | `px-4 py-3 rounded-md hover:bg-panel`. In a side panel `px-3 py-2` |
| Corners | Row, field, button `rounded-md`. Card, block `rounded-lg`. Lane, floating layer `rounded-xl` |
| Text | 20/26, 17/23, 15/21, 13/18. Replace `text-2xl`, `text-xl`, `text-base` and `text-[14px]` in `review/`, `SessionRow.tsx`, `WorkList.tsx` and `LessonsPage.tsx` with the nearest of these |
| Section heading on a scrolling page | `text-[15px] leading-[21px] font-bold` |
| Buttons | `h-9` where you decide, `h-8` in the header and in lists |

## 3. Navigation
### 3.1 Two pages and a menu, not five pages
    lgtm   Work 2   Agents 3   More v                [Board|List|Order]   View v   Note
           ======
| Item | Holds | Why |
|---|---|---|
| `Work` | Board, List, Order (today's Graph) | Three ways to see the same work. Three menu items made you choose before you had a question |
| `Agents` **(new)** | Part 5 | Who is working right now. Show it only once step 5 is built |
| `More` | `Teams`, `Lessons` | You set these up once and visit them rarely |

- The addresses stay: `#/`, `#/list`, `#/graph`, `#/teams`, `#/lessons`, `#/task/3`. New: `#/agents`.
- `Work` opens the form you used last: `useKept('work.form', 'board')`. Below 640 px the first choice is `'list'`, because a canvas is hard to use on a phone.
- `Order` shows only while a task waits for another (`graphOf(tasks).links.length > 0`) or while you are on it. On most days it would be a page that says "nothing".
- `Work` keeps the amber or red `Count`. `Agents` has a plain number in `text-[13px] text-dim tabular-nums`, with hidden text `3 at work`. No number at 0. It is not a pill, because it doesn't ask for anything.
- `More` is a `DropdownMenu`, icon `Ellipsis` and the word. On Teams or Lessons the button shows that page's icon and name, in bold with the 3 px bar, so you see where you are. The item in the menu has `aria-current="page"`.
- On a task page `Work` has the bar.
- File: `shell/AppHeader.tsx`, `App.tsx`.

### 3.2 One bar, not two
- **Remove `PageToolbar`.** Its 48 px sat under the header on every canvas page, for buttons you press once a week. The page puts its tools into the header with `HeaderTools` **(new, `shell/`)**, a portal into `<div id="tools" className="ml-auto flex items-center gap-2 empty:hidden">`.
- Below 640 px that `div` is a second row: header `max-sm:h-auto max-sm:flex-wrap`, tools `max-sm:h-12 max-sm:w-full`. From 640 to 1023 px `View` and `Note` are icons with a tooltip.
- `Choice even label="Show work as"` with `Board`, `List`, `Order`.
- **Menu `View`** (icon `Settings2`, `ghost`, `size="sm"`), Board only. It takes over four always visible controls:

      Group by        Size
      (o) Project     ( ) Far        1
      ( ) Team        (o) Middle     2
      ( ) Overall     ( ) Close      3
      Show all        0
      Put 2 cards back               only when you moved cards
  Built with `DropdownMenuRadioGroup` and `DropdownMenuLabel`, one group under the other. The numbers are the keys, in `DropdownMenuShortcut`, `text-[13px] text-dim`. On Order it holds `Size`, `Show all` and `Show as text` (a checkbox item).
- `Note` (icon `StickyNote`, `ghost`, `aria-label="Add note"`), Board only. `Undo` stands before `View`, only when there is something to undo.
- The floating `ZoomTools` goes away. It covered cards in every picture. Wheel, pinch and the keys work as before.

## 4. Page by page: what goes, what moves
### 4.1 Needs you panel (`board/NeedsPanel.tsx`, `board/Board.tsx`)
| Now | Change | Why |
|---|---|---|
| 320 px panel that says `Nothing needs you` | Gone at 0. The header shows no count, and that is the message. One line for screen readers: `Nothing needs you` | A quarter of the window for nothing, on most days |
| Count in the heading | Remove | The header has the same number 20 px above |
| Up to 3 items open, each with two buttons | Always one open, the first (`ALL_OPEN = 1`) | One next step. The others are one click away |
| `Finished, not looked at yet` | Remove from the panel | These cards are bold on the board, and List has them as a group |
| Footer `24 at work`, `The quietest task: ...` | Remove. `Agents 3` in the header says it | Not a decision. A task that is silent for too long is red already |
| Item with `shadow-card` | `rounded-lg bg-raised p-3`, no shadow. Panel without `border-r` | Rule 1 |

- The panel comes and goes only while the mouse is not over the board (`held`), so nothing slides under a click. If you hid it yourself, the button `Needs you` with its `Count` stands first in the header tools.
- `Find` stays, only on the open item.

### 4.2 Card (`board/Card.tsx`, `board/cards.ts`)
    +------------------------------------------+
    | (o) Ready for you            task 3, 6 min |
    | Slice 5b: the 5a follow-ups              |
    | 4 of 6 decisions proven                  |
    | ■■■■■■■■ ■■■■■■■■ ■■■■■■■■ ▬▬▬▬▬▬▬▬ ---- |
    +------------------------------------------+
| Now | Change | Why |
|---|---|---|
| Bottom line: `task 39` and `Heard from 30 min ago` | The number goes to the time, `task 39, 9 h`. `Heard from` only in the details | A whole line for two small facts. The number must stay, because other cards say `Waiting for task 39` |
| Project on the card in Team and Overall | It starts the text line: `gamerank. 2 of 3 decisions proven`, name in `text-dim` | Same reason |
| `border-faint`, `shadow-card` on quiet cards | Remove both. `bg-raised` on `well` is enough | 30 frames around things that don't need you |
| Details: `card.about`, then `task.now` | Leave out `task.now` when it is `Ready for you to check` | The status above says it |
| Details: `Move` with a word beside a bare `X` | Two `IconButton`s, `Move` and `Close` | A matching pair |

- `CARD = { width: 320, height: 156 }` (was 188), `SMALL = { width: 320, height: 70 }` (was 86). 70 + 16 + 70 = 156.
- To fit: Middle `p-4 gap-1.5`, title 2 lines, a task's text 1 line, a chat's text 2 lines. Older card: text 1 line. Close `p-5`: text 2 lines, `You asked` 1 line, `It said` 2 lines. Far: title 2 lines. At Far the third title line is lost, the details have it.
- Amber and red keep `border-2`, now the only frames on the board. Dragged keeps `shadow-float`, focus its outline.

### 4.3 Ground and lanes (`board/Board.tsx`, `board/Lane.tsx`)
- Remove `<Background>` (dots), here and in `GraphPage.tsx`: decoration behind every card.
- `proOptions={{ hideAttribution: true }}`, and thank React Flow in `README.md`. It is free under the MIT licence.
- Remove the lane note (`9 need you`, `2 at work`, `5 older`). The header has the sum, and the frames show the cards. Keep it in the lane's `aria-label`: `gamerank, 9 need you`.
- Remove the line `1 older`. If older cards are folded, the line is only a button, `Show 4 older`, then `Show fewer`. If none are folded there is no line: `OLDER_HEAD = lane.canFold ? 48 : 16`.

### 4.4 List (`WorkList.tsx`, `SessionRow.tsx`)
| Now | Change | Why |
|---|---|---|
| Tasks in a frame, chats flat | All flat: the row from part 2, `space-y-0` | Two looks for one list |
| `Code review, done by code-reviewer` in red | The board's word first: `Gone silent. Code review, done by code-reviewer`. Take it from `cardsOf` | Red without a reason makes you open the task |
| `Waits for you:` under the heading `Needs you` | Only the question, in `text-soft`. The amber word stays only when it says where: part 6 | Said twice |
| `▾` on every row | `ChevronDown`, `size-4`, by rule 5, and always while open | 30 arrows that nobody presses |
| `Show terminal` on every open task | By rule 5. Always visible under `Needs you` | |
| Times end at different places | One column: `w-16 text-right`, and `w-9` for the arrow on all rows | |

### 4.5 Task page (`review/`)
| Now | Change | Why |
|---|---|---|
| Two green buttons, `Try again with this advice` and `Try again` | Both go to the bar: `Try again with this advice` (`default`), `Try again without it` (`outline`). The advice keeps only its text and `Ask again` (`ghost`). `Advice.tsx`, `Decide.tsx` | One place to decide |
| Tabs `Scan` and `Quick tour` | No tabs. A `ghost` button beside `What you decided`: `Open all`, and then `One at a time`. The same two layouts, still kept in `layout` | Tab names you had to learn |
| One decision: a list with one row beside the same title | No list. The decision takes the full width | Said twice |
| `Claim only, no proof` in the list and in the article | In the article only below `lg`, where the list is out of sight. `Scan.tsx` | Said twice |
| Article with a frame and `bg-panel/40`, chosen row with a frame | Article plain, 32 px from the list. Chosen row `border-l-2 border-text bg-panel font-medium`, the others `border-l-2 border-transparent` | A frame beside a frame |
| `Checks have not run yet`, `No checks`, `Code, 0 files` | Leave out a fold that has nothing in it. `More.tsx` | Doors to empty rooms |
| A line above every fold | Remove `border-t`. Closed folds stand 8 px apart | |
| Fold `History` | Moves into the path, part 7 | The same story, told once |

- The line under the title stays: `shop, task 4`. The rest of the approve bar stays as it is, because it guards against a wrong yes.

### 4.6 Order, today's Graph (`graph/`)
- **Remove `TaskTracks.tsx`** (the page for a day without links). It shows the steps of each task, which are on every card. Lost on purpose: all tasks with step names on one page. `Close` shows the names, and so does the task page.
- **Remove `Not linked` cards** (`SINGLE` in `layout.ts`). A task that waits for nothing says nothing about order. It is on the Board. The side panel then counts only tasks that have a link.
- **Remove every `Find` button** in `Overview.tsx`. The row is the button: it chooses the task and brings it into view. The chosen task has `Open review`.
- Remove `1 chat also needs you, on the Board`. The count in the header says so.
- `ChosenTask.tsx`: leave out `Waits for nothing.` and `Nothing waits for this.` with their headings, and the `Steps` list, which is on the task page.
- Legend without a ground, and only when two or more kinds of line are on the page.
- `#/graph` without links: heading `No task waits for another`, text `To let one wait, tell Claude in its terminal, or type:`, then the command and `Copy` as in `HowTo`. The same command moves to the end of the path in part 7, so you can still find it when `Order` is hidden.

### 4.7 Teams (`teams/`)
- Remove the heading `Teams` (hidden `h1`) and the lines `Not used yet`. Only `Used by shop`, `Not saved` and `Can't be read` stay. `TeamsPage.tsx`
- `Step 1 of 5`, then `Plan`, then the field `Step name: Plan`: remove the middle one. `StepEditor.tsx`
- The switch `Ask the adviser after two failed tries` moves into the `Team actions` menu as `DropdownMenuCheckboxItem`. When it is on, the line under the name says `Used by shop. Asks the adviser after two failed tries`.
- The plus between steps follows rule 5. `Add step after` in the editor is always there. `Loop.tsx`
- `if it fails` beside three steps: once per line, at its lowest step. `if you want changes` stays. `Loop.tsx`
- Remove `border-r`, `border-l` and `border-b` between list, loop and editor. The grounds differ already.

### 4.8 Lessons (`LessonsPage.tsx`)
- Rows without frame and shadow, 16 px apart. `Reject` follows rule 5.
- The label joins the sentence: `Avoid: run screenshot tests while two agents are at work.` with `Avoid:` in bold. Today, whoever skips the small label reads the opposite.
- Remove `Nothing proved why.` The hint about the wiki folder goes into a closed `<details>`: `Keep lessons in a wiki too`.

## 5. Agents
### 5.1 Why its own page
- **Not in Order:** that page has tasks, and most chats have none.
- **Not in a card:** 156 px can't hold 20 helpers, and with three busy chats you would open three cards one after the other.
- **Not a drawing.** Helpers form a tree that grows downwards, so a list with indents shows all of it, works on a phone, and needs no zoom. Boxes and moving lines are what made Agent Flow too much.
- The question it answers: **is it still moving, or can I do something else?** So what runs is open, and what is finished is one line.

### 5.2 What the server must send
Names are proposals. If the code already has others, keep those.

| On a chat | Meaning |
|---|---|
| `where: 'orca' \| 'terminal' \| 'editor' \| 'elsewhere'` | Where it runs |
| `folder` | To find it. Empty for a private chat |
| `private: boolean` | Today the page guesses this from empty texts. An outside chat without a title would look private by mistake |
| `step: string \| null` | The step's name when lgtm started this chat for a task |
| `helpers: { id, parent, type, text, model, startedAt, heardAt, done }[]` | `parent` is a helper's id, or null for the chat |
| `helperCount: { working, done }` | For private chats this is **all** the server sends. `helpers` is empty. Hiding it only in the page is not enough |

### 5.3 Layout
`<main className="mx-auto w-full max-w-4xl flex-1 space-y-4 p-4 sm:p-6">`, hidden `h1` `Agents`. One block per chat: `rounded-lg bg-raised p-4`, no frame.

**One helper**

    (o) Working                                          12 min   [Show terminal]
    Filter the ranking by Genre
    gamerank, feature/genre
    |  researcher   Find every place that reads the genre            4 min

**20 helpers, 2 at work**

    (o) Working                                          48 min   [Show terminal]
    Move the ranking page to the new design
    gamerank, task 3, Do
    |  coder        Build the filter bar                             9 min
    |    |  Explore   Find the old filter styles                     1 min
    |  18 helpers finished                                               v

**Three busy chats:** three blocks, one under the other. About 150 px each, so all fit at 1440 × 900 without scrolling. No columns: you would have to read in two directions.

    (?) Waits for you  6 min  ...     first, status in amber
    (o) Working       48 min  ...     then the others, the one that began first on top
    (o) Working       12 min  ...
    Ended in the last 24 hours, 5                                        v

- **Head:** row 1 `flex items-center gap-3`: `StatusMark`, then `ml-auto`, `Time`, `Show terminal` (`outline`, `h-8`). It is `default` only on the first block that waits for you. Row 2 the title, `h2`, `17/23 font-medium`, 2 lines, a link when there is a task. Row 3 `13/18 text-dim`: project, then `task 3, Do`, or the branch.
- **Helpers:** nested `<ul>`, `mt-3 border-l border-input pl-3`, one more per depth. From depth 4 on no further indent, but `started by Explore` in `text-dim` after the text.
- **A helper row** is a `<button aria-expanded>`: `flex min-h-9 w-full items-baseline gap-3 rounded-md px-2 py-1.5 text-left hover:bg-lift`. Type `font-medium shrink-0`, text `text-soft truncate`, time `ml-auto text-[13px] text-dim`. No icon, because every row would have the same one. It opens to the full text and one line: `Opus 5.6. Started at 14:05. Last sign of life 2 min ago.`
- **A task's chats are one block.** Your terminal gives the head. An agent that lgtm started for a step is its first helper: type `code-reviewer`, text `Does the step Code review`, with its own helpers under it.
- No percentage, no bar, no guess how long it still takes.

### 5.4 What is shown
- **Open:** chats that wait for you, work, or have a helper at work.
- **Folded:** `Ended in the last 24 hours, 5` (`<details>`, only when there are any). One line each: status, title, project, time.
- A helper that is done but has a helper still at work stays in its place, in `text-dim` with `Check` and `Finished`. Otherwise the tree would have a hole.
- `18 helpers finished` opens in place: by start time, 10 rows, then `Show 8 more`. Each row: `Check`, type, text, `took 3 min` (from `startedAt` to `heardAt`).
- More than 8 at work: the first 8, then `Show 5 more at work`.

### 5.5 Nothing moves while you look
Blocks and helpers keep their order (`keepOrder`), new ones come at the end. While the mouse or the focus is in the list, nothing folds, unfolds or changes place. Only words and times change. A finished helper folds 4 s after you leave.

### 5.6 Words
| State | Words | Colour |
|---|---|---|
| Chat needs you | `Waits for you` | amber |
| Works | `Working` | soft |
| Done, but helpers go on | `Waits for its helpers` | soft |
| Finished / stopped / looked at | `Finished, not looked at yet` / `Stopped halfway` / `Looked at` | text / soft / soft |
| Helper at work | only the time, `4 min`. Hidden text `at work for` | dim |
| Helper silent longer than the limit of `Gone silent` | `No sign of life for 22 min` | `text-text font-medium`. Not amber: there is nothing to press here |
| Helper not done, but its chat has ended | `Stopped without an answer`, in the fold | dim |
| Finished helpers | `1 helper finished` / `18 helpers finished` | soft |
| Private chat | `Lock`, `Private chat`, below it `It runs in your home folder, so lgtm doesn't show what it is about.` | as its state |
| Helpers of a private chat | `3 helpers, 1 at work`. One line, no types, does not open | dim |
| Nobody works | `EmptyState`: `Nobody is working`, `When Claude works in one of your projects, you see it here, with the helpers it starts.` The fold of ended chats stands below | |
| Helpers can't be read | `lgtm can't read the helpers of this chat.` | soft |
| Loading, lgtm off, Orca silent | `GhostCards`, `Notice`, as on the Board | |

`Private chat` replaces `A chat outside your projects` everywhere, because "outside" now means outside Orca.

### 5.7 On cards
The status carries the number: `Working, 2 helpers`, only while helpers work. No extra line and no icon. The card's details show the same tree (`HelperTree` **(new, `agents/`)**), at most 5 rows, then a link `See all on Agents`.

### 5.8 Phone, keyboard, movement
- **Below 640 px:** the button goes under row 3, full width. The helper's text goes under its type, 2 lines. Indent 12 px, at most twice, then `started by ...`. Nothing scrolls sideways.
- **Keyboard:** a normal page, so Tab goes through the title link, `Show terminal`, helper rows, fold. Enter or Space opens a row. When a row folds, focus goes to `18 helpers finished`, never to the top of the page.
- **Screen reader:** nested lists give the depth. Only `<title> needs you` is announced. Move `useNews` from `WorkList.tsx` to `App.tsx`, so it speaks on every page. Helpers that come and go are silent.
- **Movement:** a new row fades in (160 ms), a finished one folds (180 ms, `grid-template-rows`), both `ease-settle`. Nothing spins or pulses. The time that counts up shows that it is live. Reduced motion: everything changes at once.

## 6. Work outside Orca
**The status says where, on every page.** Cards already say `Waits for you in Orca`, so `outside Orca` fits in the same place. No new icon, no new colour. A chat that waits for you is still amber, wherever it runs.

| State | Middle, Close, List, Agents | Far |
|---|---|---|
| Waits for you | `Waits for you outside Orca` | `Waits outside Orca` |
| Working | `Working outside Orca`, `Working outside Orca, 2 helpers` | `Works outside Orca` |
| Finished, stopped, looked at | The normal words. It no longer runs anywhere | same |

- **How to find it** replaces the button `Show terminal`, in the panel, the details, the List row when open, and the Agents block. `13/18 text-soft`, by `where`:
  - terminal: `Runs in a terminal outside Orca. lgtm can't bring it to the front. Look for the window in C:\project-code\shop, branch feature/genre.`
  - editor: `Runs in an editor. lgtm can't bring it to the front. Look for the window in C:\project-code\shop, branch feature/genre.`
  - elsewhere: `Runs outside Orca. lgtm can't bring it to the front. Its folder is C:\project-code\shop.`
  - private: `Runs outside Orca. lgtm can't bring it to the front.` Never the folder.
- Beside it `Copy folder` (`outline`, `size="sm"`, icon `Copy`), then `Copied` for 2 s, or `Could not copy. Select the text instead.`
- `Actions.tsx`: a chat with `where !== 'orca'` never gets `Show terminal`. An ended one says `Its terminal is closed.` as today.
- **A task whose chat runs outside Orca** uses the same words. Three places say `in Orca` as a fixed text today: the status in `cards.ts`, `Your terminal waits for you in Orca` in `WorkList.tsx`, and `Question for you in Orca: ...` in `server/review.ts`. All three take the place from `where`.
- **List:** line 2 starts with the status from the table, then `. ` and the text. A click opens the details, as for a closed terminal. Tooltip `This chat runs outside Orca. Show where it is`.
- **Board and Agents:** same lane, same order, same size as any other chat. No lane or section for outside work: you look for a project, not for a program.
- **Texts that are no longer true:**
  - Empty board and list: `Start Claude in a project folder, in Orca or in any terminal. Type /lgtm when you want proof at the end.`
  - Orca silent, nothing loaded: `Orca does not answer, so its chats are missing here. Is Orca open?`
  - Outside chats can't be read: `lgtm can't look for chats outside Orca right now.` (`Notice`, amber)

## 7. One task as a flowchart
**It does not get a page or a tab.** It is the step line on the task page, opened up. It earns that place because it replaces the step line and the fold `History`.

### 7.1 Closed, always there
    [v] Do    [v] Check    You check    Code review                    [Show the path]
    Check failed once, so Do ran again.
- Steps as today in `Head` of `ReviewPage.tsx`, with the icon `Check` instead of the character `✓`. The step it is on is bold.
- The second line, `13/18 text-dim`, only when work went back. It covers the story in one look: `Check failed once, so Do ran again.` / `Check failed 2 times. Do ran 3 times.` / `You asked for changes once, so Do ran again.` Two reasons: both sentences.

### 7.2 Open
`aria-expanded`, `Hide the path`. In place, `lg:grid lg:grid-cols-[39rem_1fr] gap-8`, below `lg` one under the other. Closed at every visit: you come for the decision, not for the story.

    ( You decide in Orca )                       What happened
      [term]  Do               2nd run <--+      14:05  Do passed, 12 min
              Your terminal               |      14:17  Check failed, try 1 of 2
      [list]  Check          [v]       ---+               Failed: Tests
              lgtm             failed 1 of 2     14:18  Do passed, 6 min
      [you]   You check   Your turn    - -+      14:24  Check passed
              You          if you want changes   14:25  Waits for you now
      [bot]   Code review              - -+
              code-reviewer        2 tries
    ( Ready for you to merge )
    Down when it goes well. Back along the line when it fails.
- **Left, what can happen and where it is.** Right side of a step, 13 px: done = `Check` (hidden text `done`), done more than once = `2nd run`. Now = `Now, 12 min` in `text-text font-medium`, `Your turn` in amber, `Stopped` in red, `Paused until 14:05`, `Starts next`, `Abandoned here`. Still to come = nothing (hidden text `still to come`). The current step is `bg-lift`, without a frame.
- **Lines back:** solid `border-soft` when used, dashed `border-input` when not. The Order page speaks the same language: solid happened, dashed not yet.
- **Beside each step, its tries:** `2 tries`, `1 try`, after a failure `failed 1 of 2`. Your step: `if you want changes`, after one: `you asked once`. A step without a line back is tried again itself, and shows the same words without a line.
- **Right, the path it took:** an `<ol>` from the history. A start and its result are one line. `You decided`, the adviser and links between tasks keep their words. What was handed over opens in the line, as today. More than 8 lines: the last 8, above them `Show 5 earlier`. The last line is `review.now`.
- At the very end the command from 4.6, when another open task exists: `To let this task wait for another, tell Claude in its terminal, or type:`

### 7.3 Shared with Teams, and data
- Take out of `teams/Loop.tsx` into `shell/LoopShape.tsx` **(new)**: the sizes (`PITCH`, `FIRST`, `middle`), `Cap`, `WayBack`, `iconOf`, and the list with its gaps. It takes `step(i)`, `gap(i)` and `note(i)` as content. `waysBack` stays in `teams/edit.ts`.
- **Shared:** the drawing. **Only Teams:** dragging, plus, choosing, warnings, `hands_over` between steps. **Only the task:** state, counts, solid or dashed.
- Here steps are not buttons, so there is nothing new to Tab through. Each has the hidden text `Step 2 of 4. Done. Failed once. If it fails, back to Do, 2 tries.` The lines are `aria-hidden`. Nothing moves except the opening (180 ms, none with reduced motion).
- Phone: the loop as Teams shows it at 390 px, then `What happened`.
- `Review` needs **(new)**: `loop: Step[]` and `fails: Record<string, number>` from the task, and `path: { step, went: 'passed' | 'failed' | 'sent back' | 'now', from, to, tryNo }[]`, made from the events. Don't read it out of the history's sentences: a changed word would break the drawing.
- A task that never started: `No step has run yet.` in place of `What happened`.

## 8. Decisions that hang off others
**A tree does not earn a place of its own either.** Today 2 to 6 decisions hang off nothing, so a drawing would be a few loose boxes. It is the list `What you decided` on the task page, with indents when there is something to indent.

**No parents (today):** exactly the list from 4.5. No lines, no numbers, no hint that a tree could exist. Order `byNeed`.

**With parents:**

    What you decided                         [Open all]
    3 of 5 proven by lgtm
    1  Keep the filter in the link
       |  2  One link holds several genres
       |     Claim only, no proof
       |  4  An unknown genre shows all games
    3  Moderators can hide a genre
       |  5  Hidden genres leave old links
- Order is the order of asking: by number, and each answer under its question. `byNeed` would tear the tree apart. The page still opens with the decision that needs your eyes most (`byNeed` picks it), so nothing is buried.
- Nested `<ul>`, `ml-3 border-l border-input pl-3`. From depth 4 on no more indent. Below 640 px `ml-1 pl-2`, at most twice.
- Number `w-5 text-[13px] text-dim`, only in a tree. Looked at: `Check` in its place, title in `text-soft`, hidden text `Looked at. Decision 2.`
- Verdict: as now, only when it is not proven, with the words of `VERDICT` in `words.ts`. While the task doesn't need you, in `text-soft`.
- More than 8 decisions: a branch where everything is proven folds under its first decision: `3 more, all proven`. One that lacks proof never folds.
- In the article, above the title, only for one with a parent: `Follows from 1, Keep the filter in the link` (13 px, a button that goes there). At its end in `text-dim`: `Decided at 14:05`, with the date when it is not today.
- Keys: Up and Down as today, Left to the decision it follows from, Right to the first one that follows. Enter opens it. For screen readers the depth comes from the lists, plus hidden `Follows from decision 1`.
- `Open all` shows them in the same order, not indented, each with its `Follows from` line.
- `NotYet` in `ReviewPage.tsx` uses the same list without verdicts.
- `Decision` needs **(new)** `after: string | null` and `at: number | null`. Older tasks have neither: treat as no parent, and leave the time out. If a parent is missing or two point at each other, show them at the top level. The page must not hang.

## 9. Accessibility
Contrast, worked out by hand from the hex values. Text needs 4.5, lines that carry meaning need 3.

| | `page` | `panel` | `raised` | `lift` | `header` |
|---|---|---|---|---|---|
| `dim` | 7.0 | 6.2 | 5.9 | 5.3 | 7.7 |
| `soft` | 9.2 | 8.1 | 7.7 | 6.9 | 10.1 |
| `amber` | 8.8 | 7.8 | 7.4 | 6.7 | 9.7 |
| `red` | 6.2 | 5.5 | 5.2 | 4.7 | 6.8 |
| `input` (lines) | 4.0 | 3.5 | 3.3 | not used | not used |

- Every colour has its word beside it. `border-faint` and `line` never carry meaning.
- Targets are at least 24 × 24 (2.5.8), helper rows 36. `Move` in the details stays as the way without dragging (2.5.7).
- What rule 5 hides is reachable by Tab and shows on focus. It keeps its place, so nothing jumps.
- Focus: `outline-2 outline-ring` everywhere, as today. A menu gives the focus back to its button.
- `Show as text` stays as the way around the drawing on Order.

## 10. Taken away for good
Everything else moved. These four are gone, on purpose:
1. All tasks with step names on one page (`TaskTracks`). The cards show the steps.
2. `The quietest task: heard from 6 h ago`. A silent task turns red, and Agents shows each sign of life.
3. The third title line at Far. The details have the full title.
4. Dots, lane notes and shadows. They said nothing the cards don't say.

## 11. Not checked
- I ran nothing. Card heights are added up from line heights. Look at Thai titles at Far first, and at `Waits outside Orca` in 140 px.
- The picture of a stopped team (`t-stopped.png`) was empty, so that state comes from the code.
- The new fields in 5.2, 7.3 and 8 were not in the code yet. Whether the server can tell an editor from a terminal is open. If not, `elsewhere` covers both.
- The open-ui page is a catalogue without sizes. Nothing here is copied from it. The movements it inspired are in the Board spec and stay.
- There is no component map (`docs/ui-kit/`). All components named here are installed, or marked as new.
