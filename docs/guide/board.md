# Use the board

This guide describes the pages of lgtm and how to review a task. To install lgtm and run a first task, start with the [README](../../README.md).

![The board, with the tasks that need you as large tiles, what is at work beside them, and finished work folded away.](pictures/board.png)

## The pages

| Page | What it is for |
|---|---|
| **Work** | All tasks and Claude chats, with what needs you first |
| **Queue** | The tasks that wait until their project has room |
| **Agents** | Who works right now, and the helpers that each chat started |
| **Teams** | The steps of each team, and who does each step |
| **Lessons** | What earlier tasks taught |
| **Statistics** | How long your tasks took, what needed a fix, and what they used |
| **Settings** | All settings, for lgtm and for each project |

On a computer the pages are in the sidebar, with your open work below them. The button at the top of the sidebar hides that list. In a window below 1280 px only the icons are left. On a phone the pages are in a bar at the bottom, and Statistics is in the menu of **Settings**.

### Work

Work has three forms on a computer. It opens in the one you used last.

**Board** shows your tasks and all your other Claude chats, in Orca and outside it. **View** changes how the board is grouped:

- **Importance** is the default. What needs you takes two thirds of the board, with one tile for each task. Beside it is what is at work. Below that are three lines you can open: what waits for its turn, finished chats, and older work.
- **Project** and **Team** show your work as cards on a canvas. A card that needs you has a coloured frame and a picture of its page. Work that goes on without you shows its steps instead. Zoom in, and a card shows more of its steps, and its buttons. Click a card to open it in place. Drag cards where you want them, add notes, and press Ctrl+Z to undo. While the sidebar is open, what waits for you is only there, so each task shows once.

Nothing on the board moves while your mouse is on it. Press N to go to the next task that needs you.

**List** shows all your work in one column. **Show as list** under **View** switches to it and back. A phone always shows this form. New work waits behind a button there, so nothing moves under your finger.

**Order** shows which task waits for which. You see it only while a task waits for another. **Show as text** under **View** shows the same without a drawing. **Show its parts** opens the parts of the task you chose.

