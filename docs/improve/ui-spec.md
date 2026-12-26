# lgtm: specification for the UI improvement

26 December 2026. Paths are under `src/web/` unless they start with `src/` or `scripts/`. **(new)** does not exist yet. Heights are CSS pixels.

- **User:** one person with 2 to 3 projects and several agents. **Goal:** less in their head. **The one question per screen:** Home "what needs me, and where?", Review "can I say yes to this?".
- **Phone** means narrower than 640 px. **Middle** is 640 to 1023, for example an Orca pane beside a terminal. **Desk** is 1024 and up, and the three-part review starts at 1280.
- This spec wins over `docs/ui-spec*.md` where they differ. Their rules stay: a surface or a border and not both, say it once, normal is silent, one green button per screen.
- There is no component map (`docs/ui-kit/`), so components are named from the code.

## 1. Diagnosis

1. The first proof is far below the first screen: at about 1,290 px with pictures (`designs-phone-full`), 1,590 with five decisions (`review-phone-full`) and 1,650 on a stopped task (`stopped-phone-full`). The screen is 844 high.
2. What fills it is the flowchart, which says the same on every task (`review-phone`, `running-phone`, `done-phone`).
3. The only button in reach is `Show approvals`, the way around looking (`review-phone`).
4. Three designs to compare are the point of the task, and 18 px of them show above the bar on a PC (`designs-wide`).
5. Home shows six rows of the same weight. The project is the greyest word, and there is no picture (`list-phone`, `list-wide`).
6. The board on a phone is the list again, and Order is half empty (`board-phone`, `order-phone`). Two bars take 104 px before the first word.
7. A question can be read but not answered on the phone (`question-phone`). The big green button there brings a window forward on another machine (`agents-phone`).
8. At 1440 px every page is one narrow column, and the right half is empty (`review-wide`, `running-wide-full`).
9. Normal text is Anakotmai Light at 13 and 15 px, so the page looks weak and everything weighs the same (all pictures).

## 2. Theme values

### 2.1 Weights
Three files exist, Light, Medium and Bold. There is no Regular, so "400" draws Light today.

**Rule: Light only from 16 px up. Smaller text is always Medium.** Thin strokes break up on a dark page below that, and Medium in a greyer colour stays quiet. Not all text in Medium, because then titles lose their rank.

### 2.2 Type scale
Set as theme variables with their weight, so one class sets size, line height and weight. Override the values below 640 px in `:root`.

| Class (new) | Phone | From 640 px | Weight | For |
|---|---|---|---|---|
| `text-headline` | 28/36 | 24/32 | Bold 700 | The sentence at the top of Home |
| `text-title` | 22/32 | 20/28 | Bold 700 | Task title, page title |
| `text-lead` | 19/28 | 18/28 | Medium 500 | The decision, the question, title on the Now card |
| `text-body` | 17/26 | 16/24 | Light 300 | Reading text, fields. Row titles add `font-medium` |
| `text-label` | 15/22 | 14/20 | Medium 500 | Buttons, tabs, status words, project names, section heads (`font-bold`) |
| `text-small` | 13/20 | 13/20 | Medium 500 | Times, places, counts |
| `font-mono` | 13/20 | 13/20 | Consolas | Commands, test output, code |

```css
--text-body: 1rem; --text-body--line-height: 1.5rem; --text-body--font-weight: 300;
@layer base { @media (width < 40rem) { :root { --text-body: 1.0625rem; --text-body--line-height: 1.625rem; } } }
```
- Line heights are 1.4 or more except `headline`, which holds only English. Task titles can be Thai, and Thai marks need the room.
- Letter spacing stays 0. Tighter letters push Thai marks into each other.
- Replace by hand, file by file: `text-[20px]` title, `text-[17px]` lead, `text-[15px]` body or label, `text-[13px]` small, together with their `leading-[..]`. `text-sm`, `text-xs` and `text-base` in `components/ui/` become label, small and body.
- `cn()` may take `text-label` for a colour and drop it beside `text-primary-foreground`. Test that first. If it does, register the six names with it.
- Cards inside `.react-flow` keep their own sizes, because the canvas scales them. There only the weight rule applies, measured before scaling.
- `html { text-size-adjust: 100% }`. Every number that changes has `tabular-nums`.

### 2.3 Spacing, corners, borders, depth
| What | Value |
|---|---|
| Spacing | 4, 8, 12, 16, 24, 32, 48 (`1 2 3 4 6 8 12`). Drawings (`LoopShape`, `Blocks`, `StepRow`) keep their own geometry |
| Page edge | 16 on the phone, 24 from 640 |
| Between sections / cards / a label and its content | 32 / 12 / 8 |
| Corners | 6 controls and small pictures (`rounded-md`), 8 blocks and proof (`rounded-lg`), 12 Now card, sheets, menus, dialogs (`rounded-xl`), full for counts |
| Borders | 1 px `input` on fields, outline buttons and blocks in a flow. 2 px for the current step or a card that needs you. 1 px `line` above a bottom bar. Nothing else |
| Depth | Lighter is nearer: `header`, `well`, `page`, `panel`, `raised`, `lift`. `shadow-float` only on sheets, menus, toasts and a dragged card. `shadow-card` has no use left: delete it |

### 2.4 Colours and contrast
No colour changes. Calculated with the WCAG 2.2 formula from the hex values in `theme.css`. Text needs 4.5, lines that carry meaning need 3.

