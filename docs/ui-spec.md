# UI spec: review page, all work, comparing designs

For one person who runs 2 to 3 projects alone. Each screen answers one question. Home: **what needs me now?** Review: **can I say yes to this?** Compare: **which one, or is the change right?**

- Since 28 December 2026 the look is that of Orca, by the wish of the user, and no longer Quiet A. The colours, the type and the sizes are in `theme.css`.
- The look (Quiet A) stays. Amber and red only when the person has something to do. Tailwind steps and tokens from `theme.css`.
- "Narrow" means a narrow Orca pane beside a terminal, because the server only answers on this computer. Mouse, hover and keyboard still count at 390 px.
- Not checked: I ran nothing. This comes from the code and the six pictures. Contrast is worked out from the hex values in `theme.css`.

## 1. The pages as they are
Ordered by how much load each fix removes. Files are under `src/web/`.

### 1.1 No alarm while it is not your turn
**Now:** while lgtm still checks, `tour-phone.png` shows "Claim only, no proof" in amber five times, "No checks", and five "Looked at it" buttons. All of it is untrue or too early.
- `const calm = !review.yourTurn && !review.canRetry`. When `calm`, `VerdictText` always uses `text-soft` and "Looked at it" is hidden.
- When `calm && review.run === null`: no Scan and Quick tour tabs, but a plain list of the decisions under `Not checked yet. You don't need to do anything now.`
- Checks fold when `review.run === null`: title `Checks have not run yet`, without the text about the project file.
- Files: `review/ReviewPage.tsx`, `Verdict.tsx`, `More.tsx`, `Checks.tsx`

### 1.2 The approve bar shows rows, not long buttons
**Now:** two equal buttons, one 780 px wide. "4 low and medium-risk parts" hides its names in a hover title. With 1 or 2 decisions left the bar prints their full, long text. The bar starts 24 px left of the page content.

    Looked at 2 of 5 decisions                             [Show approvals]     (some not looked at)

    You looked at everything.                                                   (all looked at, or opened)
    4 lower-risk parts   Show names                        [Looks right]
    High risk  Slug and Genre race: constraint mapping...  [Looks right]
    After the last yes: Code review starts.
- Row `flex items-center gap-4 py-2`, list `divide-y divide-faint max-h-[40dvh] overflow-y-auto`, name `min-w-0 flex-1 line-clamp-2 break-words`, `High risk` in `font-medium text-amber`.
- Button `h-10 min-w-28`, `aria-label="Looks right: <part name>"`. The first open row is `default`, the others `outline`.
- `Show names` is a `<details>` in the row. A task without parts has one row, `The whole task`.
- **Approved rows stay in place.** The button becomes the text `Approved` (`min-w-28 text-center text-soft`). If rows moved up, a double click on the first button would approve the high-risk part.
- After a yes, focus goes to that row's text (`tabIndex={-1}`), never to the next `Looks right`.
- No proof, in `text-amber`: `No proof for 2 decisions. Your yes is saved as "approved without evidence".`
- Comments waiting: `1 comment not sent yet. Send it, or remove it to approve.` with `Ask for this change` / `Ask for these changes`.
- Drop `NAMED` and "Already approved: ...". Move `px-6` from the `<section>` to the inner `max-w-6xl` div.
- File: `review/Decide.tsx`

### 1.3 Comment boxes stay closed, and never lose text
**Now:** Quick tour shows 5 empty boxes and 5 dead "Save comment" buttons. Worse, unsaved text is lost without a word when you go to the next decision or switch layout.
- Closed by default: `<Button variant="ghost" size="sm">Ask for a change</Button>`. It opens the box and puts the cursor in it. Label `What should change?`, no placeholder, buttons `Save comment` and `Cancel`.
- Keep the text with ``useKept(`draft.${review.id}.${decision ?? 'task'}`, '')``. Clear it after a save or `Cancel`. A box with kept text starts open.
- While a draft exists, the approve bar adds `You have a comment that is not saved.`
- Quick tour becomes one column: `Looked at it` and `Ask for a change` side by side under the proof.
- Files: `review/Comments.tsx`, `Tour.tsx`, `Scan.tsx`, `Decide.tsx`

