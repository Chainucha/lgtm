# lgtm: which flow fixes and features are worth building

26 December 2026. Research only. Nothing in the lgtm folder was changed and its tests were not run.

**How to read this**

- **Read** means I read the code or opened the page. **Inferred** means I concluded it myself.
- Most web pages came through a reading tool that summarises them, so numbers from the web passed through that tool. Check a number at its link before you publish it.
- I had no timings from real lgtm tasks. Every claim about time saved is inferred. Feature 6 would replace those guesses with facts.
- Cost is the size of the change: small is a few files, medium is a new part with tests, large is a new area.

## Short answer

lgtm already has much of what people ask other tools for: one board for all projects, tasks that wait for each other, proof per decision, and a merge that is tested first. The biggest gaps are not more agents. They are these three:

1. When a program fails, lgtm often treats it as if the work failed, so you pay with extra test runs and sometimes a second yes.
2. When your own terminal stops during Do, nobody notices.
3. Nothing reaches your phone. You have to go and look.

If only three things get built, take flow fix 1, flow fix 2 and feature 1.

## Flow fixes, most valuable first

### 1. A program failure stays at its own step

**Build:** When Orca, a terminal or Git fails, try the same step again after a short pause, and after the second time stop there with the reason. "Try again" then repeats only that step. Merge goes back to Test together in one case only: the main branch got other commits.

**Why (read):**
- `src/core/task.ts:173` protects only Test together from this. In Check, Code review and Merge, a program failure goes to the step named in `if_fails`.
- If the Code review terminal closes after your yes (`src/server/driver.ts:193-197`) or does not start within a minute (`driver.ts:149-156`), the task goes back to Do. Then come Check and your check again. Nobody had judged the work.
- "Try again" has the same problem (`task.ts:290-293`).
- Your known case has the same cause. Unsaved work blocks the merge (`src/folders/merge.ts:77-82`), the task goes back to Test together (`src/core/loop.ts:41`), all checks run, the merge fails again, and only then does it stop. After you clean up, "Try again" runs all checks once more. The same work can get four full check runs: Check, then Test together three times.

**Cost:** small.

**Risk:** Two tries straight after each other are used up in seconds while Orca is closed, so the pause matters. `moveMain` must also report "main moved" and "unsaved work" as two different results. Today both are plain errors.

**It worked when:** A test closes the reviewer's terminal after the yes and the task never returns to Do. A second test blocks the merge with an unsaved file, and the checks run once in Test together, not three times.

### 2. Notice when Do has stopped

**Build:** While a task is at Do, watch the state of its chat. If the chat is closed, stopped or idle for some minutes without `lgtm done`, remind it once. If that does not help, turn the card amber and say why, including a usage limit.

**Why (read):**
- After the work is given to your terminal, `driver.ts:228` does nothing more, because Do has no agent of its own.
- `src/core/alert.ts:13-15` needs a last sign of life to turn a task red, and Do never has one.
- `src/web/work.ts:21-25` moves the task to "needs you" only when the chat waits for an answer. A chat that is idle or stopped leaves the card under Working.
- The usage limit is only read from agents that lgtm started (`driver.ts:163-172`).
- The page already knows the state of each chat, so most of the information is there.

An extra source is available if Orca's state is not enough. Claude Code can call a local address when a turn ends, when it ends with an error such as a rate limit, and when a session closes ([hooks](https://code.claude.com/docs/en/hooks.md)).

**Cost:** small to medium.

**Risk:** You may be talking with that chat, or it may wait for helpers. Do not remind it while helpers work or shortly after you typed. A reminder uses a few tokens, so send one at most.

**It worked when:** A test ends the chat during Do and the card turns amber with the reason. In real use, no task stays at Do overnight without a mark.

### 3. Look for merge trouble before your yes

**Build, part A:** When a task reaches your check, ask Git whether it clashes with the main branch, and whether unsaved files in the main folder are in the way. Show the file names on the review page.

**Build, part B, later:** Run Test together while you read. Keep the result if neither the work nor the main branch changed by the time you say yes.

**Why (read):**
- Nothing happens during your check (`driver.ts:221`).
- A clash is only found after your yes (`merge.ts:39-46`). It sends the task to Do, through Check, and back to you.
- lgtm already uses the Git command that can answer this without touching a folder (`merge.ts:36`).

**Cost:** part A small, part B medium.