| Text | `header` 1a1c21 | `well` 1c1e23 | `page` 22242a | `quiet` 282b32 | `panel` 2a2d34 | `raised` 2e3139 | `lift` 343842 | `secondary` 3a3e48 |
|---|---|---|---|---|---|---|---|---|
| `text` f3f4f6 | 15.49 | 15.15 | 14.09 | 12.88 | 12.53 | 11.82 | 10.66 | 9.72 |
| `soft` c3c7d0 | 10.07 | 9.85 | 9.16 | 8.37 | 8.14 | 7.68 | 6.93 | 6.32 |
| `dim` a9aebb | 7.68 | 7.51 | 6.99 | 6.38 | 6.21 | 5.86 | 5.28 | 4.82 |
| `amber` ffb454 | 9.67 | 9.46 | 8.80 | 8.04 | 7.82 | 7.38 | 6.65 | 6.07 |
| `red` ff7b7b | 6.80 | 6.65 | 6.18 | 5.65 | 5.50 | 5.18 | 4.68 | **4.27** |
| `primary` d2e4d2 | 12.80 | 12.52 | 11.65 | 10.64 | 10.35 | 9.77 | 8.81 | 8.03 |
| `input` 7b8190, lines | 4.37 | 4.28 | 3.98 | 3.63 | 3.53 | 3.34 | 3.01 | **2.74** |

On filled shapes: dark green `012205` on `primary` 12.80, on `amber` 9.66, on `red` 6.79. White text on an outline button is 9.41 on `page` and 8.19 on `raised`.

- `dim` only on `header`, `well` and `page`. On `panel`, `raised` and `lift` use `soft`, on `secondary` use `text`. So grey text is never below 6.9.
- Never `red` text or `input` lines on `secondary`. `line` and `faint` only separate, they never carry meaning.
- Amber and red always have a word beside them. A tick for "passed" is `soft`, never green.

### 2.5 Pictures
- Small pictures on Home, the queue and the board have `brightness-85`. **Proof in a review is never darkened,** because you judge its colours.
- `object-cover object-left-top`, `border border-line`, with width and height from the data so nothing jumps.

### 2.6 Motion
| What | Value |
|---|---|
| Press | `scale(0.97)` for 100 ms on buttons, rows and the Now card |
| Colour and fades | 150 ms |
| Open a sheet, fold or part | 240 ms `ease-settle`. Close 180 ms |
| Cards that fly on the board | 320 ms, as now |
| Loading shapes | Wait 200 ms, then stay at least 400 ms |

- `--press: 100ms; --fade: 150ms; --move: 240ms; --leave: 180ms` in `:root`, used as `duration-(--move)`. Replace `transition-all` in `button.tsx` with colour, opacity and transform.
- **No motion at all:** Flip, `J` and `K`, a new version, numbers. You are looking for a difference, and a fade hides it.
- From open-ui: one thing stays in place while the state around it changes. Here that is the right button of the bar, and the picture while you flip. "Done" is announced once. Controls work before a movement ends.

## 3. The shell

### 3.1 Which page exists where
| | Phone and middle | Desk |
|---|---|---|
| `#/` | **Home**: the Now card and rows | **Board**, with the queue at its left |
| Board | Not offered. `#/board` shows Home | `#/` |
| List | It is Home | No tab. `View`, `Show as list` puts Home's rows in place of the canvas, for the keyboard and screen readers |
| Order | Not offered. `#/graph` shows Home, `#/graph/6` opens task 6. The row says `1 task waits for this` | Tab `Order`, only while a task waits for another |

Reason: the board earns its place through position, and 390 px has no room for position. On the desk the queue already is the list. So the switch `Board | List | Order` goes everywhere, and `Board | Order` shows only on the desk while links exist.

### 3.2 Phone
```
+--------------------------------------+  safe area at the top
|  content, page colour                |
+--------------------------------------+  1 px line, header colour
|  Work 6    Agents    Teams   Lessons |  56 px
+--------------------------------------+  safe area at the bottom
```
- **No top bar and no wordmark.** The name is on the Home Screen icon. That gives 104 px back.
- `shell/TabBar.tsx` **(new)**: `<nav aria-label="Pages">`, `fixed inset-x-0 bottom-0`, 4 equal links, each the full 56 px. Icon 24 (`BriefcaseBusiness`, `Bot`, `Users`, `GraduationCap`), under it `text-small`. Current: `text`, Bold, a 3 px bar in `text` at the top edge of its tab, `aria-current="page"`. Others `soft`.
- `Count` sits at the upper right of the Work icon, red when anything is red. Agents has no number here. Home says `3 at work`.
- **An action bar replaces the tab bar** on a task that needs something from you, never both. A task that needs nothing keeps the tab bar.
- `index.html`: `viewport-fit=cover`, `theme-color` #22242a, `apple-mobile-web-app-title` `lgtm`, `<link rel="manifest" crossorigin="use-credentials">`. Not `black-translucent`. Manifest: `display: standalone`, both colours #22242a, icons 180, 192 and 512.
- Page padding at the bottom is the height of the bar plus 16. Toasts stand 12 px above the bar. `html { scroll-padding-bottom }` follows.
- Fields are 16 px or larger, so iOS does not zoom.

### 3.3 Middle and desk
- The header stays, 56 px: `lgtm`, `Work 6`, `Agents 3`, `Teams`, `Lessons`. The menu `More` goes, because four words fit from 640 px. Current: Bold and the 3 px bar, as now.
- Right side: `Board | Order` when it applies, then `View` and `Note`.

### 3.4 Sheets
`teams/Sheet.tsx` moves to `shell/Sheet.tsx` and gets `from="bottom"` for the phone: full width, `max-h-[85dvh]`, 12 px top corners, title `text-label font-bold`, and a close button (`X`, 44 px) at the right. Escape, the button and a tap beside it close it. No dragging and no grab handle, because a handle promises a gesture that is not there. On the desk the same content is a dialog in the middle.

### 3.5 lgtm not reachable
One red `Notice` at the top of every page, `role="alert"`. Buttons that send are off but keep their place.
- On the computer, as now: `lgtm is not running. Start it with "npm start" in the lgtm folder. This page connects again by itself.`
- Another device: `Your computer does not answer. Is it on, and is Tailscale on here? This page connects again by itself.`
- With old data, add `You see how it was at 14:05.`
- `isHere` **(new, `api.ts`)**: true when the host name is `localhost` or ends in `.localhost`. It also decides about links to a task's site (4.2.10).