### 1.4 Long decisions
**Now:** a 6-line decision shows in the list and again as a 4-line bold heading. Three decisions fill the list on screen.
- List: `line-clamp-2`. The full text is in the article beside it.
- Article heading: up to 90 characters `text-xl leading-snug font-medium`. Longer: `text-base leading-relaxed font-normal max-w-[65ch]`, because long bold text is hard to read.
- At the source: the `/lgtm` instruction asks for a first line of at most 70 characters, then the details on the next lines. The first line is the heading and list text, the rest is `text-soft whitespace-pre-line`. No new field. Decisions without a line break follow the two rules above.
- Files: `review/Scan.tsx`, `Tour.tsx`, the `/lgtm` instruction

### 1.5 Say "proven" once, and show proof short first
**Now:** "Proven by lgtm" is on every row, again in the article, then "passed when lgtm ran it" after each test. Full-page pictures have `max-h-96`, so a page 9,000 px tall shows as a strip about 60 px wide.
- Under `What you decided`, in `text-[13px] text-soft`: `All 5 proven by lgtm` or `3 of 5 proven by lgtm`. A row shows its verdict only when it is not `proven`.
- Looked at: `✓` before the text, `text-soft`, plus `sr-only` `Looked at. `. Drop ", looked at".
- Passed tests: `lgtm ran 2 tests for this. Both passed.` (`1 test ... It passed.`, `3 tests ... All passed.`), names in a closed `<details>` `Show the tests`. Failed or missing tests are always open.
- Pictures show the top of the page: `aspect-[4/3] w-full max-w-md rounded-md border border-line object-cover object-top`. Desktop first, with a link `Phone picture` until part 3 is there.
- Files: `review/Scan.tsx`, `Tour.tsx`, `Proof.tsx`, `words.ts`

### 1.6 After your yes, say what is next
**Now:** the bar disappears. Nothing says it worked, and you go home to look for the next thing.
- The bar stays with one line, `role="status"`: `Approved. Code review starts next.` / `Approved. Ready for you to merge.` / `Sent. Your terminal makes the changes.`
- Right: `Next: <title of the next task that needs you>` (`outline`, link), or `Nothing else needs you.` with a link `All work`.
- Browser tab title: `2 need you, lgtm`, or `lgtm` when nothing does. So you can stop looking at the page.
- Files: `review/Decide.tsx`, `App.tsx` (passes `tasks` down)

### 1.7 "in Orca" gets a button
**Now:** "Question for you in Orca", "asks for a permission in Orca" and "Stopped at" name a place but don't take you there.
- `Show terminal` (`outline`, `size="sm"`) beside the status line in these three cases. Same call as in part 2.
- The stop bar says `Try again starts this step over.` with `Try again`. The `lgtm retry` text shows only when the terminal is closed.
- Files: `review/ReviewPage.tsx`, `Decide.tsx`

### 1.8 Choosing a decision takes you to it
**Now:** in a narrow pane the article is below the whole list, so a click seems to do nothing. After "Looked at it, next one" the focus stays on a button that is now about another decision.
- On a choice and on next: focus the article's `<h2 tabIndex={-1} className="scroll-mt-6 outline-none">` and scroll to it, `block: 'start'` below `lg`, `'nearest'` from `lg`. No smooth scrolling.
- From `lg` the list stays in view: `lg:sticky lg:top-6 lg:self-start lg:max-h-[calc(100dvh-12rem)] lg:overflow-y-auto`.
- Order in the article: heading, proof, `Looked at it, next one` + `Ask for a change`, saved comments.
- Up and Down move through the list while focus is in it. No single-key shortcut for "looked at" or "looks right": a slip there costs more than a Tab.
- File: `review/Scan.tsx`

