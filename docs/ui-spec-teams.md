# UI spec: Teams

One question: **who does what, and what happens when it goes wrong?** Most visits only read the answer. Some change one step. So the loop is always in view, and everything rare is one click away.

- The look (Quiet A) stays. Amber and red only for what needs you or is wrong.
- "Reference" numbers are open-ui recordings. I took the idea, not the phone layout.
- `docs/ui-spec-board.md` comes first. This page uses its header, `PageToolbar`, `Notice`, `EmptyState`, `GhostCards`, `useToast()`, its tokens `raised`, `lift`, `well`, `popover`, `shadow-float`, `ease-settle` (new there, not in `theme.css` yet) and its text sizes 20, 17, 15 and 13 px. Below, `text-[13px]` always comes with `leading-[18px]`.
- New files go in `src/web/teams/`. What to install: §10.

## 1. The page
Address `#/teams`, or `#/teams/build` for one team. From `md` the page is `flex h-dvh flex-col overflow-hidden` like the board, below `md` it scrolls normally.

    header (shared)
    ┌ Teams ─────────┬ Build  [...]              [Standard|Quick] ┬ Step 3 of 5 ────────┐
    │ Build          │ Used by gamerank and lgtm                  │ Check               │
    │ Used by gam... ├────────────────────────────────────────────┤ Step name           │
    │ Design         │                                            │ Who does it         │
    │ Research       │                the loop                    │ What it hands over  │
    │                │                                            │ > If it fails: ...  │
    │ + New team     │                                            │ Move  Add  Remove   │
    │                ├────────────────────────────────────────────┴─────────────────────┤
    │                │ save bar, only when something changed                            │
    └────────────────┴──────────────────────────────────────────────────────────────────┘

| Part | Classes |
|---|---|
| Under the header | `flex min-h-0 flex-1`: the team list, then `<main>` |
| Team list, from `xl` | `<aside aria-label="Teams">` `w-64 shrink-0 overflow-y-auto border-r border-faint bg-panel p-4` |
| `<main>` | `flex min-w-0 flex-1 flex-col`: first a row `flex min-h-0 flex-1` with loop and editor, then the save bar |
| Loop side | `<section aria-label="Loop">` `flex min-w-0 flex-1 flex-col`: the team head, then the loop, which scrolls: `min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6` |
| Step editor, from `md` | `<aside aria-label="Step">` `w-80 xl:w-88 shrink-0 overflow-y-auto border-l border-faint bg-panel p-5` |

**Team list.** `h1` `Teams` (`text-[20px] leading-[26px] font-bold`). A row is a link: `rounded-lg px-3 py-2 hover:bg-raised aria-[current=page]:bg-lift`. Line 1 the name (`font-medium truncate`), line 2 in `text-[13px] text-soft`: `Used by gamerank and lgtm`, or `Not used yet`. A team with a draft says `Not saved` in `text-amber` on line 2 instead. Last row: `New team` with a plus (`ghost`).
The mock-up also listed all agents here. I left that out: you need them only while you choose who does a step, and then the picker (§3.2) shows them with a description.

**Team head.** `flex flex-wrap items-center gap-4 border-b border-faint px-4 py-3 sm:px-6`. Name as `h2`, same size as the `h1`, then the button `Ellipsis` (`ghost`, `size="icon-sm"`, `aria-label` and tooltip `Team actions`), then under both the used-by line. On the right the loop choice (§5).

A team without a project adds `How to use it` (a closed `<details>`): `For one task: type /lgtm and say "team docs". For every task of a project: write "team: docs" in that project's file in .lgtm/projects.` Use the team's real id, in `font-mono`. Without this line a new team is a dead end, because no page sets a project's team.

## 2. The loop, clear in five seconds
Reading down is what happens when all goes well. The line on the right is the way back. Between two steps stands what one hands to the next.

    ( You decide in Orca )
      |
      +
    [bot]   Plan                      
            tech-lead                 
      |
      +     A plan that covers every decision
    [term]  Do                        <──┐
            Your terminal                │
      |                                  │
      +     The change, on its own branch│
    [list]  Check                     ───┤  if it fails
            lgtm                         │
      ...                                │
    [you]   You check                 ───┤  if you want changes
      ...                                │
    [bot]   Code review               ───┘  if it fails
            code-reviewer
    ( Ready for you to merge )