## 4. The pages

### 4.1 Home (`WorkList.tsx`), phone and middle

**Largest thing: the Now card.** One column, at most 640 px wide.

```
 16  6 need you                              (bell)    28/36 bold, bell 44 x 44
     gamerank 2, shop 3, reff-menu 1                   label, soft
 +------------------------------------------------+
 |            picture of the work, 176            |
 | gamerank                                   2 h |    label text / small soft
 | Import the scores from the old site            |    lead, 2 lines
 | Stopped at Check. Failed: Tests. The adviser   |    body, 2 lines, first words red
 | [               See what failed              ] |    primary, 48 high
 +------------------------------------------------+
 [pic] Moderators can fix a wrong Genre        3 h     row, 72 high
       gamerank  Ready for you
 [pic] Menu with prices from the sheet         1 h
       reff-menu  Question
 Show 1 more
 3 at work, all moving                           v     fold, 48 high
 2 finished, not looked at yet                   v
 Older, 4                                        v
```

**The sentence.** `<h1>`: `6 need you` / `1 needs you` / `Nothing needs you`. Only the number has a colour, red if anything is red and else amber. Under it each project with its number, most first, one line, then `and 2 more`. It answers "where" before you read a title.

**The Now card** (`NowCard.tsx` **new**): `rounded-xl bg-raised overflow-hidden`, no frame. The picture runs edge to edge, the rest has 16 padding. The whole card is one link (`WHOLE_ROW`), and the button is its visible part.

Order: red first, then longest wait, as in `work.ts`. One addition on the phone: something you can only do at the computer is never the Now card while something else can be done here. A big button must lead somewhere.

| State | First words | Rest | Button |
|---|---|---|---|
| Stopped | `Stopped at Check.` red | as now | `See what failed` |
| Silent | `Gone silent.` red | `Code review, no sign of life for 22 min` | `See what happened` |
| Ready | `Ready for you.` amber | `2 of 5 decisions need your eyes` or `All 5 are proven` | `Review` |
| Question | `Question.` amber | the question | `Answer` |
| Your terminal stopped during Do | `Your terminal stopped.` amber | the reason, such as `Usage limit until 15:00` | `See what happened` |
| A chat or a permission waits in a terminal | `Waits in the terminal.` amber | the question | phone `Read it`, desk `Show terminal` |
| Merge by hand | `Ready to merge.` amber | `Into main` | `See the task` |

Not `Try again` on Home, because that would be a yes without a look.

**Rows** (`ListRow`): 72 high, the whole row is the link. Small picture 64 × 48. Title body Medium, one line. Second line `text-label`: project in `soft`, 8 px, status word in its colour. Time at the right. No button and no arrow. At most 4 rows, then `Show 3 more` (44 high). Opened with more than 8, rows stand in groups with the project as heading, urgent project first.

**Folds:** `<details>` rows, 48 high, `text-label` `soft`, no number in colour.
- `3 at work, all moving` / `3 at work, 1 waiting` / `Nothing is at work`. Open: one row each with its flow (part 5) as picture, and `Do, 19 min` or `Check waits for the checks of task 3, 6 min`.
- `2 finished, not looked at yet`: title, project, first line of what was said.
- `Older, 4`: as now.
- A chat opens a sheet with `You asked`, `It said` and where it runs. Where `isHere` is true: `Show terminal`. Elsewhere only the text `Answer it in the terminal on your computer.` A button whose effect you can't see is a button you can't trust.

**Nothing jumps.** On a touch screen the order is frozen while the page is visible, because "while you point at it" does not exist there. New work appears as a 44 px button under the sentence, `1 new`, which sorts again. The order also refreshes when you come back to the page. The Now card changes by itself only when its item no longer needs you.

**The bell** (phone only): `BellOff` or `Bell`, `aria-label="Tell me on this phone, off"`. It opens a sheet:
- Title and switch: `Tell me on this phone`, off until you turn it on. Text: `One message when a task needs you. Nothing when work goes well. It says only "A task is ready for you", with no project and no title.`
- Not on the Home Screen: the switch is disabled. `First add lgtm to your Home Screen: tap Share, then Add to Home Screen. Open it from there.`
- Refused before: `Messages are off for lgtm. Turn them on in Settings, Notifications, lgtm.`
- On: `On since 26 Dec.` and `Send a test message` (outline). Failed: `It did not work. Try the switch again.` in red.
- While the server has no notification code, the bell is not drawn.

**States**
| State | Show |
|---|---|
| Nothing needs you | `Nothing needs you`, under it `Updated 14:05`. Then up to 3 cards of what is at work, each with its flow at 176 px. The two other folds follow |
| One thing | The card, then the folds |
| Many (32) | Card, 4 rows, `Show 27 more` |
| No work at all | `No work yet`. `Start Claude in a project folder on your computer. Type /lgtm when you want proof at the end.` |
| Loading | Grey shapes of the sentence, the card and 3 rows |
| Not reachable, old data | The notice, and the sentence in the past, without colour: `At 14:05, 6 needed you` |
| Not reachable, nothing loaded | Only the notice |
| Orca silent | Amber notice, as now |

### 4.2 Review on the phone

#### 4.2.1 Stops
A review is a short walk. **A stop is one screen with one proof and one button.** `review/stops.ts` **(new, pure, with tests)** makes the list, and phone and desk use the same one.

1. **One stop for each decision that needs your eyes:** on a second look the ones not `looked` first, whatever their verdict (4.2.11), then check failed, no proof, yours to judge (`byNeed`). A decision whose proof is out of date belongs here too.
2. **All decisions proven by tests together, as one stop.** One alone is a normal stop.
3. **One stop for each high-risk part** without a yes.
4. **The yes,** for everything that is left. It is left out when there is only one stop before it and no high-risk part: then that stop has the yes. It is also left out when no lower-risk part remains: then the last high-risk part has it.

