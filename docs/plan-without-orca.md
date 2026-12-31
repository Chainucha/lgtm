# Plan: lgtm runs beside Orca, not in it

Written on 30 December 2026, for issue #17.

## Decided after this plan was written

- lgtm gets PR 1, 2 and 3. PR 4 is not built. Orca stays your main terminal, with its list of chats, **Show terminal** and the plugin. Only the processes become separate, so nothing that lgtm runs ends with Orca.
- `src/host/orca.ts` stays for the list of chats, opening the page, showing a terminal and, until PR 2, waking your chat.
- **Show terminal** for an agent opens an Orca terminal that runs `claude attach <id>`, in the workspace of the task's chat. When Orca doesn't answer, the page gives you the command to copy.
- An agent of lgtm belongs to its task by its chat id. It never shows as a chat of its own on the board or on the page Agents.
- lgtm keeps a list of the agents that it started, in the table `agents` of its database. Only what stands there counts as an agent of lgtm, never what its name looks like. So a chat of yours named "lgtm 17 fix the queue" stays on the board, and a second lgtm with a home of its own keeps its agents.
- An open task can hold an agent in the old shape, `{ terminal, pane }`. lgtm treats that agent as gone, so the step gets its second try. Ended tasks with the old shape stay readable.
- A model for each step comes next, so `host.startAgent` keeps its `model`. It wins over the model in the agent's file. That was tried on 30 December in print mode.

## What changes

lgtm starts its agents with `claude --bg`, wakes your chat through a Claude hook, and starts without Orca. The hook runs in every Claude chat, so a task can also belong to a chat outside Orca. The list of chats still comes from Orca and from Claude's own files together, as it does today.

There is one way to run an agent and one way to wake a chat, not an Orca way beside a Claude way.

### What Orca does today, and what takes its place

| Orca does | Takes its place | Tried on 30 December |
| --- | --- | --- |
| Opens a terminal for an agent | `claude --bg --agent <role>` in the folder of the task | Yes. The command came back in 1.9 s. A `code-reviewer` wrote its file in a task copy, not in a worktree of its own |
| Says what an agent does | `claude agents --json --all` | Yes: `busy`, then `idle` with `done` |
| Reads the answer | The transcript of the chat, never cut | Yes |
| Gives an agent more text | `claude stop`, then `claude --resume <id> --bg "<text>"` | Yes, in the same chat, 8.7 s. Without the stop, Claude makes a copy of the chat |
| Wakes your chat | A `Stop` and a `SessionStart` hook with `asyncRewake` | Yes, 3.6 s each time, twice in a row. In background chats only |
| Knows which chat gave a command | `CLAUDE_PID`, which lgtm uses already, and `session_id` in the hook | Yes |
| Lists your chats | Nothing. Orca keeps this, beside `src/host/claude.ts` for chats outside Orca | It runs today |
| Brings a terminal to the front | Orca keeps this. For an agent it opens a terminal with `claude attach <id>` | No |
| Starts lgtm, and shows the page | Start with the computer, and your default browser | No |

Claude also has an inbox for each chat, and a message to it arrived in a test. The docs don't say what a message must look like, so this plan doesn't use it.

## Before the first PR

- [ ] Run `claude` once in each project from a terminal outside Orca, and accept the trust question. Claude outside Orca keeps its own list of trusted folders. Without this, `claude --bg` stops with `Workspace not trusted`.
- [ ] Copy `.lgtm/lgtm.db`.
- [ ] Have no open task when PR 1 or PR 2 goes live. There was none on 30 December.

## Order

```
PR 1  agents ──► PR 2  waking
PR 3  starting
```

| PR | Branches from | Waits for your review |
| --- | --- | --- |
| 1. Agents run with `claude --bg` | main | No |
| 2. A hook wakes your chat | PR 1, because both change `host.ts`, `driver.ts` and `fake.ts` | Yes |
| 3. lgtm starts without Orca | main | Yes |

PR 1 and PR 3 both change `src/server/main.ts`: PR 1 the `host` line, PR 3 `showPage`.

Each PR also updates the README lines about what it changes.

### Unit box for every PR

- [ ] `npm run typecheck` passes.
- [ ] All tests pass, in shards beside each other: `npx vitest run --shard=1/3`, `2/3` and `3/3`. On main it is 1301 tests in 78 files, and 193 s in one run.

## PR 1. Agents run with `claude --bg`

**Depends on:** nothing.

**Files:** new `src/host/agents.ts` with its test, new `scripts/check-claude.ts`, `src/host/{host,orca,fake}.ts`, `src/server/{main,driver,errand,adviser,sessions,app}.ts`, `src/store/agents.ts` with a new step of the database, `src/core/task.ts`, `src/web/ShowTerminal.tsx`, and their tests.

**Data first:** `AgentRef` changes from `{ terminal, pane }` to `{ id, chat }`. `id` is the short one for `claude stop` and `claude attach`. `chat` is Claude's full id, for the transcript and `--resume`.

**Build:**

