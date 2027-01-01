# Work with tasks

This guide describes how tasks run, wait, and merge, and what to do when one stops. The number `3` in the examples is the number of a task.

You can run every command yourself, but Claude runs most of them for you.

## Where a task works

Every task gets its own copy beside the project, with its own branch, address and ports. `lgtm ports` lists them. Your chat may ask once whether you trust a new copy, and the task waits for your answer. The packages of the project are installed in each copy, so the first step can take a few minutes to begin.

The task starts from the branch of the folder where you type `/lgtm`, and its work goes back into that branch. In the copy of another task, it is the branch that this other task goes to. `lgtm start` says "Merges into ...", and so does the page of the task. A card names the branch when it is not your main branch.

| Option of `lgtm start` | What it does |
|---|---|
| `--handover "text"` | Tells Plan and Do what your chat knows and the decisions don't say. It is required. lgtm keeps it in its database, so it is in no file and no commit |
| `--into name` | Chooses another branch on this computer |
| `--leave` | Starts although your folder has changes that are in no commit. The task does not have them, and they stay as they are |

Without `--leave`, lgtm does not start when your folder has such changes, and lists the files.

A task for your main branch starts from the newest commit there is, here or at origin. If origin does not answer, it starts from what this computer has. A task for another branch starts from its newest commit on this computer. A folder without a branch counts as the main branch.

The task keeps the branch that it started with, also when another one becomes your main branch later. Work that would go to origin then stops and asks you.

If the branch is deleted or renamed before the task is done, the task stops and asks you. lgtm never makes the branch again by itself.