| Task | Stops | Presses until approved |
|---|---|---|
| 1 decision, proven or yours to judge | 1 | 1 |
| 3 decisions, all proven, no high risk | 1 | 1 |
| 5 decisions as in the demo: 1 no proof, 1 to judge, 3 proven, 1 high-risk part | 5 | 5 |
| 10 decisions: 1 no proof, 2 to judge, 7 proven | 5 | 5 |

Moving on with the button counts as "looked at", because the proof stands above the button. The yes opens only when all other stops were passed. A strict rule costs one press per stop, and a way around it would become the habit.

#### 4.2.2 The screen
```
   0 +--------------------------------------+
     | < Work      gamerank, task 5  1 of 5 v|  48, page colour, sticky
  56 | Moderators can fix a wrong Genre     |  title 22/32, 1 or 2 lines
 132 | [v]>[v]>[v]>[You check]>( )>( )>( )  |  StepRow, 44, opens the steps
 188 | ! 2 things to know before your yes  >|  44, only when there are any
 248 | A moderator changes the Genre from   |  lead 19/28, at most 3 lines
     | the queue, without opening the game  |
 316 | +----------------------------------+ |
     | |  the proof                       | |  40% of the screen height
     | +----------------------------------+ |
 780 +--------------------------------------+
     | [Ask for a change] [ Next decision  ] |  48 high, bar 64, then safe area
 844 +--------------------------------------+
```
These are the lowest places with a two-line title, a notice and a two-line decision. With one line and no notice the proof starts at about 200. **Bound: the proof starts at 344 px or higher,** which also holds in Safari with its bars, where about 660 px are visible.

- **Largest: the proof.** Everything above it together is smaller.
- **Top line:** `ChevronLeft` and `Work` (44 high), the place in `text-small` `soft`, and `1 of 5` with `ChevronDown` (44 high, `aria-label="Stop 1 of 5. Show all decisions"`). With one stop: no counter.
- **No status line while it is your turn.** The step row says `You check` in amber.
- **StepRow** (`shell/StepRow.tsx` **new**): one button, 44 high, `aria-label="Step 4 of 7, You check, your turn. Show all steps"`. Steps are 24 px blocks with a 14 px icon and 12 px arrows. Past: solid border and `Check`. Next: dashed. Current: 32 high, 2 px border in amber, red or `text`, with icon and name. When it does not fit, past steps join into one block, `Check` and `3`. The step names never get cut off.
- **Heading of a stop:** the first line of the decision. Longer than 3 lines: `Show all`. `Follows from 4, ...` moves into the sheet with all decisions. Details of the decision stand under the proof.
- **Under the proof,** in this order: `Decided on 25 Dec, 19:17`, then folds of 48 px: `2 checks passed`, `Code, 5 files, 214 lines`, `Comments, 1`, `What your terminal says. This is not proof`, `Ask the adviser`.

#### 4.2.3 A stop with pictures
- Below 640 px show the **phone** picture, and the desktop one only when there is no other. Today the phone shows a desktop page at 180 px, which nobody can read.
- Size: 358 wide, `h-[40dvh]`, top of the page. A tap opens `Compare` at full size. Under it `text-small`: `Page /queue. Tap to see all of it.`
- **Before and after:** `Choice` with `Before | After` (44 high, full width) above the picture, starting at `After`. The picture changes in the same place without a fade. Same pixels: `It looks exactly the same as before.` and no switch.
- More than one page: the pages follow below each other, 24 px apart.
- Out of date, in amber above the picture: `The code changed after this picture was taken.`
- Picture missing: a block of the same size with `No picture. The page answered with 500.` in amber.

#### 4.2.4 A stop with designs to compare
```
     Three versions of the home page to choose from
     +--------+ +--------+ +--------+     small pictures, 74 high, letter in the corner
     | A      | | B      | | C      |     the chosen one has a 2 px border in `text`
     +--------+ +--------+ +--------+
     +----------------------------------+
     |  the chosen version, 40dvh       |  tap: full size
     +----------------------------------+
     B, dark list         Ask for a change
     [      Next      ] [     Use B      ]   the bar
```
- The small pictures are the switch, so you see all versions at once and one at a readable size. Three are 111 px wide, five are 65.
- `Use B` names what is shown. It saves the comment as now and opens the comment sheet with `Anything to change in B?`. After that the caption says `B, dark list. Your pick`, and the bar has only `Next decision`.
- `Compare` at full size on the phone: letters 44 high, `Close` 44, `Use B` 48 at the bottom. Flip only, as now.

#### 4.2.5 A stop with only test results
```
     +----------------------------------+
     | (v) keeps the old genre          |  raised, 8 px corners
     |     Passed when lgtm ran it      |  test name body, line small soft
     +----------------------------------+
```
- `TestBlock` **(new, in `Proof.tsx`)**: `CircleCheck` 20 px in `soft`, the test name in up to 2 lines. The name shows at once, because it is the proof. Five tests, then `Show 4 more`.
- Failed: `OctagonAlert` and `This test failed` in red, and under it the last 6 lines of the output in `font-mono` on `well`. `Whole output` opens the log.
- Skipped or not found: amber, `This test was skipped.` / `No test with this name ran.`
- **Together:** heading `3 decisions, all proven by tests`. One block per decision: its text in 2 lines, then its tests as `2 tests passed`. A tap opens the names. Five blocks, then `Show 2 more`. `Ask for a change` first asks which decision, as a list in the sheet.

#### 4.2.6 A stop without proof
- A block of at least 160 px with a dashed 2 px border in amber: `CircleDashed` 24 px, `No proof` (`text-lead`, amber), `Only the worker says this is done.`
- Under it `The worker's words` and up to 4 lines of the summary, in `soft`.
- `Ask for proof` (outline, full width) saves the comment `Show proof for this: a test, or a picture of the page.`
- The bar stays `Ask for a change` and `Next decision`. In the yes stop it counts as said in 4.2.8.