### 1.9 Loading, errors, empty
**Now:** when lgtm is off, home shows a red error and "Loading" for ever. The review page shows the error twice, and keeps it after lgtm is back until you click into the window.

| State | Show |
|---|---|
| Loading | Nothing for 300 ms, then three `h-20 rounded-md bg-panel motion-safe:animate-pulse` blocks and an `sr-only` `Loading` |
| lgtm is off, nothing loaded | Only `lgtm is not running. Start it with "npm start" in the lgtm folder. This page connects again by itself.` |
| lgtm is off, old data | The same, plus `You see how it was at 02:45.` Buttons that send something are off |
| Back again | The error goes away and the open task loads again |
| Task does not exist | `Task 9 does not exist.` and a link `All work` |
| No decisions | `No decisions were written down for this task. Look at the code and the checks below.` |

- Files: `App.tsx`, `api.ts`, `TaskList.tsx`, `review/ReviewPage.tsx` (no message of its own when `App` shows one)

### 1.10 Narrow width
- `p-6` and `p-5` become `p-4 sm:p-6` on `<main>`, header, bar and articles. Text gains 24 px at 390.
- Home: the project goes on its own line below `sm`, so "ranking-site, task 1" does not break in the middle.
- Files: `App.tsx`, `TaskList.tsx`, `review/*.tsx`

### 1.11 Contrast and focus
- Red on a chosen list row (`text-red` on `bg-secondary`, 13 px) is 4.3:1, below the needed 4.5:1. Use `bg-panel` with `border-primary`: 5.5:1.
- `<summary>` everywhere: add `rounded-md focus-visible:outline-2 focus-visible:outline-ring`.
- The sticky bar can cover what has focus: add `scroll-pb-48` to `html` in `theme.css`.
- A disabled button loses focus. While busy, use `aria-disabled` and ignore clicks.
- `Changes.tsx` has two hex colours. Move the same values to `theme.css` as `--color-added` and `--color-removed`.

### 1.12 Head and history
- One line under the title: `ranking-site, task 1`, then the status with `role="status"`.
- History shows only a clock time. Add the date when it is not today: `24 Dec, 14:05`.
- Files: `review/ReviewPage.tsx`, `More.tsx`

## 2. All work in Orca, on the home page
**One list, not two.** No separate section with that title, because two lists are two places to check. Tasks and sessions share the same groups. The header link `All tasks` becomes `All work`.

### Never twice
1. A session of an open lgtm task has no row. The task row stands for it and gets a `Show terminal` button. This includes agents that lgtm starts itself.
2. If such a session waits for you and the task does not say so, the task moves to `Needs you` with `Your terminal waits for you in Orca`.
3. An ended task also hides its sessions, unless one works or waits for you now.
4. One project has one name. When a session's folder belongs to an lgtm project, use lgtm's name.

### Groups, in this order
| Group | What | Order | Limit |
|---|---|---|---|
| `Needs you` | Tasks in red or amber, sessions that wait for you | Red first, then longest wait | None |
| `Finished, not looked at yet` | Sessions that finished in the last 24 hours | Newest first | 5, then `Show 3 more` |
| `Working` | Tasks and sessions at work | Newest first | 6, then `Show 2 more` |
| `Older, 11` | Idle sessions, finished over 24 hours ago, ended tasks | By project (last used first), then newest | Closed `<details>` |

- When nothing needs you, the first line is `Nothing needs you right now.` (`text-xl font-medium`). That is the best news this page has.
- Older with unread ones: `Older, 11, of which 3 not looked at yet`. So nothing is lost after a weekend.
- "Finished" is not amber. It is news, not a problem.
- Target: today's 14 sessions fit at 1440 × 900 without scrolling.

### A row
Tasks keep their card and open a page. Sessions are flat rows (`rounded-md px-4 py-3 hover:bg-panel`) and open a terminal.

    Fix the import of old scores   gamerank                    12 min  [v]
    Waits for you: Should I also delete the old table?
