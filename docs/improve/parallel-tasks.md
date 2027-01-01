# Plan: tasks that really run side by side

Written on 30 December 2026, from the code at `9913571` and the history of eight tasks. Part 3 is built.

**Goal:** tasks that don't need each other run at the same time, and approved work lands without going around again.

## How it will work

1. **Start.** `lgtm start` saves the decisions, a handover and the branch your chat is on.
2. **Work.** lgtm makes a worktree from that branch. Plan runs there, and then a new chat does the Do step there.
3. **Finish.** After your yes, lgtm tests the work and merges it back into that same branch on this computer.
4. **Pull request.** If the setting says so, lgtm pushes the branch and opens a pull request. You merge it on GitHub.

lgtm stays the one that decides what runs when. The chat where you type `/lgtm` only starts tasks.

## The tasks

| Task | Waits for | Size |
|---|---|---|
| 1. A link needs a reason | nothing | small |
| 2. Run a failed check once more | nothing | small |
| 3. Start from your branch, merge back into it | nothing | large |
| 4. Pull request for a feature branch | 3, because it needs the saved branch | small |
| 5. Send clashing work back early | 3, because it needs the saved branch | small |
| 6. An own chat for each Do | 3, because it needs the handover and the worktree | medium |

Tasks 1, 2 and 3 start together. Tasks 4, 5 and 6 start together once 3 is merged. 5 and 6 both change `driver.ts`, so a small clash is possible. That is no reason for a link.

### 1. A link needs a reason

**Why:** on 28 December a chat linked three independent tasks in a row. One waited over 3 hours for nothing.

- `--after "3 | uses its new table"` is the only form. Without a reason, `lgtm start` and `lgtm link` refuse.
- The card and the task page show the reason.
- The text for Do no longer says to link the rest of a split task to this one (`forMain` in `brief.ts`).
- The link commands that the page offers to copy get the reason too (`LinkCommand.tsx`, `Path.tsx`).

**Done when:** a link without a reason is refused, and you can read on the card why a task waits.

### 2. Run a failed check once more

**Why:** three checks failed on 30 December, mostly on time limits while the laptop was busy. Each sent finished work back to Do.

- When a check fails, or the site doesn't start, lgtm runs only that check once more on the same files. Only the second failure counts.
- If it passes the second time, the page says "Passed on the second run", so an unreliable test stays visible.
- This also goes for Test together.

It covers every failed check, not only time limits, because a time limit inside a test looks the same to lgtm as a real failure.

**Cost:** a real failure takes one more run of that check.

**Done when:** a check that fails once and then passes doesn't send the task back, and one that fails twice does.

### 3. Start from your branch, merge back into it

**Built** on 31 December 2026. [Where a task works](../guide/tasks.md#where-a-task-works) describes it.

**Why:** a new copy always starts from the main branch at origin, and the first task works in your own folder on whatever branch that has. One task was thrown away because of that.

- `lgtm start` saves the **target branch**: the branch of the folder you start from, or of the folder in `--project`. `--into name` chooses another. A folder without a branch means the main branch.
- Every task gets its own worktree, also the first one. It starts from the newest commit of the target branch on this computer. For the main branch lgtm asks origin first.
- `--handover "text"` is required. It holds what the decisions don't say: what was rejected and why, which files matter, what you care about. lgtm keeps it in its database, so it never lands in a commit. Plan and Do both get it.
- `lgtm start` stops when your folder has uncommitted changes and lists them, because the worktree would not have them. `--leave` goes on without them.
- Test together, Merge, the changes on the page and the clash warning all use the target branch. Today about 20 places in `copy.ts`, `merge.ts`, `origin.ts` and `landings.ts` ask for the main branch.
- The start message and the task page say "Merges into ...".
- When the target branch is gone, the task stops and asks you.

Tasks that are open during the update keep the main branch and the folder they have. The new fields are optional, so the database keeps its version.

**Cost:** the first task of a project now also waits for its packages to install. That took one to two and a half minutes for the copies so far.

**Done when:** a task started on a feature branch begins with that branch's code and ends in it, and the main branch and your own folder's unsaved work are untouched.

### 4. Pull request for a feature branch

After the local merge, the project's setting decides:

| Setting | Target is a feature branch | Target is the main branch |
|---|---|---|
| Merge on this computer | nothing more | as today |
| Merge here and push, or Push the branch only | push the feature branch | as today |
| Pull request | push it, and open a pull request to the main branch or use the open one | as today |
| By hand | lgtm merges nothing | as today |

- The task is done once the pull request is there. lgtm never merges the pull request of a feature branch, also when the setting says "when the checks are green".
- When the push or GitHub fails, the local merge stays and **Try again** repeats only that part.

**Done when:** two tasks on one feature branch end in one pull request.

### 5. Send clashing work back early

**Why:** two tasks waited 39 hours for a yes. Meanwhile main moved, both clashed, and landing them took about 3 hours each.

- lgtm looks for a clash with the target branch before Check, and while the work waits for your yes.
- When it clashes, lgtm sends it back to Do by itself, with the names of the files. You no longer press for it.
- When it doesn't clash, nothing happens. Test together already tests it with the newest code.

**Done when:** work that starts to clash while it waits is back in Do without you.

### 6. An own chat for each Do

**Why:** three tasks shared one chat on 30 December, so their Do steps took turns.

- When Do starts, lgtm opens a new Claude chat in the task's worktree and gives it the step. It reads the decisions, the handover and the plan.
- The chat stays open until the task ends, so what Check or Code review finds goes back to the same chat.
- Its questions show on the page and in its terminal. You can talk to it there.
- Do chats count in "Agents at once". One that waits for your answer doesn't.

**Try first:** whether a new terminal can start working without someone pressing a key. Claude may ask to trust the new folder, and its permission mode may differ from yours. If this doesn't work, the design of this task changes.

**Cost:** each chat loads your rules and skills again, and uses memory.

**Done when:** two tasks started from one chat are in Do at the same time, in two terminals.

## Settings to change now

- **Agents at once: 3** instead of 6. The laptop has 16 GB, and checks failed because it was busy.
- **lgtm project: Merge here and push to origin.** With a pull request, each merge makes lgtm test the other waiting tasks again. This repository also has no checks on GitHub, so every pull request would wait for you.

## Left out on purpose

- One test run for several approved tasks.
- Several check runs at once.
- A "Feature is ready" button, and lgtm merging feature branches into the main branch.
- Fix tasks for checks that fail on GitHub.

Look at these again after about ten tasks with the new way.