#### 4.2.7 A stop for a high-risk part
- Above the heading `High risk` in amber, and `Changes the database` when it does. Heading: the name of the part.
- Proof: that of the decisions which belong to the part, with picture or tests. **Today no data links a part to a decision.** Without `parts[].decisions` (4.7) the stop shows all decisions as blocks with their verdict and small picture, and says `lgtm does not know which decision this part belongs to.`
- Button: `Approve this part`. When it is the last yes, this stop also shows the content of 4.2.8 and the button says `Approve and merge`. While a comment is not sent, the button is `Next` and the yes waits.
- After the yes the next stop opens, `role="status"` says `Approved: Genre history table`, and the focus goes to the new heading. **The bar takes no press for 800 ms after a stop changes,** so a double tap never approves two things.

#### 4.2.8 The yes
- Heading `Your yes`. Under it, what it starts, as blocks with arrows: `Your yes > Code review > Test together > Merge`, only the steps that are left. This is the only place that explains it.
- What it covers: `Genre menu in the queue, Screening form errors, Raw Genre name`. Without parts: `The whole task`.
- **What to know**, in full (4.2.9). Then in amber when it applies: `No proof for 1 decision. Your yes is saved as "approved without evidence".`
- Button `Approve and merge`, or `Approve` when lgtm does not merge. Text under the blocks: `lgtm merges on this computer. It never pushes.`
- Unsent comments: the yes is replaced. Heading `1 change to send`, the comments as blocks with `Remove`, button `Send this change` / `Send these 2 changes`. A yes and a change can't go together.
- After it the bar says `Approved. Code review is next.` or `Sent. Your terminal makes the changes.`, and a full-width button `Next: Home page designs`, or `Nothing else needs you` and `Work`.

#### 4.2.9 What to know before your yes
`review/HeadsUp.tsx` **(new)**. On the phone one amber row under the steps with the number, which opens a sheet. The yes stop and the desk show it in full. With one thing the row shows its text in one line. In this order:

| When | Text | Button |
|---|---|---|
| Would clash | `This would not merge. main changed the same lines in src/list.ts.` | `Ask to bring it up to date`: saves `Bring this up to date with main. These files clash: src/list.ts.` |
| Unsaved files in the way | `Unsaved work on your computer is in the way: page.txt. Save it or undo it there first.` | none |
| Files without a commit | `2 files are not in a commit, so they would not be merged.` and the names | `Ask for a commit` |
| Tests removed (`tests.gone`) | `1 test is gone or renamed: keeps the old genre.` | `Ask why` |
| Tests newly skipped (`tests.skipped`) | `2 tests are skipped now:` and the names | `Ask why` |

- The yes stays possible, because this was true at one moment and the real merge checks again. In the first row the button of the table is the green one, in the second it is `Look again`, which loads the page again. In both `Approve anyway` is the outline one.
- `Ask why` opens the comment sheet with `Why is this test gone?` filled in.
- **Not amber,** because there is nothing to do now: `Task 6 changes the same lines in tests.txt.` in `soft` under `Code` (`overlaps`, amber today; the first row of the table warns when it is real), and from 400 lines `612 lines in 14 files. A smaller task is easier to check.`

#### 4.2.10 Links that can't work on the phone
Where `isHere` is false, no link goes to a `localhost` address. In its place stands the phone picture, which is already the proof, and once per review, in the fold `Code`, with the icon `Monitor`: `The live site opens only on your computer.` A decision without a picture adds nothing. The text `Start it in <folder> with ...` also shows only where `isHere` is true.

#### 4.2.11 The second look
The server already decides what is new: `decisions[].looked` is true only when the proof is exactly what you saw, on any device. Not `looked` means "changed" or "never seen", so the page says "to look at" and never "changed".
- **On a first look** (`since` is null) `looked` only marks a stop as passed. The review opens at the first stop that is not passed, also on another device.
- **On a second look** (`since` is there) a row in `soft` stands under the steps: `You asked: Put the menu beside the name. 1 of 5 to look at.` A tap opens what you asked in full.
- Decisions without `looked` are the first stops, with `Before | After` named `Last try | Now` when `before.label` says so.
- Decisions with `looked` go together in one stop, `4 decisions, same as you saw`, also when they were yours to judge. It stays in the walk, so nothing is approved out of sight. High-risk parts always get their own stop.
- The yes always starts at zero. The yes stop says `The code changed, so it needs your yes again.`
- In `Code`: `New since you asked, 2 files` first and open (`since.files`), then `All changes, 5 files`. With `since.approved` it says `New since your yes`.

#### 4.2.12 Sheets
- **All decisions:** the tree of blocks with arrows, as today (`DecisionTree`). Each block has a tick when looked at and its verdict when not proven. A tap goes to its stop. Without a tree the same blocks hang under the task.
- **Steps:** the flowchart from top to bottom, as today (`Flowchart`), then the times, then `What happened`.
- **Ask for a change:** label `What should change?`, field with 3 lines and the cursor in it, `Save comment` (primary) and `Cancel`. What you type is kept.