**Sizes.** All rows have a fixed height, so the lines need no measuring. Start and end cap `h-9`, gap `h-10`, step `h-16`. One step to the next is 6.5rem. The middle of step `i` (from 0) is at `6.75rem + i * 6.5rem` from the top of the loop. Five steps are 39.5rem high.
- Box: `relative mx-auto w-full max-w-[39rem]`. The list has `pr-28 lg:pr-44`. That free side holds the way back.
- Caps: `w-fit rounded-full bg-well px-4 text-soft`, vertically centred.

**A step** is an `<li>` with a `<button aria-pressed>`: `group flex h-16 w-full items-center gap-3 rounded-lg border border-faint bg-raised px-3 text-left shadow-card hover:border-line hover:bg-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`. Chosen: `border-ring ring-1 ring-ring bg-lift`.
- Icon tile `size-10 rounded-lg bg-secondary`, icon `size-5`, `aria-hidden`: `SquareTerminal` for your terminal, `ListChecks` for lgtm, `User` for you, `Bot` for an agent.
- Name `font-medium truncate`. Under it who does it, `text-[13px] text-soft truncate`: `Your terminal`, `lgtm`, `You`, or the agent's name.
- Your step is not amber. It describes your part, it does not ask for you now. Its tile is `bg-primary text-primary-foreground`, so you find yourself at once.
- `GripVertical` on the right, `size-4 text-soft opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100`. It only hints: the whole step can be dragged.

**A gap** is a line in `bg-input` (`w-px`, under the middle of the icon tile, at 2rem) with the plus on it and the handover text beside it (`ml-14 text-[13px] text-soft truncate`). The plus: a `size-6 rounded-full border border-input bg-page` button, `aria-label="Add a step after Plan"` (first gap: `Add a step before Plan`). Always visible, because a hidden plus is never found.

**The way back.** Steps that go back to the same step share **one** line. Three lines to Do say the same thing three times.
- Line: an empty absolute `<div aria-hidden>` from the middle of the target to the middle of the last step that uses it, `border-y-2 border-r-2 border-input rounded-r-lg w-5`. It starts at the right edge of the steps: `left-[calc(100%-7rem)] lg:left-[calc(100%-11rem)]`. Steps in between get a `border-t-2 border-input` of the same width.
- Arrow head: `ChevronLeft size-4 text-input` at the target, so the direction is clear.
- A second target gets its own line, `0.75rem` further out. Shorter ways lie inside longer ones.
- Text at each step that goes back, right of the lines, `text-[13px] text-soft leading-tight`: `if it fails`, or for your step `if you want changes`.
- The chosen step's way back is `border-primary`: its own stub and the part up to the target, drawn on top (Reference 1843614415: the lit part of a rail shows where you are).
- For screen readers the button contains, `sr-only`: `Step 3 of 5. If it fails, back to Do.` A step without a way back: `If it fails, it is tried again.` The picture is never the only source.

## 3. The step editor
A click on a step shows its fields. The loop stays in view, so you see the effect while you type. On opening, the first step with a problem is chosen, else the first step.

Head: `Step 3 of 5` (`text-[13px] text-soft`), then the step's name as `h3 text-[17px] leading-[23px] font-medium`. Fields in `space-y-5`. Label above the field (`font-medium`), help under it (`text-[13px] text-soft`), problem under that (`text-red`).

### 3.1 Fields
| Label | File field | Control and rules |
|---|---|---|
| `Step name` | `name` | `Input`. Renaming never changes the `id`, because Quick finds the plan by its id |
| `Who does it` | `who` | The picker, §3.2. Your step shows only the text `You. Nobody else can say yes, so this step stays.` |
| `What it hands over` | `hands_over` | `Input`. Help: `The next step gets this. The loop shows it between the two.` |
| `If it fails` | `if_fails` | `NativeSelect`: `Try this step again` (field left out), then `Go back to Plan`, one for each earlier step |
| `Stop and ask you` | `tries` | `NativeSelect`: `The first time it fails`, `After 2 failed tries`, up to 5 |
| `Extra instructions` | `extra` | `Textarea`. Help: `Only in this team. The agent's own file stays the same.` Empty means the field is left out |