- Line 1: title `font-medium truncate`, project `text-soft`, time `text-[13px] text-soft tabular-nums` on the right, then the open button.
- Line 2, `line-clamp-1 text-soft`:
  - Waits for you: `Waits for you:` in `text-amber`, then the **last** line the agent wrote, because the question is usually at the end
  - Working: `You asked:` and the last thing you asked
  - Finished or idle: the **first** line of the last thing the agent said
  - Terminal closed: `Terminal closed.` first, then the same text
- Clean the text: no Markdown marks, one line, secrets hidden as elsewhere in lgtm. No title: use the last thing you asked, else the workspace name.
- Time: `now`, `12 min`, `3 h`, `2 days`, in `<time>` with the full date as `title`.
- Hidden behind the open button (`ghost`, `size="icon"`, `aria-expanded`, `aria-label="Details of <title>"`), in place under the row: `You asked`, `It said` (each `max-h-40 overflow-y-auto whitespace-pre-wrap`), `Workspace`, `Branch`. Two visible rows with the same title and project also show the workspace on line 1.

### A click
- The row is a `<button>`, `title="Show this terminal in Orca"`, with the open button beside it, not inside. `aria-busy` while it runs, then `Orca shows it now.` (`role="status"`, gone after 3 s).
- Terminal closed: a click opens the details. Never offer a click that is sure to fail.
- It fails: under the row in red, `Orca could not show this terminal. Look for workspace <name> in Orca.`

### While it updates
- New text shows at once. **New order waits** while the pointer is over the list or focus is in it. The list loads every 3 s, and a row that jumps makes you open the wrong terminal.
- No movement when a row changes group. Announce only new entries in `Needs you`, once: `<title> needs you` (`aria-live="polite"`).

### States and files
- Orca does not answer: tasks still show, and above them in amber `Orca does not answer, so you only see lgtm tasks. Is Orca open?`
- Nothing at all: `No work yet. Open a terminal in Orca and start with Claude. Type /lgtm when you want proof at the end.`
- `TaskList.tsx` becomes `WorkList.tsx`, plus a new `SessionRow.tsx`.
- Later, worth it: "Done, ready for you to merge" sits among ended tasks but is still your job. Once lgtm can see if the branch was merged, keep it in `Needs you` as `Ready for you to merge`.

## 3. Comparing designs
### Two ways, not three
| Way | Good for | First when |
|---|---|---|
| `Side by side` | Choosing between different designs | Versions A, B, C |
| `Flip` | Seeing what changed, reading at full size | Before and after, and always below 768 px |

- **Leave the slider out.** Once one section is taller, everything below it moves, and the slider shows two unrelated parts of the page. Flip does the same job with a key. Build the slider only if the person misses it after using Flip.
- Remember the last way used, apart for each kind: `compare.look.before`, `compare.look.versions`.

### Open and close
- In the decision: one small picture per version (`grid grid-cols-2 sm:grid-cols-3 gap-3`, picture style from 1.5), its name under it, then `Compare before and after` or `Compare 3 versions` (`outline`).
- A small picture opens Flip on that version. The button opens the first way from the table.
- It covers the window: shadcn `Dialog`, content `inset-0 max-w-none rounded-none bg-page p-0`. The page behind keeps its scroll place and drafts.
- On open, focus goes to the picture area. Esc or `Close` closes it, and focus goes back to what opened it.

### The screen
    <decision, one line>  [Side by side | Flip]  [Desktop | Phone]   [Close]
    [A] B  C   Calm list   [Use A]    |    A [B] C   Two columns   [Use B]
    picture                           |    picture
    ← → other version   1 to 3 pick one   W width   Esc close
- Top bar `bg-header border-b border-line px-4 py-2 flex flex-wrap items-center gap-4`, decision `min-w-0 flex-1 truncate`, key line `text-[13px] text-soft px-4 py-2`.
- Choices are a shadcn `ToggleGroup`, `type="single"`, never empty.