#### 4.2.13 Other states of a task on the phone
| State | First screen | Bar |
|---|---|---|
| Question | Title, steps, `Question` in amber, the question in `text-lead`. With options: one 48 px radio row for each and `Something else`, which opens a field. Without: the field at once (3 lines) | `Send answer`, off until something is chosen |
| Answer sent | `Sent. Your terminal goes on.` | `Next: ...` |
| Answer did not arrive (`told: false`) | Amber: `Saved, but your terminal did not get it. It reads your answer when you tell it to go on.` | tab bar |
| Answered elsewhere | `This question was already answered in the terminal.` | tab bar |
| Stopped | `Stopped at Check` in red. The failed test with its last lines is the proof (4.2.5). Then `The adviser` with its text and, as `ghost`, `Try again without it`. Then `Try again goes back to Do.` | `Add a hint`, `Try again with advice`. Without advice `Try again` |
| Your terminal stopped during Do | Amber `Your terminal stopped`, the reason, how long ago. `Go on in the terminal on your computer.` | tab bar. Where `isHere`: `Show terminal` |
| Waits in the terminal | The question or permission as text. `Answer it in the terminal on your computer.` | tab bar. Where `isHere`: `Show terminal` |
| At work | Title, steps, `Your terminal is at work, 19 min. You don't need to do anything.` Then the tree of decisions | tab bar |
| Waits | `Check waits for the checks of task 3, 6 min.` The word `task 3` is a link | tab bar |
| Done | `Done and merged into main`, then the first proof, then the times as today (`TimesLine`): `Took 5 h 20 min, waited 2 h 5 min for you, came to you 2 times, checks took 3 min.` in `text-small` `soft` | tab bar |
| No decisions | `No decisions were written down for this task.` The checks are the proof, and one yes stop | as 4.2.8 |
| Not checked yet | As "at work" | tab bar |
| Loading | Grey shapes: title, steps, a block of 40dvh | tab bar |
| Does not exist | `Task 9 does not exist.` and a button `Work` | tab bar |

The numbers of a task are facts and get no chart, no colour and no page of their own. A comparison over many tasks would make them a score.

A choice of an answer needs two presses, choose and send. Today `Question.tsx` sends on the first press, and a slip of the thumb then sends an instruction that can't be taken back.

### 4.3 Review on the middle and the desk
**640 to 1023:** the phone walk in a column of at most 720 px, header kept, the bar with its buttons at the right. From 640 px pictures start with the computer size, with `Choice` `Computer | Phone` above them.

**1280 and up: three parts, each scrolls alone, the page does not.** At 1024 to 1279 the left part is hidden and `Work` with `ChevronLeft` stands above the title.
```
+-------------+--------------------------------------+------------------+
| 6 need you  | Proof   Code 5   Checks 2            | Moderators can   |
|             |--------------------------------------| fix a wrong Genre|
| gamerank    | A moderator changes the Genre from   | gamerank, task 5 |
| Import the  | the queue, without opening the game  | [v]>[v]>[You..]> |
| Stopped     | [Before | After]   [Computer | Phone]|                  |
|             | +----------------------------------+ | +--------------+ |
| gamerank    | |                                  | | | 1  decision  | |
|=Moderators =| |  the proof                       | | +------+-------+ |
| Ready       | |  768 wide, to the bottom         | |   +----v-------+ |
|             | |                                  | |   | 2  decision| |
| shop ...    | +----------------------------------+ | -----------------|
|             |                                      | [Change] [Next ] |
+-------------+--------------------------------------+------------------+
  264 panel      816 at 1440, page                      360 panel
```
- **Largest: the proof.** It starts at most 220 px from the top of the window. The picture is as high as the space that is left, top of the page, and a click opens `Compare`.
- **Left:** the rows of Home without pictures, two lines of title, project first. The open one has `bg-lift` and a 3 px bar in `text` at its left edge, `aria-current="true"`. A click changes the task and keeps the layout.
- **Tabs** (`Proof`, `Code 5`, `Checks 2`): Bold and a 3 px bar when chosen, `role="tablist"`. `More` with `Ellipsis` at the right end opens the steps, `What your terminal says` and `Ask the adviser` as a dialog.
- **Designs:** the small pictures as on the phone, 120 px high, and `Compare side by side` (outline, `Columns2`) which opens `Compare`. Two designs beside each other need the whole window, so the middle part doesn't try.
- **Right:** title, place, StepRow, what to know (4.2.9, in full), the decisions as blocks with arrows (`DecisionTree`). The current block has a 2 px border in `text`, seen ones a tick, unproven ones their verdict. The buttons of the stop are pinned at the bottom, the same as on the phone.
- **Code:** sources first, then tests, then lock files and generated files. Each file is a fold with `+12 -3`, open while all open files together stay below 400 lines. `Choice` `New since you asked | All changes` when `since` is there. Lines wrap, and `+` and `-` stay as signs.
- **Code by decision is not in this spec.** No data says which file belongs to which decision, and a guess would hide a file under the wrong heading.
- **Keys:** `J` is `Next`, `K` goes back one stop, arrow left and right change the version or `Before | After`. There is no key for a yes, and `J` does nothing on a stop that asks for one. Keys are off while a field has the focus. `View` has `Letter keys` to turn them off (WCAG 2.1.4). It also holds for `W` and the digits in `Compare`.
- **Not your turn:** the middle shows the first screen of 4.2.13. At work and waiting show the whole loop from left to right (`LoopRow`), 40 px blocks with names, because here is room for it.

### 4.4 Board (desk)
- **Left, 320 px, `bg-panel`:** the Now card and rows of Home, the same components. This replaces `NeedsPanel`. `Find on the board` (`LocateFixed`) is an icon button in the Now card, and a row shows it on hover and focus.
- **Cards that need you** get the picture, 64 × 48, left of the title. Status, title (2 lines) and one line of what is asked stay. The card keeps 320 × 156, so saved positions still fit.
- **Cards at work** show `previous > now > next` as blocks (part 5, small) in place of the dashes of `StepTrack`.
- From far away (`level === 'far'`): the picture and the status only. Titles at that size can't be read.
- Buttons on cards only at `close`, as now. States stay as they are, with the texts of 4.1.

### 4.5 Order (desk)
- The tab appears while a task waits for another. The graph fits its space with a zoom of at most 1.25, and `ChosenTask` stands at the right with 320 px.
- Blocks: title, project, `StatusMark`. The waiting arrow is dashed with the words `waits for`.
- `TextForm` draws its tasks with `Blocks`, not with indents, because the person wants no indented lists.

### 4.6 Agents, Teams, Lessons
**Agents.** `<h1>` visible, `Agents`. One block per chat, waiting ones first: status word, title (`text-lead`, 2 lines, largest), project and time. The helpers hang under it as blocks with arrows, as today.
- Below 1024 px one column. From 1280 px two columns, read row by row, which fills the empty right half.
- Phone: no `Show terminal`, no folder path, no `Find`. A waiting chat says `Answer it in the terminal on your computer.` Helpers above three fold into `4 more helpers`.
- Empty, loading and missing texts stay as they are.