- The two failure fields sit in a closed `<details>`. Its summary already gives the answer: `If it fails: back to Do, stop after 2 tries`. It opens by itself when one of them has a problem (Reference 1317709420: a closed row that shows its value, and opens in place).
- `The first time it fails` adds the help `It then goes back to Do only when you press "Try again".` That is how `task.ts` counts.
- The mock-up said "Nowhere, stop and ask me". Without `if_fails` lgtm really tries the same step again, so the words above are the true ones.
- **First step:** no `If it fails` field, there is nothing before it. Summary: `If it fails: try again, stop after 2 tries`.
- **Your step:** no `<details>`. One open field `When you want changes` with `Go back to ...` only. No tries, because your comments are not failures. It must have a value: without one, `Ask for changes` on the review page gives an error.
- `Extra instructions` is a `ghost` button `Add extra instructions` until it has text. Steps of lgtm and you don't show it, because nothing reads it there. If the file has text for one, show it with the help `lgtm doesn't read this at this step.`

### 3.2 Who does it
The field is a button with the icon, the name, one line of description and `ChevronsUpDown`. It swaps the content of the editor for the list, in the same place. `Back` returns (Reference 1205715542: one tray whose content changes from the form to a list and back). No floating menu, because 20 agents with descriptions need the room, and one way works at every width.

    < Back          Who does Plan?
    [ Search agents                 ]
    Without an agent
      Your terminal                       ✓
      The Claude chat where you decided. It can change files and run commands.
      lgtm
      Runs your project's checks itself, so the proof is not somebody's word.
    Your agents
      code-reviewer
      Looks for bugs and security problems.
      Can't run commands
    From a project
    Built into Claude

- `Command` with `CommandInput`, `CommandGroup`, `CommandItem`, all with `bg-transparent`. Search looks at name and description (`keywords`). Description `text-[13px] text-soft line-clamp-2`.
- Groups follow `where`: `user`, `project`, `built-in`. Empty groups disappear. Without a search the current one is highlighted and scrolled into view.
- `You` is not in the list: a loop has exactly one step of yours.
- The same name in two places is one row, under `From a project`.
- `Can't run commands` is a plain line here. It is a fact, not a warning, until you choose that agent for the work.
- Nothing found: `No agent called "docs".` No agents at all, under the first group: `You have no agent files yet. Claude Code keeps them in .claude/agents.`
- Choosing goes back at once, with focus on the field. `Esc` or `Back` changes nothing.

**Warning for the work.** The work is the step with the id `do`, or the one right before an lgtm step. If its agent has `canRunCommands: false`, the field says: `researcher can't run commands, so it can't start or test what it makes.` In `text-amber` from the moment you pick that agent here until you save, else in `text-soft`. So the ready-made Research team, which does this on purpose, never raises an alarm. It does not stop you from saving.

### 3.3 Foot of the editor
`flex flex-wrap gap-2 border-t border-faint pt-4`: `ArrowUp` and `ArrowDown` (`outline`, `size="icon"`, `aria-label="Move Check up"`), `Add step after` (`ghost`), `Remove step` (`ghost`, not for your step). A move that can't happen has `aria-disabled` and keeps its focus.

### 3.4 Add, remove, move
| | Mouse | Keyboard | Then |
|---|---|---|---|
| Add | Plus in a gap | `Add step after` | The new step is chosen, focus in `Step name` with the text selected |
| Remove | `Remove step` | `Remove step` | The next step is chosen and gets focus, else the one before |
| Move | Drag a step (from 6 px, so a click stays a click), or the arrows | `Alt+↑` `Alt+↓` on a step, or the arrows | The step stays chosen and keeps focus |

- New step: `name: 'New step'`, `who: 'main'`, `hands_over: ''`, `tries: 2`, no `if_fails`. Its `id` is `step-1`, or the next free number.
- Remove asks nothing. `Undo` is right there.
- Drag needs `@dnd-kit/core` and `@dnd-kit/sortable`, `PointerSensor` only. Don't spread its `attributes`, and give it empty announcements: the page speaks for itself (§8). `Esc` during a drag puts the step back.
- A drag or a removal can break a way back. **Keep the broken value and say so (§6).** If lgtm quietly chose another target, you would find out in the middle of a task.