- [x] `check-claude.ts` first. It does with one short Haiku agent what `check-orca.ts` does today: start, see it work, read the answer, give more text, stop.
- [x] `start` takes the brief with it, so `isReady` and the first `giveWork` go away. The most is still 30,000 characters, because of Windows.
- [x] Pass `--settings '{"worktree":{"bgIsolation":"none"}}'`. Without it, Claude moves an agent that edits files into a worktree of its own, and lgtm would check the wrong folder.
- [x] `look` goes by `status` first: `busy` is working, `waiting` is waiting, `idle` is idle. `busy` with the state `done` or `blocked` is resting: its turn is over, and a command that it started still runs. `idle` is resting for its first ten seconds too, because Claude can go on by itself when a helper reports. A row without a process is idle when its `state` is `done`, and gone when it is `failed` or `stopped`. With `working` or `blocked` it counts as working for up to a minute, because a new agent has no process yet, and Claude starts a crashed one again by itself. One call answers for all tasks of a round.
- [x] `more` stops the agent and resumes it with the text. It fails when Claude answers with another id.
- [x] A resting agent can wait for its own tests, and a reminder would disturb it. So lgtm takes only a whole result from it. After 15 minutes without one it counts as idle. An idle agent that said nothing at all is asked after five minutes. The adviser and the reader of ended tasks go by the same rule.
- [x] The time that the computer slept counts for neither limit.
- [x] After its step, `claude rm` stops an agent and takes it off Claude's list. A command that it left running ends with it. The conversation stays.
- [x] Each start has a name of its own, such as `lgtm 5 Code review 3fa9c1`, because Claude chooses the id itself. lgtm saves the name before the start, and the ids when Claude answers. When the agent is gone for sure, lgtm forgets it.
- [x] An agent on that list that no step, advice or reading uses is a leftover. lgtm removes it within 10 seconds, also after a restart, and before it starts another agent. After a start that was cut off it finds the agent by its name. An agent that starts right now is not a leftover.
- [x] `Workspace not trusted` stops the task and tells you to run `claude` once in that folder. It doesn't try again.
- [x] Agents use `~/.claude`, also when lgtm was started from an Orca terminal. Orca gives its terminals a folder of its own in `CLAUDE_CONFIG_DIR`, and `claude agents` sees only the agents of one folder. Any other `CLAUDE_CONFIG_DIR` counts.
- [x] **Show terminal** for an agent opens an Orca terminal with `claude attach <id>`. When Claude could not attach there, the next click closes that terminal and tries again. Without Orca, the page gives you the command.
- [x] On Windows lgtm starts the `claude.exe` that the `claude.cmd` of npm stands for. A shell in between would read the work text as commands.
- [x] An agent never shows as a chat of its own. The agents of a task are known by their chat ids.
- [x] An agent in the old shape counts as gone.
- [x] Delete the agent functions from `orca.ts`, and `cut` from `Answer`.

**You see:** the steps of an agent run while Orca is closed.

**Verify:**

- [x] Unit: the box above. New tests cover each pair of `status` and `state`, a copy in place of a resume, the trust error, a start that was cut off, and an agent that leaves a command running.
- [ ] Live: `node scripts/check-claude.ts` from Windows Terminal, with Orca closed. Every line says `works`.
- [x] Live: a task of the team Build goes through code review, because Quick has none. The reviewer reads the folder of the task, and `git worktree list` shows no new worktree.
- [x] Live: an agent asks for permission. The card turns amber, and goes on after you answer in `claude attach`.
- [x] Live: restart lgtm while an agent works. The step still ends with its result.
- [x] Perf: the time from the start of an agent until it works, 5 times. It fails when the median is more than 3 s slower. In Orca it was 3.9 s, and 3 more starts failed. In the background it is 5.6 s when Claude's background service is off, and 5.1 s when it runs.

## PR 2. A hook wakes your chat

**Depends on:** PR 1.

**Files:** new `src/cli/listen.ts` with its test, `src/cli/{main,claude-settings}.ts`, `scripts/setup.ts`, `src/server/{post,app,commands,driver}.ts`, `src/core/{task,message}.ts`, `src/store/store.ts`, `src/host/{host,orca,fake,this-terminal}.ts`, `skill/lgtm/SKILL.md`, and their tests.

**How it works:** after each turn, Claude runs `lgtm listen` in the background. When the chat has no open task, it ends at once. Otherwise it waits at the server for a message. Then it prints the message and ends with code 2, and Claude wakes the chat with it.

**Data first:**