**Teams.** The phone shows the loop from top to bottom, blocks full width, 56 px high, with arrows. A tap opens the step in a sheet with the fields and `Move up`, `Move down`, `Add step after`, `Remove step`, all 44 high. Dragging and the 24 px plus circles are for the desk only. These buttons are there too, so nothing needs a drag (WCAG 2.5.7). The bar with `Undo` and `Save team` shows only after a change. It stands above the tab bar, because you can leave with a change that is not saved.

**Lessons.** Stays. On the phone `Reject` and `Use again` are 44 high, and the lesson is `text-body`, its cause `text-label` `soft`.

### 4.7 Data
There already (branch task-8), use it: `decisions[].look` and `looked`, `POST looks`, `options`, `POST answer` with `told`, `since`, `tests`, `times`, `leftOut`, `overlaps`, `retry {why}`.

Still needed. For rows marked * another builder is at work, and the names in that code win over mine.

| Field | Form | For |
|---|---|---|
| `TaskLine.picture` | `Picture \| null`: the phone picture of the first stop, else the first picture there is | Home, queue, board |
| `Review.mergeCheck` * | `{ state: 'clash', into, files } \| { state: 'in the way', into, folder, files } \| null`, the words of `src/folders/merge.ts` | 4.2.9 |
| `TaskLine.mainStopped` * | `{ why, at } \| null` | Your terminal stopped during Do |
| `TaskLine.waitsFor` * | `{ task, at } \| null` | `Check waits for the checks of task 3` with a link |
| `parts[].decisions` | `string[]`, from `--part "high, database, for 1 3 \| name"` | High-risk stop with its own proof |
| `GET /api/phone` | `{ on: boolean, since: number \| null }`, 404 while there is no code for it | The bell |

`now` still says `asks for a permission in Orca`. Change it to `asks for a permission in the terminal`.

## 5. The picture of a task without a picture

`shell/WorkPicture.tsx` **(new)**. It takes a task and a size, and shows the first of these that exists. So every task has a face, and it never shows an empty frame.

1. `picture`: the picture of the page, cut from the top.
2. The steps as blocks with arrows, on `well`.

| Size | Where | Drawing |
|---|---|---|
| Large, 358 × 176 | Now card, empty Home | All steps in one row, centred: blocks 32 × 32 with a 16 px icon, arrows 14 wide. 7 steps are 308 px. Under the current block its name in `text-label`. More than 7: the past ones join into one block with `Check` and their number |
| Small, 64 × 48 | Rows, board | The current step alone in 24 px, with the end of an arrow at its left and the start of one at its right |

```
 large   [v]-->[v]-->[!!]-->( )-->( )-->( )-->( )
                    Check
 small   ->[!!]->
```
- Past: solid 1 px `input` border, `Check`. Next: dashed. Current: `bg-raised` and 2 px in red, amber or, when nothing is wrong, `text`. The icon is that of the step (`iconOf`).
- The failed step has `OctagonAlert` in place of its icon, a question `MessageSquare`. So the state is not said by colour alone.
- A chat has no steps. Its picture is the mark of `StatusMark` in 24 px on `well`.
- `aria-hidden`, because the row already says the same in words. Drawn with elements and borders, not as an image file, so it is sharp and costs no request.
- A picture that fails to load falls back to the drawing (`onError`).

## 6. Accessibility (WCAG 2.2 AA)

| Subject | Rule here |
|---|---|
| Targets (2.5.8 asks 24) | 44 × 44 where `pointer: coarse`, 32 high on the desk. 8 px between two targets, 12 px in the action bar. Only links inside a sentence are smaller |
| Focus (2.4.7, 2.4.11) | `outline-2 outline-ring outline-offset-2` everywhere, 11.6 : 1 on the page. `scroll-padding` keeps it above the bars |
| Order | Phone review: back, counter, title, steps, what to know, proof, folds, bar. The bar is last in the page, so the proof comes before the yes |
| After an action | A new stop: focus on its heading (`tabIndex={-1}`). A sheet: its heading, and back to its button on close. After a yes: never on another yes |
| Names | Icon buttons have `aria-label` and a tooltip on the desk. A button in a list names its item: `Approve this part: Genre history table` |
| Row on Home | One link: `Import the scores from the old site, gamerank, stopped at Check, 2 hours` |
| Pictures | `alt` says what and which: `Page /queue on a phone, after`. Versions: `Version B, dark list` |
| Live words (4.1.3) | One `role="status"` per page for results, `role="alert"` for errors. New work: `Import the scores needs you`, once |
| Choice, tabs | `radiogroup` with arrow keys for `Choice` and answers, `tablist` for tabs |
| Zoom (1.4.4, 1.4.10) | No `maximum-scale`. At 320 px and at 200 % nothing scrolls sideways except code. Bars become static when the window is less than 480 px high |
| Reduced motion | `prefers-reduced-motion`: no movement and no scale, fades at most 100 ms, scrolling jumps |
| High contrast mode | Borders are real borders, so `forced-colors` keeps blocks, focus and the current step |
| Language | Page `lang="en"`. A title, decision or comment with Thai letters gets `lang="th"` |
| Off buttons | `aria-disabled` with the reason in words beside them, as `ActButton` does |

## 7. Build order

**First:** move `demo2/seed.mjs` and `shots.mjs` to `scripts/demo/`. Add two tasks at the end, so the numbers 1 to 11 stay: 12 with 1 decision and 13 with 10 decisions (1 without proof, 2 to judge, 7 proven). `scripts/check-ui.mjs` **(new)** opens the demo in Chrome at 390 × 844, 390 × 660, 820 × 1180, 1280 × 800 and 1440 × 900, runs the checks of a slice (`node scripts/check-ui.mjs 5`), and ends with 1 when one fails. Every slice also passes `typecheck`, `test` and `build`, and has no console errors and no sideways scroll on any page.