## 4. Save, undo, not saved
**Nothing is lost, so nothing asks "leave without saving?".** Drafts live in the browser: ``useKept<Record<string, { team: Team; from: Team | null }>>('teams.drafts', {})``. `from` is the saved team it started from. A draft equal to `from` is dropped.

**The save bar** appears under loop and editor with the first change. Same look as the approve bar: `border-t border-line bg-header px-4 py-3 sm:px-6`, below `md` also `sticky bottom-0`. It stays one bar and only its content changes (Reference 1207517234: the actions change in place).

| When | Left | Right |
|---|---|---|
| Changed | `Not saved yet` / `Running tasks keep their old loop. The next task uses this one.` | `Undo` (`outline`), `Save team` (`default`) |
| Something is wrong | `Fix this to save: Check, Code review` (each name is a button to that step) | `Undo`, `Save team` |
| Saving | the same | `Saving` (`ActButton busy`) |
| Saved | `Saved. The next task uses this loop. Running tasks keep their old one.` | nothing. Gone after 6 s, not while the pointer or focus is on it |
| Save failed | in `text-red`: the message from the server | `Undo`, `Save team` |
| File changed meanwhile | in `text-amber`: `The team's file changed after you started. Saving replaces it.` | `Undo`, `Save team` |

- `Save team` works even when something is wrong: it goes to the first problem. A dead button would not say why.
- `Undo` takes back one change. One change is: all typing in one field until you leave it, one add, remove, move or choice. Up to 50, in memory. After a reload one `Undo` goes back to the saved team.
- `Ctrl+Z` does the same when focus is not in a text field. In a text field it stays the browser's own undo. `Ctrl+S` saves from anywhere on the page.
- Undo also chooses the step it changed, so you see what came back.

## 5. Teams: loop choice, new, copy, reset, delete
**Loop choice**, only for a ready-made team: `Choice` with the label `Loop`, options `Standard` and `Quick`. `Custom` appears as a third, chosen option after any other edit, and leaves when the loop is the same as one of the two again.
- The web code works this out itself with `READY_MADE[id]` and `quick()` from `src/core`. `mode` from the server knows only standard and custom, so a saved Quick would show as Custom.
- Compare `adviser` and `steps`, not the name. A rename does not make a loop Custom.
- Picking `Standard` or `Quick` replaces the steps in the draft. No question, `Undo` brings your own loop back.
- Your own teams have no choice here. There is no ready-made loop to go back to.

**`...` menu** (`DropdownMenu`, `modal={false}`):
| Item | Shown | Does |
|---|---|---|
| `Rename` | always | The `h2` becomes an `Input` (`aria-label="Team name"`), text selected. Enter or leaving keeps it, `Esc` or an empty name brings the old one back |
| `Make a copy` | always | A draft of the same steps, named `Build copy`, in rename mode |
| `Go back to the saved team` | a draft exists | Drops the draft. For a team never saved: `Throw this team away` |
| `Reset to the ready-made team` | ready-made and different | Puts the ready-made name and loop in the draft. Nothing is written until `Save team`, so it can be undone |
| `Delete team` | your own saved teams | Asks first |

- `New team`: a draft with the steps of Build, named `New team`, in rename mode. A full loop you change is easier than an empty page.
- A new team gets its id on the first save: the name in small letters, everything else a dash, `team` when nothing is left (a Thai name), `-2` when the id is taken. `PUT` would overwrite an existing id, so look at all ids first, also those of broken teams.
- Two teams with one name: `Another team has this name. The board shows them as one.` in `text-amber`, saving is allowed.
- **Delete.** A ready-made team has no such item, because lgtm writes it again at the next start. A used team shows the item with `aria-disabled` and a second line `Used by gamerank`. Otherwise a small native `<dialog>`: `Delete Docs?` / `No project uses it. The file and your notes in it are gone.` with `Cancel` (focus starts here) and `Delete team`. Then the list, with the toast `Docs is deleted.`, without `Undo`. This and the broken-file reset (§7) are the only questions on the page, because only they can't be undone.

**The adviser switch is in the team head since lgtm acts on it (2026-12-25): "Ask the adviser after two failed tries".** Before that: The mock-up has "Ask adviser before starting, when stuck and before done". Today no code reads `adviser`, so the switch would promise something that doesn't happen. Keep the value when saving. Add the switch to the team head once lgtm acts on it, with the words of the mock-up.