`lgtm remove 3` deletes the copy of an ended task and keeps its branch. If the copy has unsaved work, commits that are on no branch, or a rebase or merge that is not finished, lgtm keeps it. It also keeps a copy with files that Git ignores and your project folder does not have, such as a small database, and names them. Only you can delete those. To remove the task itself too, see [Remove a task](database.md#remove-a-task).

A task in [the queue](#when-a-project-is-full) has no folder yet. It gets one when it starts.

## When a project is full

A project has a limit of open tasks. You set it under [Settings](settings.md#which-value-counts). When a project is full, `lgtm start` puts the new task in the queue of that project. The task has its number, its decisions, and its page from the start, but no step of it runs.

lgtm starts the tasks in the queue by itself when there is room, the first one first. A task that waits for another one lets the next one go before it. A new task that waits for a task in the queue goes into the queue too. An open task that you link to one later takes up no room, so a project never waits for its own queue. For that reason a project can have more open tasks than its limit for a while.

On the page [Queue](board.md#queue) you change the order and remove tasks. `lgtm abandon 5 --why "reason"` removes task 5 too. That can't be undone, but its decisions stay on its page.

You can still use `lgtm decide`, `lgtm link`, `lgtm unlink`, and `lgtm ask` for a task in the queue. Commands for a step refuse it, because no step has started.

## Decisions and parts

A task starts with the decisions that you made in the chat. The review shows proof for each one.

- `lgtm decide 3 "text"` adds a decision to a task.
- `lgtm decide 3 "text" --under 2` adds one that follows from decision 2. The task page shows such decisions as a tree. At the start, `--decision "under 1 | text"` does the same.
- `--decision "mine | text"` at the start marks one that only you can judge, such as how a page feels. The review then asks you, and does not say that proof is missing. Use `"mine, under 1 | text"` for both.
- `--decision "judge | text"` marks one that no test can show and that an agent can judge, such as "Each error says what to do next". It works only [in a loop](#let-a-task-work-in-a-loop).
- `lgtm decide 3 "text" --answer 1` answers question 1 of the agent that does the work. Without `--answer` the question stays open. `lgtm history 3` shows the open questions with their numbers. `--answer` without a number answers the question that your own chat asked.

The planner divides the work into parts and marks the risky ones. A high-risk part needs a yes of its own and shows the proof of its own decisions. If the planner expects more than 1,000 changed lines, it names the parts that could be a task of their own, and Claude asks you before the work starts.

Without a plan, Claude names the parts at the start:

```
--part "low | name"
--part "high, database, for 1 3 | name"
--part "low, for 2, after 1 | name"
```

The numbers after `for` are decisions. The number after `after` is the earlier part that must be finished first.

## Let a task work in a loop

In a loop, lgtm works round after round without you until the goal is reached or the rounds are used up. Type `/lgtm loop 5` for up to 5 rounds, or `/lgtm loop auto` to give no number. Claude writes the goal as decisions that lgtm can check, shows it to you, and starts only after your yes.

| Option of `lgtm start` | What it does |
|---|---|
| `--loop 5` | Up to 5 rounds. You can choose 1 to 20 |
| `--loop auto` | Rounds until the goal is reached, with a [limit of tokens](#a-loop-on-auto) |
| `--loop off` | No loop, when the team has one of its own |

To ask for a loop in every task of a team, set **Rounds on its own** on the [Teams](board.md#teams) page. Claude then agrees on the goal with you before each start, because `lgtm start` without `--loop` starts nothing in that team. `--loop off` and `--quick` start a normal task.

The plan comes first, once. Then each round has these steps:

1. **Do.** The agent `builder` does the work, a fresh one in each round. If you don't have it, lgtm does not start the loop and says how to [install it](agents.md#install-them). Where a team has another agent for this step, that one stays.
2. **Check.** lgtm runs the checks, the tests and the pages. Every decision needs proof. What the worker says is not enough.
3. **Judge.** Only when a decision is marked `judge`. A fresh `code-reviewer` gets your words, the change and what lgtm saw, and not what the worker said. It changes nothing and says for each one: met, not met, or cannot tell. Only "met" with what shows it counts, and only when the files stay the same while it looks. lgtm does not start such a loop without this agent.
4. **Code review.** It comes before your check, and not again after your yes. From its second look on, the reviewer first says whether the earlier faults are gone. The reviewer also hears which tests are gone or skipped since the task began, and that is a fault unless a decision asks for it. A team without `code-reviewer` has none in a loop either.

**The goal is reached** when all of this passes for the same files. Then the task is ready for you, as any other. Decisions that only you can judge wait for you and never cost a round. What you answer to a question needs no proof either. Anything else that you decide while the loop runs does, and `lgtm decide 3 "mine | text"` marks one that only you can judge. With `"judge | text"` an agent judges it.

The page shows what the agent wrote about each decision that it judged. It calls that "met, as an agent judged" and never "proven", because it is an opinion.

**When a round fails,** the next worker gets what failed, and one line for each earlier round. Fewer failed tests, or fewer errors of a check, are progress. If two rounds in a row bring it no further, or the same thing fails again, the loop is stuck, and lgtm [asks for help](#when-a-loop-is-stuck) before the next round.

The task stops and needs you when:

- all rounds are used, or the task is [over its limit of tokens](#a-task-is-over-its-limit-of-tokens)
- the same thing fails again after all the help that there is
- lgtm would ask for help about a failed check, but the team has no adviser
- the worker says that it can't be done

The page then says why, and shows each round with what failed in it and what it tried. You can try again, with a hint or with new advice, or abandon the task. A new try counts from round 1, and the earlier rounds stay on the page. The same happens when you ask for changes.

A program that fails, the usage limit, the [limit of tokens](#a-task-is-over-its-limit-of-tokens) and a question of the agent cost no round. A loop can use many tokens, so keep a limit.

### When a loop is stuck

Each time the same thing fails again, lgtm asks the next of these, and the next worker gets what came:

| Who | What comes | Time |
|---|---|---|
| `adviser` | Advice | 2 minutes |
| `researcher` | Facts about the failure from the documentation, the source and the known problems of the tools, with links | 10 minutes |
| Three agents of the role `tech-lead`, which don't see each other | A proposal from each: the smallest fix, a different design, and a wrong assumption. The worker chooses one and says why | 5 minutes each |

Something new that fails begins with the adviser again. Help that is late or fails is not asked again for the same failure, and the next one gets its turn. The time begins when the agent starts. When all places for agents are taken, these agents get the next free ones.

The researcher searches the web, so lgtm tells it only this about a check that failed:

- Words from fixed lists, and nothing else of the output: the numbers of TypeScript's errors, the names of the rules of ESLint and of its public plugins, known codes such as `ENOENT`, and a few sentences that Node and Vite say in the same words everywhere. Of an error in a public package it also gets the path inside the package, and of an import that fails the name of a public package.
- The versions of the packages that these errors name. They come from `package-lock.json`, and only for packages of the public npm registry.
- Whether it was a test of the project or another check.

Everything else is left out, such as your goal and decisions, the names of your tests, your source, and errors that your own code throws. lgtm also tells it not to read the files of the project, to put nothing of you or the project into a search or an address, and to open only public pages. But it works in the folder of the task, so it can still open the files there. If you don't want that, don't install this agent.

Often nothing is left to look up, for example when a test only compares two values, or when only a decision or a picture failed. Then lgtm skips the researcher, and the page says so.

An agent that is not [installed](agents.md#install-them) is left out. The page of the task shows with each round who was asked, what came, or why nothing did. A team without the adviser gets none of this help.

Two code reviews can't be compared. So after each two that fail in a row lgtm asks only the adviser, and goes on.

### A loop on auto

`/lgtm loop auto` sets no number of rounds. The card says "Round 4, auto" while it runs, and everything else is as above. A loop on auto always has a limit of tokens. The first of these counts:

1. the limit that you set on the page of the task
2. the [limit in Settings](settings.md#limit-the-tokens-of-a-task)
3. 15 million weighted tokens

Claude tells you the limit before you say yes, and `lgtm limit` prints it. lgtm looks at it before each step that uses tokens and before each agent that it asks for help. Over the limit the task stops. You can raise the limit on the page of the task, or let one more step run. You can't remove it. When you turn the limit off in Settings, the loop goes on with 15 million.

If nothing else stops it, a loop on auto stops after 30 rounds.

## Let attempts compete

In a contest two agents solve the same task without seeing each other, and you pick the one you like best. Type `/lgtm contest`, or `/lgtm contest 3` for three. It costs about as many tokens as that many tasks, so keep it for work where the first idea may not be the best one.

| Option of `lgtm start` | What it does |
|---|---|
| `--contest` | Two attempts. `--contest 3` makes three, and that is the most |
| `--way "text"` | How one attempt works. Use it once for each attempt, in the order A, B, C |

Each attempt is a task with a number, a copy and a branch of its own. All begin at the same commit, with the same decisions and the same handover. Each one makes its own plan, and the agent `builder` does the work, also when your own chat does it in the team. If you don't have it, nothing starts and lgtm says how to [install it](agents.md#install-them). An attempt knows that there are others and that it may not look for them. lgtm can't stop an agent that looks all the same.

Without `--way`, A makes the smallest change that meets every decision, B builds the design it would choose if it started fresh, and C questions the obvious way first.

A contest does not go together with `--quick` or `--loop`. If the team has rounds of its own, a contest leaves them out.

**Together they count as one task:** in the limit of open tasks, in the queue, and for a task that waits for them. Such a task goes on when the attempt that you picked is done. Each attempt still takes the place of an agent while it works.

### Pick one

lgtm comes to you when every attempt is ready or has stopped. Before that, the card says "1 of 2 attempts is ready". You can look and pick earlier.

The page of the contest shows the attempts side by side: their checks, each decision with its proof, what changed, tests that are gone or skipped, and what the agent says it left out. On a phone they stand under each other, and you can show only one. lgtm never says which one is better. It only shows what is broken, such as a check that failed.

- **Pick A** is your yes for attempt A and all its parts. Each high-risk part needs a tick of its own first. It goes on as any other task does after your yes, and the others end. Their copies stay until you [remove](#where-a-task-works) them, and so do their branches.
- **Ask A for a change** sends only this attempt back. The contest waits for it again.
- **Pick none** ends all attempts.

If the code of an attempt changed after you opened the page, lgtm refuses the pick and asks you to look again. Only you end an attempt: lgtm refuses `lgtm abandon` from an agent that works on one.

When an agent asks you something, the question names its attempt. Your answer also goes to the other attempts as a decision. Turn off **Also tell the other attempt** when it is only meant for this one. In a chat, `lgtm decide 3 "text"` tells all attempts, and `--only` keeps it to task 3. An attempt that is ready has no agent to hear it. lgtm then says so, and **Ask A for a change** brings it to attempt A.

### A contest and the database

Attempts can't change one database side by side. lgtm does not start a contest with a part that changes the database. If a plan names such a change later, that attempt stops before its work. It stops too when lgtm can't read the `PART` line that names the database, and when the contest began with parts of your own. You can let it go on alone, which ends the others, or try again with a new plan that leaves the database as it is.

lgtm stops an attempt only for a change that its plan names. A change that one of your [risky changes](settings.md#risky-changes) finds in the code shows on the page of the contest, and you say yes to it on its own.

## Let several agents share the work

In a swarm up to five agents build different parts of one task at the same time. Type `/lgtm swarm`, or start with `lgtm start ... --swarm`. `--swarm 3` allows three at most for this task. Until the work begins you can also turn it on and off with the switch **Swarm** on the page of the task.

It is worth it for large work with parts that are really apart, such as a page, an import and a mail that hardly share a file. Then it can be faster. It costs more tokens, because each agent reads the project for itself, and the result is not better than that of one agent. For small work, or for parts that build on each other, leave it off.

You don't have to know whether the work can be split. The plan names the files of each part, and after it lgtm decides by fixed rules. One agent does all of the work when:

- the plan does not name the files of every part, or lgtm can't read it
- parts change the same files or wait for each other, so that only one group is left
- the parts share something, such as a name or a shape of data, so that only one group is left
- one part changes a file of packages or settings that the other parts need, such as `package.json`
- a part changes the database
- the other parts are too small to be worth a copy and an agent of their own
- the project has no checks, because then nothing would show that the joined work fits together

lgtm never stops to ask you about this. The page and the history say how many agents work, or why it is only one. When that is sure before the work begins, you can't turn the swarm on any more, and the switch says why.

### While they work

Agent 1 works in the copy of the task. Each other agent gets a copy and a branch of its own, such as `lgtm/task-7-2`, and all begin at the same commit. The page shows a line for each: its parts, what it does now, and when it was done. Each of them can ask you something, and the page says which one asks.

All of them count in **Agents at once** in [Settings](settings.md). With fewer free places the others begin later, and the next step of another task goes first. Their tokens all count for the task and its limit.

### How the work comes together

When agent 1 is done, lgtm joins the finished branches one after the other with Git. When two agents changed the same lines, lgtm takes that merge back and gives it to an agent, which solves it and runs the tests. lgtm never changes the text itself. After two tries that did not solve it the task stops, and the work of each agent is still on its branch. Solve it yourself in the folder of the task and press **Try again**, or let an agent try once more.

After that everything goes on as with one agent: the checks, your yes, the code review. When something has to be changed later, one agent does it. In a loop only the first round is a swarm.

When an agent fails or can't start, agent 1 does its parts after its own. It reads what the other one committed and takes over what is good. In a team where **Do** goes back to **Plan** when it fails, a failed **Do** of agent 1 ends the swarm: work that is not joined stays on its branches, and the next agent is told where.

The files in the plan are no lock. When an agent had to change another file, the page names it before your yes, and a code review after that gets the list too.

### What lgtm cleans up

The copy and the branch of an agent go away when its work is joined, and when you abandon the task. lgtm keeps a copy with files that are in no commit, and a branch with work that is not in the task. The page says so and names them.

A swarm does not go together with `--contest` or `--quick`.

## The model of each step

Each step that an agent does can have a model of its own, so simple work costs less. lgtm takes the first of these that exists:

1. Your choice on the task page
2. The choice of the planner
3. The model of the step in the team
4. The model in the file of the agent

Without any of them, Claude uses its own default.

Press the row of steps on the task page to see **Models**. It shows the model of each step and who chose it. You can choose another one until the step starts. After that, your choice counts from the next try. lgtm saves it at once, also when you close the page right after it. When that fails, the page says so. It stays when the task gets a new plan, while a new plan replaces the choices of the planner.

The planner can choose only names from [the list in Settings](settings.md#models). lgtm leaves out any other name and says so in the history. When a part is high risk or changes the database, or when the code matches one of your [risky changes](settings.md#risky-changes), also before it is committed, lgtm takes only the strongest model from the planner. A risky part in a new plan counts too, while the task keeps the parts that it has. When that plan names no part, or when a line about its risk has words that lgtm doesn't know, lgtm takes only the strongest model too. The page then says why, and the history names each line that lgtm could not use. You can still choose a cheaper one yourself.

lgtm decides this when the step starts, so a part that became risky later counts too. The plan itself runs before the planner can choose. Steps in your terminal have the model of your own chat.

**What happened** shows the model that each try really ran on, beside its result.

## Let a task wait for another

| Command | What it does |
|---|---|
| `lgtm start "title" --after "3 \| uses its new table"` | Starts a task that waits for task 3 |
| `lgtm link 5 --after "3 \| uses its new table"` | Makes task 5 wait for task 3 |
| `lgtm unlink 5 --after 3` | Ends the wait |

The text after `|` is the reason. lgtm refuses a link without one, and shows it on the card and the task page. Tasks without a link run side by side.

A step that already runs goes on, and the next one waits.

If task 3 merges into another branch than task 5, task 5 does not get its work. lgtm says so when you link them.

Task 5 starts by itself when task 3 is done. If lgtm merges task 3 on this computer, task 5 starts with its code. If you merge by hand, or if a task is done as soon as its pull request is open, lgtm does not wait for that merge, so task 5 mostly starts without the code.

If task 3 is abandoned, task 5 never starts by itself. It moves to "Needs you" and tells you how to go on. A pull request that somebody closes counts as abandoned.

## From your yes to your branch

Your yes covers the commit that you looked at. What is committed later is not merged. If files are in no commit, `lgtm done` refuses and lists them. Claude then commits them, or leaves them out with `--leave`, and the page names what was left out.

After your yes and the code review, lgtm does two steps itself. A project that you merge by hand does not have them.

**Test together** puts the work on top of the newest commit of the branch it merges into, in a folder of its own beside the project, and runs all checks there. Your folder and that branch stay as they are. Tasks go one after the other, so each is tested with the ones merged into the same branch before it. If the work clashes or a check fails, it goes back to Do, and you check it again. The second failure stops the task.

**Merge** moves the branch to exactly what was tested. If it got other commits meanwhile, lgtm tests again first. If the merge would overwrite unsaved work, lgtm changes nothing, stops, and names the files. Commit or undo them and press **Try again**. It also stops while a folder is in the middle of a rebase or a bisect of that branch.

By default lgtm merges on this computer only. It does not push, and it does not get the newest work from your server before the merge, so do that yourself. To push main or open a pull request instead, see [How work reaches main](settings.md#how-work-reaches-main).

## Lessons and the adviser

The adviser is your `adviser` agent.

**When a task fails twice,** lgtm asks the adviser once what to do differently. [In a loop](#let-a-task-work-in-a-loop) it asks when the rounds bring it no further, and [other agents](#when-a-loop-is-stuck) after it, and goes on by itself. It does not ask by itself when the task is [over its limit of tokens](#a-task-is-over-its-limit-of-tokens). The answer appears beside the task. It never starts the task again, because that is your choice. An agent that stopped early or an error of Claude does not count as a failed try. You can also press **Ask the adviser** on any task that waits for you. To switch this off for a team, open its **Team actions** menu. Quick tasks have no adviser.

**After a task had trouble,** the adviser can learn from it. Press **Read them now** on the Lessons page, or run `lgtm learn`. One reading covers up to five tasks. lgtm checks that each lesson points to a real line in the history. If nothing proves the cause, the lesson gives none.

A new task gets up to five lessons that fit it, and up to three pages of [your wiki](settings.md#wiki-and-lessons). If none fits, it gets none. lgtm finds them without an agent. It also counts how often a lesson was followed by rework. Those counts change nothing about which lessons a task gets, and they start again when a lesson is corrected.

## What a task used

The page of a task shows its **Weighted tokens**. Press the number to see it for each step and each model, and the numbers as Claude counts them.

Some tokens cost more than others, so lgtm weighs them by price. It counts each token as the number of input tokens that cost the same on the same model:

| Tokens | Count as |
|---|---|
| Input | 1 |
| Written to the cache | 1.25, or 2 when Claude keeps them for an hour |
| Read from the cache | 0.1, or less for some newer models |
| Output | 5 |

It is no amount of money. It also does not know that one model costs more than another. A million on Opus costs more than a million on Haiku.

The number counts the agents of the task, with their helpers, the adviser, and the others that help a loop. Your own chat counts only for what it wrote while it did a step of this task. If it did steps of two tasks at the same time, each gets half. lgtm looks for new tokens every 30 seconds.

lgtm counts from the files that Claude writes. They leave out a little, such as what Claude uses to compact a conversation. So the real number is usually a little higher.

| The page says | What it means |
|---|---|
| At least 3.2 million | The task used more. lgtm could not read everything, or your chat changed during a step, such as after `/clear` |
| Not known | lgtm could read nothing, or the task ran before lgtm counted tokens |
| Nothing | The task has used no tokens yet |

## When something stops

### A program failed

When an agent stops before it is finished, or Claude or Git fails, nobody has judged the work. The task waits half a minute and tries the step once more. The second time it stops.

- **Try again** repeats only that step. It does not need a second yes from you.
- If you write what should be different, the work goes back to Do, and you check it again.

### A task is over its limit of tokens

You can [set a limit](settings.md#limit-the-tokens-of-a-task) for the tokens of each task. It is off at first, and only a [loop on auto](#a-loop-on-auto) has one all the same. Over the limit, a task stops before its next step that uses tokens. A step that runs still ends, and lgtm still does its own steps, such as the checks and the merge. The page says how much the task used and what its limit is.

- **Raise it** gives this task a higher limit. The page suggests a number, and you can change it.
- **Remove the limit** lets this task go on without one. A [loop on auto](#a-loop-on-auto) always keeps one, so it has no such button.
- **Let one more step run** keeps the limit. The task does one step that uses tokens and then asks you again. What you said for that step before still counts. `lgtm retry` does the same.

You can also change the limit in Settings. When the task is within the new one, it goes on by itself. A limit that you set for the task still counts more than the one in Settings.

A task over its limit can also stop because its work failed. lgtm then does not ask the adviser by itself, but you still can.

If lgtm can't count all tokens of a task, the task goes on, and the limit works with what lgtm could count. A loop on auto stops when lgtm finds no tokens of its last two agents, because its limit could not end it. lgtm then asks you before each step.

### Claude does not trust the folder

lgtm runs its agents in the background of Claude, and Claude does that only in a folder that you trust. The task stops and names the folder. Open a terminal outside Orca, run `claude` once in that folder, and accept the question. Then press **Try again**. A copy of a project is trusted when the project is.

### An agent waits for you

The card turns amber when an agent asks for a permission. An agent has the permissions in your Claude settings, and waits when it needs another one. Press **Show terminal** to open a terminal in Orca with that agent, and answer there. When Orca does not answer, the page gives you the command `claude attach` for any other terminal. For your own chat outside Orca it gives you `claude --resume`. You can close the terminal at any time, because the agent does not run in it.

When its step is over, lgtm takes the agent off Claude's list and keeps the conversation. You can go on with it yourself with `claude --resume`. From then on it is a chat of yours, and lgtm leaves it alone. Do this only when the agent is off Claude's list, because lgtm tries again to remove one that Claude refused to remove.

An agent that does the work can also [ask you a question](agents.md#let-an-agent-do-the-work). Answer that on the task page.

### An agent leaves a command running

An agent can end its turn while a command that it started still runs, such as a server or a long test. lgtm takes its result at once, and the command ends with the agent. Without a result, the agent may still wait for that command. lgtm then gives it 15 minutes before it asks for the result.

An agent that ends its turn without a word is asked after five minutes. When that brings no result either, the step is done again.

### Your terminal does nothing

When it is your terminal's turn and its chat does nothing for five minutes, lgtm reminds it once. If nothing happens in the next five minutes, or if the terminal is closed, the card turns amber and says why. A chat that you open again later gets its reminder then.

The step stays open, so `lgtm done` counts at any time. lgtm leaves a chat alone that waits for you or for its helpers, and a task with an open question.

### Your chat can't be told

lgtm knows your chat by the id that Claude gives it. A hook of Claude waits in the chat for messages from lgtm, so it doesn't matter in which terminal the chat runs. It works again when you open the chat in another terminal with `claude --resume`. When the chat is open in two windows, the messages go to the one that ran the last `lgtm` command, until you close that one. lgtm keeps each message until the chat has read it, also when lgtm itself starts again. It never guesses which chat is the right one.

A message never touches the text that you are typing. Claude Code shows it in the chat as "Stop hook feedback" or a similar line. That is no error.

| The page says | What to do |
|---|---|
| Your chat is not open | Open it in any terminal with the command that the page shows. lgtm then tells it by itself |
| lgtm can't tell which chat works on this | Let the right chat run `lgtm here 3`. This also happens after `/clear`, because that begins a new chat |
| Your chat got the message and did not act on it | Type anything in that chat. lgtm also tells it once more after five minutes. Claude Code stops waking a chat that was woken many times in a row and used no tool |
| Your chat is open and does not hear lgtm | Type anything in that chat. If that does not help, run `npm run setup` in the folder of lgtm, close the window of that chat, and then open the chat again. A chat that you left alone for a week also stops listening |

## What a worker hands over

`lgtm done` ends a step. The worker adds one line for each thing to look at:

```
--shows "1 | test | the exact title of the test"
--shows "2 | page | /shop | The button is green now. Look below the prices."
--shows "3 | step | 1: open the menu | /shop or a picture file | The menu has one more line."
--shows "4 | design | A: calm header | /path or a file | Small logo, no picture."
```

The first number is the decision. A page has a before and a now. Steps are one flow. Designs are versions to choose from, so a task needs at least two of them. `lgtm done` refuses a picture without a sentence on what is different.

If Claude names a test that did not run, the task goes back to it once with the closest names. That does not count as a failed try. The second time, you see the decision without proof.