For the script, mark: `data-proof` (the first proof, for designs together with the small pictures), `data-bar` (tab or action bar), `data-stop` (kind), `data-now-card`.

| # | Slice | Files | Check |
|---|---|---|---|
| 1 | Theme and controls | `theme.css`, `index.html`, `components/ui/*`, `Choice`, `ActButton`, all files with `text-[..]` | No `text-[` and `leading-[` outside `board/` and `graph/`. No `transition-all`. No text below 16 px with weight 300 or 400. The allowed pairs of 2.4, calculated from `theme.css`, are at least 4.5. Fields at least 16 px |
| 2 | Shell | `App.tsx`, `shell/AppHeader.tsx`, `shell/TabBar.tsx` **new**, `shell/Sheet.tsx` (moved), `shell/Notice.tsx`, `Toasts.tsx`, `api.ts` (`isHere`), manifest and icons in `public/` | 390: 4 tabs, each at least 44 high, no header, `#/board` and `#/graph` show Home. 1440: no `More`. With the server stopped, the text of 3.5 |
| 3 | Pictures of work | `shell/StepRow.tsx` **new**, `shell/WorkPicture.tsx` **new**, `src/server/review.ts` (`picture`), `review/story.ts` | Every open task in the list draws a picture or at least one block. StepRow with 7 and with 10 steps is at most 358 wide at 390 |
| 4 | Home | `WorkList.tsx`, `NowCard.tsx` **new**, `SessionRow.tsx`, `work.ts`, `work.test.ts` | 390 × 844: sentence, Now card with its button and one row are above the bar. The card names the project. Demo without needs: `Nothing needs you`. A poll with a new task moves no row |
| 5 | Review walk | `review/stops.ts` **new** with tests, `review/Walk.tsx` **new**, `ReviewPage.tsx`, `Proof.tsx`, `Comments.tsx`, `Compare.tsx`, `look.ts` | Tasks 4, 5, 12, 13 and one without proof at 390 × 844 and 390 × 660: top of `data-proof` at most 344, and at least 200 px of it above `data-bar`. Stops as in the table of 4.2.1. No target below 44 |
| 6 | The yes | `Decide.tsx`, `review/HeadsUp.tsx` **new**, `Since.tsx`, `More.tsx`, `src/core/task.ts`, `src/server/commands.ts` (`for 1 3`) | One press never approves two high-risk parts, also with a double click. No `Approve` before all stops are passed. An unsent comment replaces the yes. A `clash` shows its files and `Approve anyway` |
| 7 | Question, stopped, done | `Question.tsx`, `Advice.tsx`, `Path.tsx`, `Checks.tsx`, `src/server/review.ts` (words of `now`) | Task 7 answered at 390 leaves `asked`. One press on an option sends nothing. Task 6: `got 19` is visible without scrolling. No `Show terminal` when the host is not `.localhost` |
| 8 | Second look | `stops.ts`, `ReviewPage.tsx`, `Changes.tsx` | Look in one browser, open in a second: the same stops are passed. After a change request the decisions without `looked` come first, the others stand in one stop. Approvals are at zero |
| 9 | Review desk | `review/Desk.tsx` **new**, `Changes.tsx`, `board/ViewMenu.tsx` (`Letter keys`), `board/useKeys.ts` (`usePageKeys`, used here too), `Compare.tsx` | 1440 × 900 and 1280 × 800: three parts, page does not scroll, top of `data-proof` at most 220. `J` through all stops sends no `approve`. With letter keys off `J` does nothing |
| 10 | Board, order, agents, teams, lessons | `board/Card.tsx`, `Board.tsx`, `graph/*`, `agents/*`, `teams/*`, `LessonsPage.tsx` | Saved positions unchanged. 390: no target below 44 on the three pages, and a step can be moved and added without dragging |
| 11 | The bell | `WorkList.tsx`, `PhoneSwitch.tsx` **new** (`npx shadcn@latest add switch`) | With 404 there is no bell. Else it starts as off, and no permission question appears before a tap |

Slices 1 to 5 reach the goal: what needs you in three seconds, and the first proof without scrolling. Slice 6 without `parts[].decisions` works with the sentence of 4.2.7. Slice 6 shows a merge warning only once `mergeCheck` exists.

**Look at these yourself on the real iPhone after slice 1 and 5, because a script can't judge them:** Light at 17 px on this screen, a long Thai title in 22/32, and the reach of the bar with one thumb.

## 8. Remove

| Remove | Because |
|---|---|
| Board, Order and the second bar on the phone | The board is the list again, and 48 px go away |
| `List` as a tab, the menu `More` | The queue is the list. Four words fit |
| `Show approvals` | It is a way around looking, and it is the easiest button to reach |
| `Tour.tsx`, `Scan.tsx`, `Open all`, `One at a time` | One way to go through a review. The walk replaces both, and the sheet shows all |
| The flowchart on the first screen, `Hide the flowchart` | It says the same on each task. The step row says where you are |
| `StepTrack.tsx` | Dashes without names. Blocks say more in the same space |
| `NeedsPanel.tsx` | The Now card and rows do this on every size |
| `Show terminal` and links to `localhost` away from the computer | They do nothing you can see |
| `Find` and folder paths on the phone | There is nothing to find, and nobody types a path there |
| Plus circles and dragging in Teams on touch | 24 px, and a drag scrolls the page |
| `Looks right` | `Approve` says what it does |
| `in Orca` in texts | You answer here now, or in "the terminal" |
| `shadow-card`, `transition-all` | Depth comes from the surface colour |
| The amber line for tasks that change the same lines | Too early to act on. The merge check warns when it is real |

Not added on purpose: a statistics page for the times, a score, swiping to approve, a light theme, a search on the phone, a button `Keep for the computer`. The list already keeps what you don't finish.