## 6. Problems, at the step where they are
Run `loopProblems()` from `src/core/loop.ts` on every change, in the browser. Its messages speak about the file, so `teams/problems.ts` turns path and step into these words. Answers of `PUT` go through the same function. An unknown one shows its own message.

| Problem | At the step (line 2, `text-red`) | Under the field |
|---|---|---|
| `if_fails` is not earlier, or gone | `Choose where it goes back to` | `Do now comes after this step. Choose an earlier one.` / `That step is gone. Choose another one.` |
| Your step has no `if_fails` | `Choose who makes the changes` | `Choose which step makes the changes you ask for.` (new rule) |
| `code-reviewer` before your step | `Must come after your step` | `Code review starts after your yes. Move this step down.` with `Move after You check` |
| Your step is first | `Needs work before it` | `There is nothing to check yet. Move a step in front of it.` |
| Name or handover empty | `Needs a name` / `Say what it hands over` | `Write a name.` / `Write what the next step gets.` |
| Agent has no file | in `text-amber`: `No agent called "docs"` | `lgtm finds no file for this agent. The step will stop.` Saving is allowed, because a file may be on its way |

- The step's border is `border-red` (or `border-amber`), also when chosen. Red text is readable on `raised` and `lift`, not on `secondary`. The words are there too, so colour is never alone.
- Field: `aria-invalid`, and `aria-describedby` on the text. `Save team` puts focus in the first wrong field.
- An empty field of a new step is not wrong until you leave the field or press `Save team`. The other problems show at once.
- `Move after You check` is one click and one `Undo`.

## 7. States
| State | Show |
|---|---|
| Loading | `GhostCards` where the loop will be, after 300 ms (`useSlow`). Nothing in the side panels |
| lgtm is off, nothing loaded | The shared `EmptyState` `lgtm is not running`, as on the board |
| lgtm is off, teams loaded | You can go on editing. `Save team` is off (`ActButton`), the bar says `lgtm is not running. Your changes are kept here.` |
| A team's file can't be read (`problem`) | List: `Can't be read` in `text-red`. Middle: `lgtm can't read this team, so no task can start with it.`, the message in `font-mono text-[13px] whitespace-pre-wrap`, `Look again`, and for a ready-made team `Reset to the ready-made team`. No editor |
| Reset of a broken file | Dialog: `Reset Build?` / `This replaces the file, with everything you wrote in it.` `Cancel`, `Reset team`. Then `POST .../reset` |
| Address of a team that doesn't exist | `There is no team "docs".` and a link `All teams` |
| No teams at all (files deleted by hand) | `EmptyState`: `No teams here`, `lgtm writes the ready-made ones when it starts again.`, button `New team` |

Load again on focus of the window and after a save. No timer, teams change only when you change them.

## 8. Narrow, keyboard, screen readers
| Width | What changes |
|---|---|
| From 1280 (`xl`) | Three columns, no `PageToolbar`, because the list does its job |
| 768 to 1279, so also 800 | The list becomes the `PageToolbar`: left a `NativeSelect` labelled `Team`, right `New team`. Loop and editor stay side by side. At 800 a step is about 320 px wide |
| Below 768, so also 390 | Only the loop. A click on a step opens the editor in a native `<dialog>` that fills the window (as in `Compare.tsx`): step name and `Done` on top, fields below, moves at the bottom. The picker swaps inside it. `Esc` in the picker goes back, `Esc` in the form closes. Focus returns to the step |

At 390 a step is 246 px wide and the way back keeps its words. With two targets below `md` the text goes, the lines stay, and line 2 of the step says `lgtm, back to Do`. Targets are at least 24 px, main buttons `h-10` below `md`.

**Keys.** The steps are one Tab stop: `Tab` enters at the chosen step, the next `Tab` goes straight to its fields.
| Key on a step | Does |
|---|---|
| `↑` `↓` `Home` `End` | Choose another step (below `md`: only move focus) |
| `Enter` | Focus to `Step name` (below `md`: open the editor) |
| `Alt+↑` `Alt+↓` | Move the step |