lgtm never shows the words of a chat that may be private. See [What lgtm reads](access-and-privacy.md#what-lgtm-reads). lgtm can't bring a chat outside Orca to the front, so it tells you in which folder to look. When such a chat has a task, **Show terminal** on the task page gives you the command that opens it.

### Queue

When a project has as many open tasks as you allow, a new task waits here. lgtm starts it by itself when there is room. There is one list for each project. It shows how many tasks are open, what the limit is, and what each task waits for.

The arrows move a task up or down, and the cross removes it from the queue after you confirm. A task that waits for an abandoned task never starts by itself. It turns amber, and you can end the wait there.

See [When a project is full](tasks.md#when-a-project-is-full).

### Agents

Agents shows each chat, the helpers it started, and the helpers that those started. The ones that wait for you come first, with what they ask. You answer in the terminal on your computer. Finished helpers are one line that you can open.

The list does not move while your mouse or keyboard is in it. It catches up a few seconds after you leave.

### Teams

A team is a list of steps. Change the order, the agents, their models, or what happens when a step fails, and then save. On a phone, tap a step to change, move, or remove it. Tap the name of the team to choose another one.

**Rounds on its own** asks for a loop in every new task of the team, and says [how many rounds](tasks.md#let-a-task-work-in-a-loop) it gets, or **Auto**. Claude agrees on the goal with you first. It is off at first. The steps on the page stay as they are, and a task in a loop moves the code review before your check.

Tasks that already run keep their old steps. Changes that you did not save stay in your browser.

### Lessons

Each lesson has a link to the task that taught it. Below it you see how many tasks got the lesson, and how many of those needed rework afterwards. Rework means that a step failed or that you asked for changes. The numbers are a hint, not proof, because there are few tasks.

Reject a lesson, and no agent gets it again. See [Lessons and the adviser](tasks.md#lessons-and-the-adviser).

### Statistics

Statistics shows what your ended tasks took. Choose one project, or the tasks that ended in the last 30 or 90 days. The address keeps your choice. Every number comes from the history of the tasks, so the page needs no setup and changes nothing.

| Part | What it says |
|---|---|
| **How much got done** | How many tasks are done and what became of their work, how long one takes from start to end, and how much of that waited for you |
| **Where the time goes** | The time of each kind of step, and what tasks waited for |
| **What needed a fix** | The tries of each kind of step, how many of them **Asked for a fix**, and how many tasks **Passed the first time** |
| **What it used** | The weighted tokens of a task, by step and by model |
| The list of tasks | For each task its time, how long it waited for you, how many steps were done again, its reviews and its tokens, with a link to it |

- **Usual** is the middle one of all values, so one night of waiting doesn't change it much. The page always says how many tasks a number comes from. With fewer than five tasks you see each value, because that is too few to say what is usual.
- **Time counts only for tasks that are done.** All tries of a step in one task count together. Agents that work at the same time count once, and while the first one is paused for the usage limit, the work of the others counts as a wait. A step that your own chat does counts from its start to its result, so the time when you were away is in it, unless lgtm asked you something. When a try broke and lgtm does not know when it stopped, its time is in no row, and the page says so.
- **Waited for you** is the time of your check, of a question to you until your last answer, and after a stop. A question of your chat counts only while your chat does the step, because everything else goes on without you. It ends when your chat finishes the step without your answer. In a [swarm](tasks.md#let-several-agents-share-the-work) only the questions of the first agent count, and only until your first answer. Two rare stops are not in it: when two tries did not solve a clash in a swarm, and when the plan of an attempt in a contest changes the database.
- **Merged** is only work that reached its target. A task can also end with an open pull request, with nothing left to merge, or with a branch that is yours to merge.
- **A fix counts at the step that asked for it.** When the code review finds a mistake in the work, it counts at Review and not at Do. Plan and Do make the work and judge nothing, so they have no number of fixes and none for the first time. This also counts for tasks that ended without being done.
- **A try has no result** when a program, the usage limit, or you ended it, or when its worker gave up. That is no fix, because nobody judged the work.
- **Tokens count only for tasks of which lgtm knows all of them.** See [What a task used](tasks.md#what-a-task-used).

Tasks that you [removed](database.md#remove-a-task) are missing in all numbers, and the page says how many that can be.

## Review a task

A review shows one proof on each screen, in this order:

1. Decisions that need your eyes.
2. Everything that tests proved, together on one screen.
3. Each high-risk part. Each one needs its own yes.
4. Your yes for the rest.

Press the button to go on. That counts as looked at. You can approve once you have passed everything before it.

To change something, press **Ask for a change** and write what you want. lgtm keeps your comments until the end and sends them together. While there is something to send, the send button takes the place of your yes.

The last screen says how many lines the change has.

### The four frames of a decision

A decision with a picture shows its evidence in four frames. lgtm draws the frames itself, so no worker can give itself a green tick.

| Frame | What is in it |
|---|---|
| **You asked** | Your own words, with your last comment if you sent the work back |
| **lgtm saw** | Only what lgtm opened or ran itself: pages of the site, and tests |
| **Worker says** | One sentence of the worker for each picture, marked "Claim, not proof", and every picture file that the worker made |
| **Not done and risks** | What the worker left out, and what lgtm found: code that changed since, trouble before the merge, and high-risk parts |

A frame without proof says "No proof" and why. A flow or a choice with one picture file of the worker in it is under **Worker says** as a whole. The names that a worker gave to steps and versions are also only there. A decision that only tests prove shows its tests instead of the frames.

### Before and now

lgtm opens a page twice: from the code that the task started with, and from its newest commit. It marks what is different on **Now**. After you sent work back, **Last try** shows what you saw then.

- If the content only moved, lgtm says so and marks the rest.
- If the worker claims a change and both pictures are the same, you see that in amber.
- If there is no picture from before, the page says why. That never fails the task.

lgtm compares from top to bottom, so a column that moved beside another one gets many small marks. A bar that stays in place while you scroll can get a mark too.

### Compare designs

Ask Claude for a few versions of a page and run that as a task. The review shows the versions small in a row, and one of them large.

- **Compare side by side** shows them beside each other or on top of each other, at desktop and phone width.
- **Use B** writes your choice as a comment. You can add what should still change.

### The second look

After you asked for changes, the decisions you asked about come first. Then comes everything else that is new. What is exactly as you saw it is together on one screen. **Code** starts with the files that changed since you last answered.

What you looked at counts on all your devices, until its proof changes or you answer.

If a test from before the task is gone or is skipped now, the page names it before you say yes. This needs a test command that writes to `{results}`, and one earlier run on the code that the task began with. See [Checks](settings.md#checks).

### When a review finds something after your yes

In the ready-made teams, code review comes after your yes. If it fails, the work goes back to Do. If it passes but would still fix something, the task stops and shows you what it found:

- **Fix these first** sends the work back to Do with the whole review. You check the result once more.
- **Merge anyway** goes on with exactly what you approved. In a project that you merge by hand, this button says **Go on anyway**.

Small remarks stop nothing. Press the row of steps at the top to read them. This works for every agent that has a step after yours, also in a team that you made.

You can move code review before **You check** on the Teams page. Then a fault goes back to Do without you, and you look at work that is already reviewed. In return, lgtm also reviews work that you may still send back, and reviews it again after your changes.

### Trouble before the merge

While you check, lgtm already looks if a merge would clash with the branch it goes to, or overwrite unsaved work there. It names the files and changes nothing. The page then offers to ask Claude to solve a clash, or to look again after you saved your work. **Approve anyway** stays possible, because the merge checks it again.

## More on a task page

- **The rounds** of a task [in a loop](tasks.md#let-a-task-work-in-a-loop) stand under its row of steps, the newest last: what failed in each, what it tried, and the [help](tasks.md#when-a-loop-is-stuck) after it. The card says "Round 2 of 5" or "Round 4, auto" while it runs.
- **An attempt** of a [contest](tasks.md#let-attempts-compete) has a page of its own, with a link to the page that shows all attempts side by side. Your last yes there picks it, and the button says so.
- **More** on a computer says the task in four lines: what is done, what is checked, what is not done, and which decision it needs from you. The first and third line are the words of the worker. The second is what lgtm saw. When the work went back, the page says that these lines are about the try before.
- **The middle of the page** shows who works on the task right now, in a few words, such as "Runs npm test". lgtm never shows the whole command, because a key can be in it.
- **The time** a task took, how long it waited for you, and how often it came to you are facts for you, not a score.

### Parts

**Parts** shows the parts of a task as blocks. An arrow goes from each part to the ones that come after it. You can only look there, so nothing starts or stops.

- The colour and the word on a block say how the part is: done, working, waiting, or needs you. After the work is handed over it can also be "Not done", when the worker left it out, or "Not known", when the worker did not say.
- A blue arrow with dots means that someone works on the part it leads to.
- Below a part are the helpers that worked on it, and your terminal or the agent of the step if it does the part itself.
- **Whole task** has what belongs to no single part, such as a question or a step that stopped.

After a chat is closed or a task has ended, lgtm no longer knows the helpers, and the page says so. The parts keep their state.

### Questions

When Claude needs a decision from you, the task page shows the question, and says so when an agent asks it. Choose an answer or write one, and press **Send answer**. You can also answer in your chat. For a question of an agent, Claude then names its number: `lgtm decide 3 "answer" --answer 1`. lgtm saves an answer from the page as a decision and tells your chat, or the agent that asked. The page shows whether your chat has received it.

## Keys

No key says yes. **View** turns the letters and numbers off.

| Where | Key | What it does |
|---|---|---|
| Board | N | Goes to the next task that needs you |
| Canvas | Ctrl+Z | Undoes the last change |
| Review | J, K | Goes on, goes back |
| Review | ←, → | Shows the other version of a picture |
| Compare designs | 1 to 9 | Picks a version |
| Compare designs | W | Changes the width |
| Compare designs | Esc | Closes the comparison |