### Side by side
- **One scroll area with two columns** (`grid grid-cols-2 items-start gap-4`). Scrolling is linked because there is only one, so no code keeps two in step. Same pixels from the top, never percent.
- Column headers stay in view: `sticky top-0 bg-page`.
- **Picking the two:** each column has its own letters and it opens with A and B. Pick the letter of the other side and the two swap. The left one is your best so far. Keys only change the right one.
- Phone pictures of 3 or more versions: from `xl`, show all next to each other (`grid-cols-3` to `grid-cols-5`), so there is nothing to pick.
- Desktop pictures are about half size here, too small to read. A click on one opens it in Flip at the same place.

### Flip
- One picture at real size (`max-w-full h-auto`), centred. One row of letters above it (`Before`, `After` for two), always in the same place.
- **What stays:** scroll place, left edge, scale, top bar. All pictures share one grid cell (`[grid-area:1/1]`), as tall as the tallest, and only `visibility` changes. A shorter page ends with `This version ends here.` in `text-soft`.
- Load and decode all pictures of the chosen width first. The change is instant: a fade hides the small differences you are looking for.

### Width and keys
- `Desktop` / `Phone`, remembered. Starts with `Desktop`, or `Phone` when the window is below 768 px. On a switch the version stays, and the scroll place stays by share of the page (40% down stays 40% down).
- Keys work only while the picture area has focus, so never while you type. Up, Down, Space and Page Down scroll as always.
- `←` `→`: previous or next version, goes round. `1` to `5`: that version. Side by side: both change the right picture. `W`: width. `Esc`: close.
- Ignore `event.repeat`, or a held key makes the screen flash. Announce the new version (`aria-live="polite"`: `B, Two columns`).

### Use this one
- The label names the version: `Use A`, `Use B`. `default` in Flip, `outline` in Side by side. Only while `review.yourTurn`.
- One click saves the comment `Use version B, "Two columns". Drop the others.`, closes the view, and opens that decision's comment box with the label `Anything to change in B?`, so "B, with the header of A" is easy. `Ask for this change` in the bar sends it.
- Another choice replaces an earlier one that was not sent. The chosen picture gets `Your pick` under it.
- **Before and after has no "Use After"**: `Looks right` does that. Before has `Keep the old one`, which saves `Undo this change. Keep the page as it was before.`

### Other cases
| Case | Show |
|---|---|
| Loading | A `bg-panel` block in the picture's real shape, `Loading picture` |
| Picture missing | `No phone picture of B.` and lgtm's note why. The other versions still work |
| New page | No compare button. `This page is new, so there is no before.` |
| Code changed since | In amber: `The code changed after these pictures were taken.` |
| Reduced motion | Only the 150 ms fade of the window to turn off: `motion-reduce:animate-none` |
| Below 768 px | Only Flip. Top bar in two rows, letters `h-10`, `Use B` full width at the bottom |

### What the server must send
- Per decision: `compare: { kind: 'before' | 'versions', versions: { key, name, pictures: { phone, desktop } }[] }`. Each picture has `file`, `width`, `height`, so the page doesn't jump.
- Take before and after with the same data. Otherwise you compare the data and not the design.
- Files: new `review/Compare.tsx`, and `Proof.tsx` for the small pictures. Add with `npx shadcn@latest add dialog toggle-group`.

## 4. Taken from open-ui
Behaviour only. I worked from summaries of the DESIGN.md guides, not the recordings. They give no exact timings, and I found no guide for comparing two pictures.
- `1441847359` Lampa, image toggle: two pictures in one place under a fixed control (Flip). Left out: cross-fade, springy pill.
- `1903973058` Quartr, expand on click: details open under the row, and the bottom bar stays while its button changes (1.2, part 2). Left out: bounce, spinner.
- `1548189896` Google, state change: one fixed point while the state changes, "done" said once (1.2, 1.6). Left out: growing check mark.

## 5. Build order
1.1 to 1.3 first (untrue alarms, wrong approvals, lost text), then 1.4 to 1.8, part 2, part 3 (Flip, `Use B`, then Side by side), and 1.9 to 1.12 last.