- The pluses have `tabIndex={-1}`, else you pass six of them on the way to the fields. `Add step after` does the same by keyboard.
- No Delete key for a step, a slip would cost too much. No letter shortcuts.
- The loop is an `<ol aria-label="Steps of Build">`. One `aria-live="polite"` line says: `New step added after Plan.`, `Check removed.`, `Check is now step 2 of 5.`, `The loop is now Custom.`, `Took back: Check removed.`, `Saved.`, `2 things to fix.` A problem you make while you type is said when you leave the field. While the editor is a `<dialog>`, this line stands inside it, because everything outside is silent then.
- Order in the page: list, team head, loop, editor, save bar. Titles: `h1` Teams, `h2` the team, `h3` the step.

## 9. Motion
Motion only shows where something went. 150 to 200 ms, no bounce. `ease-settle` is the board's curve, `cubic-bezier(.2, .8, .2, 1)`.

| Trigger | Moves | Time, curve | Reduced motion | Reference |
|---|---|---|---|---|
| Drag starts | The step gets `bg-lift shadow-float`, the ways back fade out | 100 ms, `ease-out` | Same, at once | 1973607389: the row lifts, the others make room |
| Drag over others | They slide aside | 200 ms, `ease-settle` | They jump | 1973607389, 1404336794 |
| Drop, `Alt+↑↓`, add, remove, undo, Standard or Quick | Steps slide from the old to the new place, then the ways back fade in (150 ms) | 200 ms, `ease-settle` | At the new place at once | 1973607389 |
| Add | The new step fades in where the plus was | 150 ms, `ease-out` | None | 1926076783: the plus becomes the item, at that spot |
| Open or close the picker | List comes 12 px from the right and fades in. The form comes back from the left | 180 ms, `ease-settle` | Only the change | 1205715542, 1898572494 |
| Other step chosen | Nothing slides. New fields fade in | 100 ms, `ease-out` | None | 1010964595: content changes under a fixed place |
| Save bar comes | 8 px up and fade in. Later changes: only the words change | 150 ms, `ease-out` | None | 1207517234 |
| Menu opens | Fade and 98% to 100% from its button | 120 ms, `ease-out` | None | 1138814873, without the overshoot |

- One small hook for all slides: `useRowMotion(ids)`. It remembers `offsetTop` of each `<li>`, and after a change runs `element.animate()` from the old place to the new one. It skips the drop of a drag, because dnd-kit already settles that. A second change starts from where the row is now.
- CSS parts use `motion-safe:transition` with Tailwind's `starting:` variant. No animation library.

## 10. What to add, and what the server must do
- `npx shadcn@latest add input native-select command dropdown-menu`. `command` also brings `dialog`, which this page does not use. New packages: `cmdk`, `@dnd-kit/core`, `@dnd-kit/sortable`. `lucide-react`, `tooltip` and the `popover` colours come with the board's step 1.
- The added files must import `cn` the way `button.tsx` does. This page adds no token of its own.
- `app.ts` allows styles only from `'self'`, so a library that writes its own `<style>` tag is blocked. That is why this page uses `modal={false}`, `NativeSelect` and native `<dialog>`, and not `Select` or `Sheet`.
- `api.ts`: `send` knows only POST and DELETE, and turns every error into text. Saving needs `PUT` (the board needs it too) and the list `[{ path, message }]`. Please send it as JSON with status 400.
- A team that can't be read must still be in `GET /api/teams`, with `team: null` and `problem`.
- `PUT` should also refuse a `you` step without `if_fails`. Don't put that in `loopProblems()`: files that lack it must stay readable, and `store.test.ts` reads one.

## 11. Build order
Start after step 1 of the board spec (tokens, icons, header, toolbar).
1. Route, `GET`, list, team head, the loop without editing, loading and broken file. This already answers the page's question.
2. Editor fields, picker, problems, drafts, save bar with `Undo`. Now a team can be changed.
3. Add, remove, arrows and `Alt` keys. `Standard` and `Quick`.
4. New, copy, rename, reset, delete.
5. Narrow windows and the `<dialog>`.
6. Drag, then motion.

**Tests worth writing:** broken way back after a move, `Custom` appears and leaves, ids from names (Thai, taken), undo of typing as one change, `Research` without a warning.

**Not checked:** I ran nothing. Sizes come from arithmetic, contrast from the hex values. The server part did not exist yet, so its answers are as agreed. Whether dnd-kit works with this React version, and what each shadcn file imports today, shows at install. References 1404336794, 1898572494 and 1138814873 I know only from their guides, the others also from their pictures.
