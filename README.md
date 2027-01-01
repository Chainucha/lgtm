# lgtm

lgtm is a local review board for work done by Claude Code. Claude does the work, lgtm collects the proof, and nothing is merged until you say yes.

![A review in lgtm. The left side shows what you asked and what the worker claims. The middle shows the page that lgtm opened itself, with the changes marked. The right side shows each decision and the buttons.](docs/guide/pictures/review.png)

You talk a change through with Claude and type `/lgtm`. From there, lgtm:

1. **Runs the steps.** A plan, the code, the checks, and a code review each go to the right agent.
2. **Collects proof.** lgtm runs your tests and opens your pages itself. It keeps what it saw apart from what the worker claims.
3. **Waits for you.** You look at one decision at a time, then approve it or ask for a change.
4. **Merges what you approved.** It first tests the work together with the newest commit of the branch you started from, and merges it there.

lgtm runs on your computer only.

## Before you install

You need:

- [Node](https://nodejs.org) 26 or later. Check with `node --version`.
- [Git](https://git-scm.com).
- [Claude Code](https://claude.com/claude-code), signed in. Install it with its own installer. On Windows lgtm also finds the one of `npm install -g`.
- [Orca](https://github.com/stablyai/orca). lgtm finds your chats there, brings them to the front, and shows you its agents. lgtm and its agents run on their own, so they go on when Orca closes. A task can also belong to a chat in any other terminal.
- Chrome or Edge, for pictures of your pages.

lgtm is developed on Windows. The Orca plugin and `lgtm restart` have been tried on Windows only.

## Install

1. Get the code and set it up:

	```
	git clone https://github.com/Chainucha/lgtm.git
	cd lgtm
	npm install
	npm run setup
	```

	`npm run setup` adds the `/lgtm` command to Claude and the `lgtm` command to new terminals. It also lets Claude run `lgtm` commands without asking, and adds the hooks that wake a chat for its next step. It does this in `~/.claude` and in each Claude profile of Orca, and keeps your own hooks and settings. The settings from before its last change stay beside each file, as `settings.json.before-lgtm`. It prints what it changed and how to undo all of this. Chats that are open already may need to be opened again to get the hooks. Run it again when you move the `lgtm` folder.

2. Open a new terminal and start lgtm:

	```
	lgtm open
	```

	The board opens in your default browser. You can close the terminal, and lgtm goes on. Run `lgtm open` again whenever you want the board.

To start lgtm with the computer, see [Ways to start lgtm](#ways-to-start-lgtm).

## Run your first task

lgtm starts agents only in a project that Claude trusts. Run `claude` once in the project from a terminal outside Orca, and accept the question. Orca keeps a list of its own.

Start with a quick task. It has no plan and no code review, so it needs no agents of your own.

1. Open a terminal in one of your projects, in Orca or outside it, and start `claude`. The task starts from the branch that is open there, so commit your own changes first.
2. Agree with Claude on a small change, for example "make the Save button green".
3. Type `/lgtm quick`. Claude tells you the number of the task.
4. Wait. lgtm wakes this chat when it is time to code, and then runs the checks of your project.
5. Open the task on the board when it says **Ready for you**.
6. Look at the proof for each decision. Press **Ask for a change**, or go on until you can approve.
7. Press **Approve and merge**. lgtm tests the work together with the newest commit of that branch and merges it there, on this computer. It does not push.

A Claude chat where you never type `/lgtm` works as before. The hook of lgtm starts there too, finds no task, and ends without a word.

**If the page has no proof,** lgtm may not know how to test your project. The first task writes a project file with the checks that it finds in `package.json`. Add what is missing under **Settings**. See [Checks](docs/guide/settings.md#checks).

## Run a full task

Type `/lgtm` without `quick` to use a team. The **Build** team has these steps:

| Step | Who does it |
|---|---|
| Plan | the `tech-lead` agent |
| Do | Claude, in your own chat, or [an agent that you choose](docs/guide/agents.md#let-an-agent-do-the-work) |
| Check | lgtm |
| You check | you |
| Code review | the `code-reviewer` agent |
| Test together, Merge | lgtm |

Before your first full task, install the agents. This repository has a template for each one in `templates/agents`. Copy them to `.claude/agents` in your user folder:

```
robocopy templates\agents $HOME\.claude\agents /XC /XN /XO
```

This command is for PowerShell on Windows, and it leaves a file alone that you already have. For macOS and Linux, and to change the agents, see [Set up the agents](docs/guide/agents.md).

If an agent is missing, the task stops at its step.

There are two more teams. **Design** plans with `ux-ui-designer`, and **Research** works with `researcher`. `builder` does the work [in a loop](#let-it-work-alone), and in a team where you choose it on the **Teams** page. When a task of any team fails twice, lgtm asks `adviser` for advice.

## Let it work alone

Type `/lgtm loop 5` to let lgtm work for up to 5 rounds without you. Claude first agrees with you on a goal that lgtm can check. Then an agent does the work, lgtm runs the checks, and another agent reviews the code. What no test can show can be part of the goal too, because a fresh agent judges it. If something fails, the next round starts with a fresh agent that knows what the earlier rounds tried. When the same thing keeps failing, lgtm asks `adviser`, then `researcher`, then three agents for new ideas, before it asks you. You look when the goal is reached or the rounds are used up. With `/lgtm loop auto` you give no number of rounds: the work goes on until the goal is reached, it comes no further, or it reaches a limit of tokens. See [Let a task work in a loop](docs/guide/tasks.md#let-a-task-work-in-a-loop).

## Let two attempts compete

Type `/lgtm contest` when you want to choose between two solutions. Two agents solve the same task without seeing each other. You see the results side by side and pick one. It goes on to the merge, and the other one ends. See [Let attempts compete](docs/guide/tasks.md#let-attempts-compete).

## Let several agents share the work

Type `/lgtm swarm` for large work with parts that are really apart. After the plan, up to five agents build different parts at the same time, and lgtm joins them. That can be faster, and it costs more tokens. When the parts are too close to each other, one agent does the work as always. See [Let several agents share the work](docs/guide/tasks.md#let-several-agents-share-the-work).

## Commands you may need

| Command | What it does |
|---|---|
| `lgtm history 3` | Shows what happened in task 3. With `--whole`, nothing in it is cut |
| `lgtm retry 3` | Tries the step again that stopped |
| `lgtm abandon 3 --why "reason"` | Ends task 3 and keeps its branch and folder |
| `lgtm remove 3` | Deletes the project copy of ended task 3, and keeps its branch |
| `lgtm stop` | Stops lgtm |
| `lgtm restart` | Stops lgtm and starts it again, or starts it when it is off. It goes on when you close the terminal |
| `lgtm open` | Opens the board in your browser, and starts lgtm first when it is off |

Claude runs the other commands for you.

## Ways to start lgtm

| How | When it starts | When it stops | Choose it when |
|---|---|---|---|
| `npm run setup -- --with-computer` | When you sign in to Windows | `lgtm stop` | You use lgtm every day |
| `lgtm open` or `lgtm restart` | When you run it, in any terminal | `lgtm stop`, or when you sign out | You want lgtm only now and then |
| `npm start` in the `lgtm` folder | When you run it | Ctrl+C, or when you close the terminal | You change lgtm itself and want to see what it prints |

You can use them together. When lgtm runs already, another start changes nothing, and only `lgtm restart` starts it anew. After `lgtm stop` it stays off until you start it, or until the next sign-in if it starts with the computer.

Only `npm start` gives lgtm the variables of your terminal. Started in another way on Windows, it gets the variables of your Windows account, so set a proxy or a key there.

**With the computer.** This works on Windows only for now. Setup puts one file, `lgtm.wsf`, into your Startup folder, and shows you what is in it. Run the same command again when you move the `lgtm` folder or change how Node is installed, because otherwise lgtm does not start and nothing tells you. To take the file away, run `npm run setup -- --not-with-computer`.

**When lgtm does not start,** `lgtm restart` says why. What lgtm prints without a terminal is in `.lgtm/server.log` in your user folder, and the run before that in `server.log.1`.

### The Orca plugin

The plugin is optional. It is a button for the board, and it also starts lgtm when Orca opens. Finish [Install](#install) first, because the plugin uses the `lgtm` command.

```
orca plugin install Chainucha/lgtm
```

Orca shows what the plugin may do and asks for your approval. While lgtm runs, **senior dev: lgtm** is at the bottom right of Orca. Press it to open the board in your browser. With the plugin, lgtm also starts again after `lgtm stop` when you open Orca the next time.

## Update

Run these in the `lgtm` folder when no task is open. Then close your Claude chats and open them again:

```
lgtm stop
git pull
npm install
npm run setup
lgtm restart
```

If you use the Orca plugin, update it too, after `git pull`. An older plugin empties `server.log` when it starts lgtm. `orca plugin list` shows its key, and `orca plugin update <key>` updates it.

A new version can change the database, and then an older version can't open it. [Make a backup](docs/guide/database.md#make-a-backup) first if you may want to go back.

## What lgtm does with your code

- **It merges only what you approved.** Your yes counts for the commit that you looked at.
- **It does not push,** unless you choose that for a project. It never forces a push.
- **It listens on this computer only,** and every request needs a token. You can [open it on your phone](docs/guide/access-and-privacy.md#open-lgtm-on-your-phone) with Tailscale.
- **It runs the commands in your project file,** such as `npm test`. Read them before your first task.
- **It hides values from your `.env` files** in everything that it shows.

## Learn more

- [Use the board](docs/guide/board.md): the pages, a review step by step, and the keys.
- [Set up the agents](docs/guide/agents.md): install the templates, change them, or write your own.
- [Work with tasks](docs/guide/tasks.md): waiting tasks, merges, lessons, and what to do when something stops.
- [Settings](docs/guide/settings.md): checks, pictures, risky changes, and how work reaches main.
- [Space and backups](docs/guide/database.md): how much room lgtm takes, backups, and deleting old tasks.
- [Access and privacy](docs/guide/access-and-privacy.md): your phone, messages, and what lgtm reads.
- [Change lgtm itself](docs/guide/developing.md): tests, the demo, and the scripts.

## Licence and thanks

The code is under the [MIT licence](LICENSE). The fonts in `src/web/fonts` are not part of it and keep their own licences.

- [React Flow](https://reactflow.dev) draws **Board** and **Order**. It is under the MIT licence.
- [Geist](https://github.com/vercel/geist-font) is the font of the page, and of Orca. It is under the [SIL Open Font License 1.1](src/web/fonts/geist-licence.txt).
- [Anuphan](https://github.com/cadsondemak/Anuphan) by Cadson Demak is the font for Thai, which Geist does not have. It is under the [same licence](src/web/fonts/anuphan-licence.txt).