**Risk:** Part A is only true at that moment, so the real merge must still check. Part B wastes a test run when you ask for changes, and it holds up checks of other projects because they share one queue.

**It worked when:** The number of times a task returns to Do because of a clash after your yes drops to almost none.

### 4. Do not run the same checks on the same files twice

**Build:** If the merged files are identical to the files that Check already passed, with the same commands, reuse that result and say so on the page. If identical files fail in Test together, report a difference in the surroundings and do not send the work back to Do.

**Why (read):**
- `runTogether` always runs everything again (`driver.ts:85-99`), also when the main branch has not moved since the task began.
- `versionOf` already gives a name to the exact content of a folder (`src/folders/snapshot.ts:36-37`), so comparing is easy.
- The failure text in `driver.ts:98` always blames the newest main branch, even when nothing there changed.

**Cost:** small to medium.

**Risk (inferred):** Files that Git ignores, such as `.env`, and installed packages are not part of that name. Test together uses a clean copy, so it can find a forgotten file that the normal folder hides. Make it a setting per project and leave it off for a project where that matters.

**It worked when:** The history shows one check run, not two, for a task whose main branch did not move, and no reused result later proves wrong.

### 5. Catch small mistakes at `lgtm done`

**Build:** Refuse `lgtm done` once when files are not committed. When a worker names a test or picture that does not exist, send that back to the worker before the task reaches you.

**Why (read):**
- `lgtm done` records the step as passed first and warns about uncommitted files afterwards (`src/server/commands.ts:221-226`). If the chat ignores the warning, you find it on the review page and need a full extra round.
- A wrong test name becomes `missing` (`src/checks/checks.ts:53-58`). The worker is not told (`src/core/proof.ts:34-41`), and you see a decision without proof.

**Cost:** small.

**Risk:** Some files are left out on purpose. Refuse once, then accept with a reason. Do not loop on a missing test name: one return, then show it to you.

**It worked when:** You almost never ask for changes only to get a commit or a corrected test name.

### 6. Say what a task really waits for

**Build:** Show "waits for the checks of <project>, task <n>" when that is the reason, with the time since it began.

**Why (read):** Checks of all projects run one at a time (`driver.ts:59-66`). That is a sensible choice for one PC. But the code that explains a wait does not know about this queue (`src/server/review.ts:134-142`, `commands.ts:107-111`), so the page says Check starts next while it may wait for another project.

**Cost:** small.

**Risk:** almost none.

**It worked when:** Every waiting card names a reason that you can check.

### One choice that is yours, not a fix

Code review always runs after your check, and the rule refuses another order (`loop.ts:76-78`). So whatever the reviewer finds costs you a second look. Turning it around saves your time and costs tokens on work you may reject. I would keep the order and build feature 2, which makes the second look short. If the second look still annoys you after that, allow the other order per team.

## Features, most valuable first

### 1. A message on the iPhone when it is your turn

**Build:** Make the lgtm page installable on the Home Screen and send Web Push from lgtm itself. Start with four events: ready for your check, stopped, a question, and Do has stopped. One message per task, where a new one replaces the old one. Tapping it opens that task. Show the number that needs you on the icon.