- **A chat** is `Task.chat`: `{ id, pid, terminal? }`. `id` is Claude's own and says which chat it is. `pid` is the Claude process that it runs in. `terminal` is Orca's name of its terminal, only for **Show terminal** and the look at the chat. Every new task has a chat, and `Task.terminal` goes away.
- **A listener** is one `lgtm listen`: `{ id, chat, claude, terminal }`. It makes up `id` when it starts and keeps it when it connects again. `claude` is the process that the hook runs in. The server keeps one listener for each process, and the newest one ends the one before.
- **The protocol** is one request, `POST /api/listen`, that the server answers late. The answer `{ text }` holds the message, or `null` when there is nothing to wait for. A lost connection means that lgtm restarts, so the listener asks again with the same `id`. When lgtm is off, the listener looks in the database once: without an open task of its chat it ends.
- **A message** is waiting, taken or read. `taken` is `{ by, pid, at, times }` and is saved before the answer goes out. When the listener `by` asks again, the answer never arrived, so it gets the same message again. `readAt` comes with `lgtm history`.
- **A message that was taken and not read** goes out again at once when the chat was opened again in another process. In the same process it goes out once more, after five minutes, and then no more.
- **The problem** of a message is `closed`, `unsure` (after `/clear`, or an old task without a chat), `not listening` (the chat is idle and has no listener) or `held` (the chat took it, is idle and did not read it).

**Build:**

- [ ] Try it first in a normal chat in Windows Terminal, and in one in VS Code. All tests so far used background chats. When this fails, stop and rethink this PR.
- [ ] `lgtm listen` reads `session_id` from the hook. It connects again when lgtm restarts. The newest one of a chat replaces the one before.
- [ ] A message counts as sent when a listener took it, and as read when the chat runs `lgtm history`. When it isn't read, lgtm sends it again to the next listener.
- [ ] `MessageProblem` becomes `closed`, `not listening` and `held`. `not listening` means that the chat runs but the hook doesn't, and the page says to run `npm run setup`.
- [ ] `npm run setup` writes the skill, the `Bash(lgtm:*)` rule and both hooks. It writes them into `~/.claude` and into every Orca profile there is, so it doesn't matter where you open a chat. Today `~/.claude/settings.json` has no lgtm rule, because setup only wrote to the profile it ran in.
- [ ] Setup removes the `orca orchestration check` rule. It stops when Claude is older than 2.1.257, the first version that resumes a background chat under the same id.
- [ ] Setup keeps your other hooks. There are 2 for `Stop` and 2 for `SessionStart` today.
- [ ] Delete from `post.ts` the search for a chat by its terminal and processes, and delete `wake`, `isRead` and `terminals` from the host.

**You see:** a task that you start in any terminal wakes that chat for its next step.

**Verify:**

- [ ] Unit: the box above. New tests cover a restart of the server, two listeners, a message that was taken but not read, and `/clear`.
- [ ] Live, in Windows Terminal: start a task with `/lgtm` and leave the chat idle. It goes on by itself within 10 s.
- [ ] Live: close the chat, answer a question on the page, and open the chat again with `claude --resume`. It gets the answer without a word from you.
- [ ] Live: leave half a sentence in the prompt when the message comes. The sentence is still there, and it was not sent.
- [ ] Live: press Esc during a step. The reminder still arrives.
- [ ] Live: the same first test in an Orca terminal.
- [ ] Perf: the time from the message until the chat works, 5 times. Measure main first. It fails above 10 s, or when a chat without a task keeps a `lgtm listen` process.

## PR 3. lgtm starts without Orca

**Depends on:** nothing.

**Files:** `src/server/main.ts` (`showPage`), new `src/cli/browser.ts`, `src/cli/{restart,serve,environment}.ts`, `src/start-server.ts`, `scripts/setup.ts`, and their tests. The plugin stays.

**Build:**

- [ ] `npm start` opens the page in your default browser. The code is in `src/orca-plugin/worker.ts` already. An error must not print the address, because the token is in it.
- [ ] `npm run setup -- --with-computer` starts lgtm when you sign in to Windows, without a window. Try the Startup folder first, because it needs no administrator.
- [ ] `lgtm restart` starts the server itself, and no longer leaves a file for the plugin.
- [ ] The plugin stays, as a button that starts lgtm. lgtm doesn't need it.

**You see:** sign in to Windows, open the page, and lgtm is there.

**Verify:**

- [ ] Unit: the box above.
- [ ] Live: sign out and in again with Orca closed. The page opens within a minute, and no window stays open.
- [ ] Live: run `lgtm restart` in Windows Terminal and close the window. lgtm still runs. Repeat it in an Orca terminal, because Orca ends everything that a terminal started.
- [ ] Live: `lgtm stop`. lgtm stays off until you start it or sign in again.
- [ ] Perf: the time from `lgtm restart` until "lgtm is live", 5 times. Measure main first. It fails when the median is slower, because the wait of up to 10 s for the plugin is gone.

## PR 4 is not built

It would have taken the list of chats from Claude's files alone, and deleted `src/host/orca.ts`. Orca stays the main terminal, so its list of chats, "Finished, not looked at yet" and **Show terminal** for your own chats stay too.

## What is not proven

- The hook in a normal terminal chat and in VS Code. PR 2 begins with that.
- What an agent in the background says when it reaches the usage limit. lgtm reads that text to know when to go on.
- A start with Windows that shows no window.
- Mac and Linux. All tests ran on Windows 11 with Claude Code 2.1.358.
- Claude's session files and transcripts have no fixed format. lgtm reads them today too, but after PR 1 the answers of its agents have no other source. `check-claude.ts` finds a change after an update.