**Why:**
- lgtm has no app manifest, no service worker and no notification code (read: a search of `src/web`). A hidden page asks for news every 30 seconds (`src/web/api.ts:11`), and iOS pauses pages in the background (inferred).
- Apple supports this from iOS 16.4 for pages on the Home Screen, without a developer account ([WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)). From iOS 18.4 it also works without a service worker ([WebKit](https://webkit.org/blog/16535/meet-declarative-web-push/)).
- Claude Code has its own phone messages through Remote Control ([docs](https://code.claude.com/docs/en/remote-control.md)). They know about chats, not about lgtm's steps. One user on Windows 11 reported that they never arrived, and the report was closed without an answer from staff ([issue 60383](https://github.com/anthropics/claude-code/issues/60383)).

**Cost:** medium.

**Risk:** Too many messages and you switch them off. Give each kind its own switch, and add quiet hours. Keep the text to the task number and the kind of event unless you choose otherwise. Messages may arrive late or not at all, so the page stays the truth.

**It worked when:** The time between "ready for you" and your first look gets shorter, and after two weeks the messages are still on.

### 2. Show what changed since you last looked

**Build:** Remember the commit when you approve or ask for changes. Next time, open with only the difference since then. Keep a decision marked as seen when its proof and files did not change.

**Why (read):**
- Every new version starts with nothing seen (`src/web/review/ReviewPage.tsx:75-76`).
- The list of changes always starts from the beginning of the task (`src/web/review/Changes.tsx:13`).
- Asking for changes stores no commit (`task.ts:280-289`).
- Devin added viewed marks to its review ([notes](https://docs.devin.ai/release-notes/2026.md)) and Conductor lists historical diffs ([changelog](https://www.conductor.build/changelog.md)).

**Cost:** medium.

**Risk:** A small change can break something you marked as seen. Always show which files changed, and keep a clear link to the full difference. High-risk decisions should start unseen every time.

**It worked when:** Your second look at a task takes clearly less time than your first.

### 3. Answer from the phone

**Build:** A text box for the open question on the review page. It saves the answer as a decision and wakes the terminal. Also add an optional reason to "Try again".

**Why (read):** A question only says that it waits in Orca (`src/server/review.ts:166`), and no address in `src/server/app.ts` accepts an answer. "Try again" always sends an empty reason (`src/web/review/Decide.tsx:59-77`), although the server accepts one (`app.ts:142-145`).

**Cost:** small.

**Risk:** An answer can cross with one typed in the terminal. Accept it only while the same question is open. Permission questions from Claude Code are a different thing: leave those in Orca or Remote Control.

**It worked when:** A question gets answered without going to the PC.

### 4. A guard for the tests themselves, without an agent

**Build:** Compare the list of tests with the last passed run on the main branch. Show removed tests, newly skipped tests, and changed test settings beside your decision. Later, if it proves useful: run the named new test against the old code and show whether it fails there.

**Why:**
- "Proven" means that a test with that name passed (`proof.ts:18-24`). lgtm does not notice when a test was deleted, skipped or weakened. It keeps only counts of passed and failed tests, although the test report has names and skips (read).
- In a test made to tempt models into cheating, they often did. Claude models mostly did it by changing the tests ([ImpossibleBench](https://arxiv.org/html/2510.20270v1), October 2025, older models and artificial tasks).
- A study of 86,156 test changes by coding agents found that about 80% had weak or no clear checks in them ([preprint, June 2026](https://arxiv.org/abs/2606.18168); I read only the abstract page).

**Cost:** first part small to medium, second part medium to large.

**Risk:** Tests are often renamed or removed for good reasons, so show it and do not block. A new test can fail on old code for a silly reason, such as a missing file, so the second part gives a hint and no proof.

**It worked when:** It shows a real removed or skipped test that you would have missed, with few false alarms.

### 5. A "Later" list

**Build:** Keep a task with its decisions without starting it, also when the project is full. One tap makes it ready to start.

**Why:** A project takes three open tasks, and a fourth is refused (`src/core/schedule.ts:69-74`). A start needs an Orca terminal (`commands.ts:151-152`). So a finished discussion that can't start yet lives in your head or in an old chat (inferred). [Backlog.md](https://github.com/MrLesk/Backlog.md) has drafts for this.

**Cost:** small to medium.

**Risk:** It becomes a second to-do list that nobody cleans. Keep it to one short list per project without dates, labels or priorities. The code may have changed when you start, so show how old an entry is.

**It worked when:** Entries get started or deleted within a few weeks, and you stop keeping old chats open as reminders.

### 6. A few honest numbers per task

**Build:** On a finished task show: time it waited for you, number of rounds, minutes of checks, and time from start to merge. Add a small overview for the last 30 days. Tokens come later, as an estimate.

**Why:** The history already stores the time, step and result of each event, and the evidence stores seconds per check (`src/store/store.ts`, read). No agent is needed.

**Cost:** times small, tokens medium.

**Risk:** Numbers invite chasing them. Show them per task as an explanation, and never as a score.

**It worked when:** One of these numbers decides what gets built next. If none does in two months, remove the page.

## Don't build

| What | Why not |
|---|---|
| Teams of agents on one task | Experimental, off by default, and about seven times the tokens in plan mode ([costs](https://code.claude.com/docs/en/costs.md), [agent teams](https://code.claude.com/docs/en/agent-teams.md)). It also breaks your limit of two agents |
| More reviewer agents, or an AI judge for cheating on tests | More tokens and more for you to read. On the harder tasks in ImpossibleBench, AI judges caught only 42 to 65% |
| An automatic yes | Your yes is the point of lgtm. 296 pull requests that passed their tests were accepted by maintainers about 24 points less often than the tests suggested ([METR, March 2026](https://metr.org/notes/2026-03-10-many-swe-bench-passing-prs-would-not-be-merged-into-main/)) |
| Cloud agents or cloud schedules | They work on a clone of the repository on a company's servers, and Claude's version makes branches there ([docs](https://code.claude.com/docs/en/routines.md)). That conflicts with your no-push rule |
| Claude Code's background agents as the base for lgtm | A research preview that may commit and push by itself ([docs](https://code.claude.com/docs/en/agent-view.md)). The row texts also cost an AI call per turn |
| A native iPhone app | Web Push needs neither a developer account nor an app store |
| iMessage | Claude's iMessage channel needs a Mac ([docs](https://code.claude.com/docs/en/channels.md)) |
| Your own ntfy server | One more server to look after. On iPhone it still needs the public ntfy server to wake the phone |
| Your own checkpoints or undo | Git commits already do this. Claude Code's own checkpoints miss files changed by shell commands ([docs](https://code.claude.com/docs/en/checkpointing.md)) |
| A workflow with written specifications | A hands-on test found the documents long to review, and a small bug grew into 4 stories with 16 criteria ([Böckeler, October 2025](https://www.martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html)). Your decision list does this job in fewer words |
| Beads as task store | Good for agents that share work, but it needs its own database and got heavier this year ([Thoughtworks, November 2026](https://www.thoughtworks.com/radar/tools/beads)). lgtm has its own store |
| Several check runs at once by default | The queue exists because two runs slow the PC and disturb each other. Fixes 1 and 4 remove runs, which is better |
| Exact token counts from transcripts | See question 5. The format is internal and changes |
| A score, lines of code or number of commits | See question 5 |

## Findings per question

### 1. What other tools offer

| Tool | What it has that lgtm lacks | Worth copying? | Confidence |
|---|---|---|---|
| Conductor | iPhone app and remote control (October to December 2026), spending view (November 2026), to-dos that [block a merge](https://www.conductor.build/docs/reference/todos) | The phone part. Its to-dos are close to your decisions | Medium: I read titles in the changelog, not the details |
| Claude Code | Agent list with "needs input" first, phone messages, remote control, hooks | Hooks for fix 2. Remote Control for chats | High |
| Devin | Viewed marks, automatic fixing of review findings as a separate switch, trial mode for automatic approval | Viewed marks | High that they exist, low on how well they work |
| Cursor, now called Grok Build | Screenshots, videos and logs as proof, a phone app, a spending limit ([docs](https://docs.grok.com/build/agents-window/cloud-agent)) | Video as proof, much later | High that they exist |
| GitHub Copilot | An agent that repairs failed checks, clashes and review remarks up to the merge ([docs](https://docs.github.com/en/copilot/concepts/agents/coding-agent/about-coding-agent)) | No, it works on GitHub | High |
| Codex | Schedules whose results land in a list with unread marks. For local files the PC and app must stay on ([docs](https://learn.chatgpt.com/docs/automations)) | No | High for schedules. I did not check the rest |
| Factory | Missions with milestones and tests along the way. Its own docs say they are being phased out ([docs](https://docs.factory.com/cli/features/missions)) | No, and a warning about big automatic plans | High |
| Backlog.md | Drafts, a "waiting for you" list, a definition of done | Drafts, as "Later" | High |
| Claude Squad | Little. It needs tmux ([repository](https://github.com/smtg-ai/claude-squad)) | No | High |
| Vibe Kanban | It stopped in April 2026 for lack of a business ([post](https://vibekanban.com/blog/shutdown)) | See below | High |
| Nimbalyst (was Crystal) | Phone app and a board for chats. The source is [its own maker](https://nimbalyst.com/blog/vibe-kanban-after-bloop-whats-next/) | Nothing new | Low |
| Spec Kit | Fixed document steps ([repository](https://github.com/github/spec-kit)) | No | High |
| Sculptor | Not checked, its pages did not open | Unknown | None |

**What users praise and complain about.** The best evidence is from Vibe Kanban. When it changed its screen, users asked for the old board back, objected to a forced login, reported lost tasks, and disliked a big change inside a small update ([issue 2687](https://github.com/BloopAI/vibe-kanban/issues/2687)). Other popular [requests](https://github.com/BloopAI/vibe-kanban/issues?q=is%3Aissue+sort%3Areactions-%2B1-desc) were tasks that depend on each other and one board for all projects. lgtm has both. The lesson for lgtm is to stay local, keep the board calm, and never lose a task. Confidence: medium, because people who open issues are not all users.

I found no good public complaints about Conductor, Devin, Factory or Sculptor. I also found no data on which features people switch off.

### 2. Where agent loops fail, and where lgtm is exposed

| Known problem | Source | lgtm today |
|---|---|---|
| Repeating steps (15.7% of traces) and not knowing when to stop (12.4%) | [MAST](https://arxiv.org/html/2503.13657v3), 1,642 traces, older models. Medium | Limited tries protect it. Repeats come from lgtm itself: `task.ts:173`, `driver.ts:85-99` |
| Checks that are missing (8.2%) or wrong (9.1%) | Same | lgtm runs the checks itself, which is strong. Open: what the tests check, `proof.ts:18-24` |
| Stopping too early (6.2%) and calling it finished | Same, and [Anthropic, November 2025](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents). High | Check catches false "done". Nothing catches silence at Do, `driver.ts:228` |
| Changing tests to pass | ImpossibleBench. Medium | Open: feature 4 |
| Agents praise their own work, and a separate judge pays only for hard tasks | [Anthropic, March 2026](https://www.anthropic.com/engineering/harness-design-long-running-apps). High for their case | You are the judge, and Code review is separate. Quick, which skips it, is right for small work |
| Too many steps for a small job | Böckeler. Medium, one person's test | Quick exists. The planning agent starts without the talk you just had. A short handover helps (`src/core/brief.ts`) |
| Saying yes without looking | Users accept 93% of permission prompts, and Anthropic links this to tiredness ([March 2026](https://www.anthropic.com/engineering/claude-code-auto-mode)). High for the number, inferred for lgtm | Every needless second yes trains you to click. Fix 1 and feature 2 |
| More output but less stable software | [DORA 2025](https://cloud.google.com/blog/products/ai-machine-learning/announcing-the-2025-dora-report), nearly 5,000 answers in a survey. Medium. I found no 2026 report | Test together before the merge is the right protection |

An article on tiredness from constant decisions ([Stack Overflow, May 2026](https://stackoverflow.blog/2026/05/21/coding-agents-are-giving-everyone-decision-fatigue)) fits your situation, but it is mostly opinion and never measures it. I did not base a fix on it.

### 3. The loop, step by step

| Step | Who waits, or what happens twice | Fix |
|---|---|---|
| Start | A fourth task is refused, so you must remember it | Feature 5 |
| Plan | An agent starts fresh after you already decided in the chat. The run log mentions about 6 minutes | A team without Plan is already possible. No new build |
| Do | Can stop unseen | Fix 2 |
| Check | Waits in a queue you can't see. A program failure returns to Do | Fixes 6 and 1 |
| You check | Nothing runs. After a small change you read everything again | Fix 3, feature 2 |
| Code review | A closed terminal costs a second yes. Real findings cost a second look | Fix 1, feature 2 |
| Test together | Runs again on files that already passed | Fix 4 |
| Merge | Unsaved work is found last and costs more check runs | Fixes 1 and 3 |

**Waits that have a good reason, so leave them:** two agents at most, one check run at a time, and database tasks one after another. That last one also waits while the first task only waits for you (`schedule.ts:47-60`). The shared database is a real reason.

**A possible false alarm (inferred):** the first task of a project uses the normal folder (`src/folders/place.ts:15`), which may have an `.env` file. Test together uses a clean copy and leaves that file out by default (`src/server/main.ts:92-98`). A test that needs it passes alone and fails together, and the text blames the main branch.

**A second small one (read):** two tasks from one chat can both wake that chat, because nothing checks whether the terminal is busy.

Confidence: high for what the code does, low for how often each case happens.

### 4. Reaching your iPhone

| Way | What leaves the computer | Cost and accounts | Verdict |
|---|---|---|---|
| Web Push from lgtm | The encrypted message goes through Apple. Apple sees the time, size and address, not the text ([RFC 8291](https://www.rfc-editor.org/rfc/rfc8291.txt)) | Free, no new account | **First choice** |
| Claude Remote Control | The chat goes through Anthropic, as it does already | Part of a Claude plan. The terminal must stay open | Good addition for chats |
| Pushover | The text goes through Pushover's servers | $4.99 once per kind of device, after a 30-day trial. Account and app ([pricing](https://pushover.net/pricing)) | Backup if Web Push proves unreliable |
| ntfy, own server | A message number and a scrambled topic address go to ntfy.sh. The phone then gets the text from your server ([docs](https://docs.ntfy.sh/config/)) | Free, one more server and app. It lists [iPhone problems](https://docs.ntfy.sh/known-issues/) | Not worth it |
| iMessage | Not possible from Windows this way | Needs a Mac | No |

**What a builder needs to know (read):**
- The page must be opened from the Home Screen, and permission must follow a tap. Your Tailscale address has HTTPS, which this needs.
- The PC only sends out to Apple. Nothing on the internet needs to reach the PC. The phone needs Tailscale on only to open the page (inferred).
- A topic of up to 32 characters lets a new message replace a waiting one. A 410 answer means the phone's address expired ([Apple](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers.md)).
- Every push must show something. A number on the icon alone is not allowed as a push, and the number needs the notification permission ([WebKit](https://webkit.org/blog/14112/badging-for-home-screen-web-apps/)).

Confidence: high for the rules, not tested on a real phone. Search results also mentioned bugs with the icon number and with replacing messages. I did not open those reports. Try one test message on the iPhone before building the rest.

### 5. Does lgtm help?

**Worth showing**

| Number | What it tells you | Where it comes from |
|---|---|---|
| Time waiting for you, per task | Whether messages help. This is the main one | `history` |
| Rounds per task, and why it went back: you, checks, reviewer or a program | What to fix next. "Program" should go to zero after fix 1 | `history` |
| Check minutes per task | Whether fix 4 pays | `evidence` |
| Fixes needed within two weeks after a merge | Whether the yes was right | One tap to mark a task as a repair of an older one |

**Misleading**
- Tasks per week, lines and commits: smaller tasks make them rise. DORA warns against turning numbers into goals and against using a single one ([guide](https://dora.dev/guides/dora-metrics-four-keys/)).
- The share of proven decisions: a weak test counts as much as a good one.
- Your feeling of speed: in a 2025 study, experienced developers felt about 20% faster with AI and were 19% slower. It covered 16 people with older tools, and the authors now call it out of date ([METR](https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/)).
- Time waiting for you without looking at the hour: nights and weekends count too. Use the middle value, not the average.
- Dollars: Claude Code's figure is an estimate from list prices and not what a subscription costs you.

**Tokens per task without an agent: yes as an estimate, no as an exact number.**

- Claude Code's transcripts hold token counts, but the docs call the format internal and say it changes between versions. Files are deleted after 30 days by default ([sessions](https://code.claude.com/docs/en/sessions.md)). Confidence: high.
- One answer is stored as several lines that each repeat the same count, so adding all lines gives roughly double or more. Count each message ID once, across all files ([issue 91775](https://github.com/anthropics/claude-code/issues/91775), open, seen up to version 2.1.353). Confidence: medium.
- Output counts are unsure. The official [SDK docs](https://code.claude.com/docs/en/agent-sdk/cost-tracking.md) say the count on each message is only a placeholder. One [report](https://github.com/anthropics/claude-code/issues/28197) found stored counts 10 to 17 times too low. A newer one found most of them right. I trust the newer one more, but not enough to build on.
- A better way is Claude Code's own usage reports, sent to a local address ([monitoring](https://code.claude.com/docs/en/monitoring-usage.md)). lgtm can receive them as JSON, and can label each agent it starts with a task and step. Confidence: high that it exists, not tried with Orca.
- Do is the weak spot. It runs in your long chat, so lgtm can only count what that chat used between the start and end of Do. Your other talk in that time counts too (inferred).
- The reports include your account's email address by default. lgtm should throw that away.

**One habit saves tokens without any build:** long chats send their whole history again with each request, and the docs advise clearing between tasks ([costs](https://code.claude.com/docs/en/costs.md)). Do runs in the chat where you discussed, so a fresh chat per task is cheaper. The handover from lgtm helps with that.

## What I could not check

- How often each problem happens in your real use. I did not read lgtm's data or your chats, as told.
- Whether Web Push and the icon number work on your iPhone.
- Whether Orca lets lgtm set the label for usage reports on the agents it starts.
- Sculptor, Codex beyond schedules, and what users think of Devin and Factory.
- The full DORA report was too large to open. I used its official summary.
- Whether lgtm's test suite passes. I had no way to run it.
