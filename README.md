# lgtm

A local board for work done by coding agents. You review the output, then say "looks good to me" and mean it.

## Start

You need Node 26 or later and Orca running.

```
npm install
npm run setup
npm start
```

`npm run setup` adds the `/lgtm` instruction to Claude and the `lgtm` command to your terminals. It also lets Claude run `lgtm` commands and `orca orchestration check` without asking, because a task would otherwise stop at every wake-up. It prints how to undo all of this.

lgtm opens in a tab in Orca. Run `npm start` again to open another tab. Press Ctrl+C in the first terminal to stop it, or run `lgtm stop` in any terminal.

### A button in Orca

lgtm is also an Orca plugin. It starts lgtm when Orca opens, without a terminal or a tab. While lgtm runs, **senior dev: lgtm** stands at the bottom right of Orca, and a press opens the page in your default browser. When lgtm stops, it goes away. The plugin never sends messages. What lgtm prints is in `.lgtm/server.log` in your user folder.

```
orca plugin install Chainucha/lgtm
```

Orca shows what the plugin may do and asks for your yes, because a press runs code on your computer. The plugin starts the lgtm of the `lgtm` command, so run `npm install` and `npm run setup` as above first.

`lgtm stop` stops lgtm, and it stays off until Orca opens again. `lgtm restart` has the plugin start it again right away. Run that after you changed the code of lgtm.

This was tried on Windows only.

## Run a task

1. Talk the work through with Claude in an Orca terminal, inside the project.
2. Type `/lgtm`. Add `quick` for a small change without a plan.
3. lgtm starts the agents and wakes the terminal when it is Claude's turn to code.
4. lgtm runs your project's checks. Then the task waits for you on the lgtm page, with the proof for each decision.
5. Comment and ask for changes, or press **Approve and merge**. The button says what comes next in this project. Code review starts after your yes, or before your check when the team has it there.
6. lgtm tests the work together with your newest main branch, and merges it when that passes. It pushes only when you choose that in Settings, see [How work reaches main](#how-work-reaches-main).

A Claude window where you never type `/lgtm` works as before.

## The pages

**Work** says first how many things need you and in which projects. The most urgent one is large, with a picture of its page or its steps, and the rest stands below it. What is at work, finished or older is folded away. New work never moves what you may be about to tap: it waits behind a button.

On a phone that is all of Work, and the four pages and Settings are in a bar at the bottom.

On a computer lgtm looks like Orca. The sidebar at the left has the four pages, and below them what needs you and what is at work. **Settings** is always at its bottom. The sidebar is there beside every page, so you can go from one task to the next. Only the pages that show all your work themselves, Importance and List, leave it out. The button at its top hides the list, and in a window below 1280 px only the icons are left. Work has three forms there, and opens in the one you used last.

**Board** shows your tasks and all your other Claude chats, in Orca and outside it. It opens by **Importance**: what needs you takes two thirds of the board, one tile for each task, and a tile is larger when fewer wait. Beside it stands what is at work, and below that three lines you can open: what waits for its turn, finished chats, and older work. When nothing needs you, what is at work takes the large place. While the mouse is on it nothing moves, and a line at the bottom says what is new. Press N for the next one that needs you.

**View** also has the groups **Project** and **Team**, with your work as cards on a canvas. There, what waits for you is only in the sidebar, so each task shows once. With the sidebar closed it is on the board. A card at work says what its agent does right now, as far as Orca tells it. While the mouse is on the board nothing on it moves. A new card stands below the others until the mouse leaves. Press N for the next one that needs you. Click a card to open it in place. Drag cards where you want them, add notes, and press Ctrl+Z to undo. **View** has the groups and the sizes, with their keys.

In every form, a chat in your home folder, or in no project, may be private, so lgtm never shows its words. lgtm can't bring a chat outside Orca to the front, so it tells you in which folder to look.

**List** is the page from the phone. **Show as list** under **View** switches to it and back. It has all your work, so the sidebar then only has the pages.

**Order** shows which task waits for which, and at the right what else is at work, or the task you chose. With the sidebar closed it says there what to do first. When no task waits for another there is no drawing, only what is at work. **Show as text** under **View** draws the same without a canvas. You see it only while a task waits for another. **Show its parts** opens the parts of the task you chose.

**Agents** shows who works right now: each chat, the helpers it started, and the helpers those started. Those that wait for you come first, with what they ask. You answer in the terminal on your computer. Finished helpers are one line, which you can open. While your mouse or the keyboard is in the list, nothing in it moves. It catches up a few seconds after you leave. Of a chat outside your projects you only see how many helpers it has.

**Teams** shows the steps of a team and who does each one. Change the order, the agents or what happens when a step fails, then save. On a phone, tap a step to change, move or remove it, and tap the name of the team for another one. Running tasks keep their old steps. Changes you didn't save stay in your browser.

**Lessons** shows what earlier tasks taught, with a link to the task that shows it. Below each lesson stands how many tasks got it, and how many of those needed rework after that, because a step failed or you asked for changes. The counts are a hint and no proof, because there are few tasks. Reject a lesson and no agent gets it again.

### A review

A review is a short walk with one proof on each screen. What needs your eyes comes first, then all that tests proved in one, then each high-risk part, then your yes for the rest. The button goes on, and that counts as looked at. Your yes opens when you have passed everything before it. The numbers at the top right show all decisions, and the row of steps shows how the work went.

What you want changed is kept until the end. While there is something to send, it takes the place of your yes.

A high-risk part shows the proof of its own decisions. The planner names them, and at the start `--part "high, database, for 1 3 | name"` does the same.

A plan can miss a risk. So lgtm also looks at the changed files itself, and asks for one more yes when they match what your project file calls risky. That stop shows only the code it is about. See [Risky changes](#risky-changes).

The last stop says how many lines the change has. A planner that expects more than 1,000 names the parts that could be a task of their own, and Claude asks you before the work starts.

When the merge would stop on something, that button comes before your yes: ask Claude to solve a clash, or look again after you saved your own work. **Approve anyway** stays possible, because the merge checks it once more.

On a computer the proof fills the middle. Your other work stands at the left. At the right are the decisions, with an arrow to each one that follows from another, then what lgtm checked and what is not done, and the buttons. Press J to go on, K to go back, and ← and → for the other version of a picture. No key says yes. **View** turns the letters off.

### In short

Each task page says the task in four lines, on a computer under **More**: what is done, what is checked, what is not done, and which decision it needs from you. The first and third line are the words of the worker, the second is what lgtm saw itself. When a task went back to the worker, the page says that the first three lines are about the try before.

### A task at work

On a computer the middle of the page shows who works on it: your terminal or the agent of the step, what it does right now, and the helpers it started, with arrows. "Right now" comes from Orca, in a few words such as "Runs npm test" or "Edits Sidebar.tsx". lgtm never shows the whole command, because a key can stand in it. Of a helper it only knows the task and the time.

### Parts

The parts of a task are drawn as blocks, with an arrow from each part to the ones that come after it. Open them with the tab **Parts** on a computer, or with the row that counts them on a phone. The address is `#/task/10/parts`. You can only look there, so nothing starts or stops.

- The colour and the word on a block say how the part stands: done, working, waiting or needs you. After the work is handed over it can also be "Not done", when the worker left it out, or "Not known", when the worker did not say.
- A blue arrow with dots means that someone works on the part it leads to.
- Below a part hang the helpers that work or worked on it, and your terminal when it does the part itself.
- **Whole task** has what belongs to no single part: the agents of the steps, helpers that named no part, and a question or a step that stopped.
- When a chat is closed or a task has ended, lgtm no longer knows the helpers. The parts keep their state, and the page says so.

The planner says which part needs which. At the start, `--part "low, after 1 | name"` does the same. The worker says which part it begins with `lgtm part`, and `/lgtm` tells it how.

### Questions

When Claude needs a decision from you, the task page shows the question, with answers to choose from when Claude gave some. Choose one and press **Send answer**, or answer in the terminal. lgtm saves an answer from the page as a decision and tells your chat. The page then follows it: on its way, waiting until your chat is free, or received.

### When your chat can't be told

lgtm knows your chat by Claude's own id, so it finds it again when you open it in another terminal with `claude --resume`. It keeps each message until the chat has read it, also when lgtm itself starts again. When something is in the way, the card turns amber and the page says what you can do:

| The page says | What to do |
|---|---|
| Your chat is not open | Open it in Orca with the command that the page shows. lgtm then tells it by itself |
| lgtm can't tell which terminal has your chat | Let the right chat run `lgtm here 3`. It then works on task 3 and gets its step. This also happens after `/clear`, because that begins a new chat |
| Your chat did not take the message | Look in its terminal for typed text that you did not send. Orca never writes into that |
| Orca did not pass the message on | See if Orca is open, with a project in it. lgtm keeps trying |

lgtm never guesses which chat it is. `node scripts/check-orca.ts` tries all of this with a real chat, after an update of Orca or Claude.

### The second look

After you asked for changes, the decisions you asked about come first, then everything else that is new. What is exactly as you saw it stands together in one stop. **Code** starts with the files that changed since you last answered. What you look at counts on all your devices, until its proof changes or you answer.

lgtm keeps the names of the tests that ran. When a test from before the task is gone, or is skipped now, the page names it before you say yes. This needs a test command that writes to `{results}`, and one earlier run on the code the task began with.

A task also says how long it took, how long it waited for you and how often it came to you. These are facts for you, not a score.

### What a review finds after your yes

In the ready-made teams code review comes after your yes. When it fails, the work goes back to Do. When it passes but would still fix something before the merge, the task stops and shows you what it found.

- **Fix these first** sends the work back to Do with the whole review. You check the result once more.
- **Merge anyway** goes on with exactly what you approved. The button follows the merge strategy, so in a project you merge by hand it says **Go on anyway**.

Small remarks stop nothing. Press the row of steps at the top to read all that it wrote. This works for every agent that has a step after yours, also in a team you made.

You can move code review before **You check** on the Teams page. Then a fault it finds goes back to Do without you, and you look at work that is already reviewed. It costs a review of work that you may still send back, and after your changes it runs again. `quick` leaves code review out in both orders.

### Messages on your phone

lgtm can tell your phone when a task begins to need you. It is off until you tap the bell at the top right of Work on your phone and turn on **Tell me on this device**. A browser that can't have messages shows no bell. On an iPhone, first add lgtm to your Home Screen and open it from there.

You get one message when a task is ready for you, has a question or stopped, and none when work goes well. It names only the number of the task. It travels through Apple, Google, Mozilla or Microsoft, whoever made your browser. The text is encrypted, so they see that a message was sent, and not what it says. A device that you turn off, or that takes its permission back, is forgotten.

## The adviser

When a task fails twice, lgtm asks your `adviser` agent once what to do differently. The answer appears beside the task. It never starts the task again, that stays your choice. A closed terminal or an Orca error is no failed try. You can switch this off for a team in its **Team actions** menu, and Quick has it off. You can also press **Ask the adviser** on any task that waits for you.

An ended task that had trouble can teach something. Press **Read them now** on the Lessons page, or run `lgtm learn`. One reading covers up to five tasks. lgtm checks that each lesson points to a real line in the history. When nothing proves the cause, the lesson gives none. New tasks get up to five lessons that fit, and up to three pages of your wiki. A task that no lesson fits gets none. lgtm finds those itself, so it costs no agent. It keeps which step got which lesson, only for the counts on the Lessons page. The counts change nothing about which lessons a task gets. They start again when a lesson is corrected.

Name the folder of your wiki under **General** in Settings to use it, or put this in `.lgtm/settings.yaml`. lgtm only reads the wiki, and the adviser writes to it after each reading.

```yaml
wiki: C:\path\to\wiki
lessons_after: 5   # leave this out to read only when you ask
```

### What changed in a picture

A decision with a picture shows its evidence in four frames, always in this order. lgtm draws them itself from what the worker handed over, so no worker can draw its own green tick.

- **You asked** has your own words, with your last comment when you sent the work back.
- **lgtm saw** has only what lgtm opened or ran itself: pages of the site, and tests.
- **Worker says** has one sentence for each picture on what is different and where to look, marked "Claim, not proof". `lgtm done` refuses a picture without that sentence. Every picture file that the worker made stands here too. A flow or a choice with one such file in it stands here as a whole.
- **Not done and risks** has what the worker says it left out, and what lgtm found: code that changed since, trouble before the merge, and high-risk parts.

A frame without proof says "No proof" and why. The names that a worker gave to steps and versions stand only under **Worker says**. On a phone the frames stand under each other. On a computer the pictures stand beside the words. You only read them, and your yes stays at the bottom. A decision that only tests prove shows its tests as before.

lgtm opens the page itself, once from the code the task started with and once from its newest commit, and compares the two. It marks what is different on **Now**. When the content only moved, it says so and marks the rest. When the worker claims a change and both pictures are the same, you read that in amber. After you sent work back, **Last try** shows what you saw then. When there is no picture from before, the page says why, and that never fails the task.

Both pictures are taken in a folder of their own beside the project, with the clock set to the same time. lgtm deletes every `.env` file there that Git does not track, also after it installed the packages, unless you set `env_files: copy`. A command in `run` that fetches keys by itself is yours to watch. Comparing works from top to bottom, so a column that moved beside another one gets many small marks. A bar that stays in place while you scroll can get a mark too.

The worker hands over one line for each thing to look at:

```
--shows "1 | test | the exact title of the test"
--shows "2 | page | /shop | The button is green now. Look below the prices."
--shows "3 | step | 1: open the menu | /shop or a picture file | The menu has one more line."
--shows "4 | design | A: calm header | /path or a file | Small logo, no picture."
```

A page has a before and a now. Steps are one flow, drawn with arrows. Only designs are versions to choose from, so a task needs at least two of them.

### Compare designs

Ask Claude for a few versions of a page and run it as a task. The review shows them small in a row and one of them large. **Compare side by side**, or a press on the large one, shows them side by side or on top of each other, at desktop and phone width. **Use B** writes your choice as a comment, and you can add what should still change. A page that changed opens large the same way, with its marks.

Keys there: ← and → for the other version, 1 to 9 to pick one, W for the width, Esc to close. The numbers and W go off with the other letters.

The first task of a project uses your normal folder. While it is open, each further task gets its own copy beside the project, with its own address and ports. `lgtm ports` lists them. Claude may ask once whether you trust a new copy, and the task waits for your answer.

`lgtm remove 3` deletes the copy of an ended task. It keeps the branch, and it keeps the folder when there is unsaved work.

### Decisions that follow from others

`lgtm decide 3 "text" --under 2` saves a decision that follows from decision 2 of task 3. At the start, `--decision "under 1 | text"` does the same, with the number of an earlier `--decision`. The task page then shows the decisions as a tree, and `lgtm history 3` says which one each follows from.

### Let a task wait for another

`lgtm start "title" --after 3` starts a task that waits for task 3. `lgtm link 5 --after 3` does the same for a task that exists, and `lgtm unlink 5 --after 3` ends it. A step that already runs goes on, and the next one waits.

Task 5 goes on by itself as soon as task 3 is done, which means every step passed and you approved it. When lgtm merges task 3, task 5 starts with its code. In a project where you merge by hand, or where a task is done once its pull request is open, lgtm doesn't wait for that, so task 5 mostly starts without it. A pull request that somebody closes counts as abandoned.

When task 3 is abandoned, task 5 never starts by itself. It moves to "Needs you" and tells you how to go on without task 3.

### When a program fails

When the terminal of an agent closes, or Orca or Git fails, nobody has judged the work. So the task stays at its step, waits half a minute and tries that step once more. The page says what it waits for. The second time the task stops, and **Try again** repeats only that step. It never costs you a second yes. When you write what should be different, the work goes back to Do instead, and you check it again.

### When your terminal stops

While a step is your terminal's turn, lgtm looks at its chat. When the chat does nothing for five minutes, lgtm reminds it once. When that doesn't help within five more minutes, or the terminal is closed, the card turns amber and says why. A chat that you open again later gets its reminder then. The step is still open, so `lgtm done` counts at any time. A chat that waits for you or for its helpers is left alone, and so is a task with an open question.

### Test together and merge

Unless you merge by hand, every task ends with two steps that lgtm does itself.

**Test together** puts the work on top of your newest main branch, in a folder of its own beside the project, and runs all checks there. A check with `once: true` is not run again when it passed in the Check step you said yes to, and the files, the command and the `.env` files are the same. Its line then says that the result was kept. Files that Git ignores, other than `.env` files, are not compared. Your own folder and your main branch stay as they are. One task goes after the other, so each is tested with the ones merged before it. When the work clashes or a check fails, it goes back to Do, and you check the solution again. The second failure stops the task.

**Merge** moves your main branch to exactly what was tested, on this computer only. With this strategy lgtm never pushes and never fetches, so get the newest work from your server yourself. When the main branch has other commits by then, lgtm tests again first. When you have unsaved work that the merge would overwrite, lgtm leaves everything as it is, stops and tells you which files. Commit or undo them and press **Try again**. lgtm then merges what it already tested, without new checks.

While you check, the page already says when a merge would clash with your main branch, or overwrite unsaved work there, with the names of the files. It only looks and changes nothing.

Your yes covers the commit you looked at. What is committed later is not merged. When files are in no commit, `lgtm done` refuses and lists them. Claude commits them, or leaves them out on purpose with `--leave`, and then the page still names them.

### How work reaches main

Each project has a merge strategy. Choose it in Settings, or put it in `.lgtm/projects/<name>.yaml`. In `.lgtm/settings.yaml` it is for every project that has none of its own. It counts for tasks you start from then on, and a task keeps the one it started with.

| In Settings | `merge:` | After your yes, when all checks passed |
| --- | --- | --- |
| Merge on this computer | `lgtm` | lgtm merges into main here and does not push. This is the default |
| Merge here and push to origin | `push` | lgtm merges here and pushes main to origin |
| Pull request on GitHub | `pull-request` | lgtm pushes the task's branch and opens a pull request |
| Push the branch only | `branch` | lgtm pushes the task's branch, and you merge it there, on any host |
| By hand | `hand` | lgtm does nothing more, also no test together. A done task stays under "Needs you" until its work is in your main branch, or until you delete the branch |

**Push** first asks origin for its newest main and tests on that. When main here and at origin each have commits of their own, lgtm stops and you bring them together. Commits on your main that are not at origin go along with the work, so the page names them before your yes. When others came after it, lgtm stops and names them. When origin refuses the push, for example because main is protected, the task stops and says so. GitHub lets owners and administrators push past such a rule unless the rule forbids that too, so choose a pull request when main is protected.

**A pull request** needs [gh](https://cli.github.com), signed in with `gh auth login`, and an origin on github.com. Its title is the title of the task, and its text has the results of the checks and nothing of your decisions. What happens once it is open is a choice too:

```yaml
merge: pull-request
pull_request:
  then: checks   # you (default), checks or open
  how: squash    # merge (default), squash or rebase
```

- `you`: you merge it on GitHub. The task stays under "Needs you" until it is merged or closed. Closing it for a moment and opening it again ends nothing.
- `checks`: lgtm merges it when all checks on GitHub are green, in the way that `how` says. A failed check or a clash goes back to Do, and you check the result again. When a workflow runs for the push and for the pull request, both runs must be green. When main at origin moved, lgtm tests again first. When GitHub runs no checks, wants a review or has an answer that lgtm doesn't know, lgtm merges nothing and asks you.
- `open`: the task is done as soon as the pull request is open.

While work waits at origin, lgtm looks there every 30 seconds, and the task doesn't count as an open one of its project. **Send it back** on its page returns it to Do with your words, and the next push goes to the same pull request. Once the work is in main at origin, main here follows, unless your unsaved work or your own commits are in the way. The history says which. Abandoning a task leaves its branch and its pull request at origin as they are, and the page says when the work went out just before that.

lgtm pushes only the work you approved, never forces a push, and never merges a pull request past a rule of GitHub. When others added commits to the task's branch at origin, the work goes back to Do to take them in. When origin has a branch of that name that the task never pushed, for example from lgtm on another computer, the task stops and asks you. It opens no window to sign in, so Git must be able to push without asking. Pushing to main can put your site live. The agents and your terminal still never push.

Going back to an older lgtm needs a copy of `.lgtm/lgtm.db` from before, because an older one can't open it.

### Checks

The first task of a project writes `.lgtm/projects/<name>.yaml` with the checks it finds in `package.json`. lgtm runs the checks of one task at a time, over all projects, and a card that waits for that names the other task. lgtm runs only what this file lists, so change it in Settings or in an editor when a check is missing or too slow:

```yaml
checks:
  - name: Tests
    run: npm test -- --reporter=junit --outputFile.junit={results}
    minutes: 10
site:
  run: npm run dev -- --port {port}
  address: http://localhost:3000
```

A check that takes long, like a browser test, can have `once: true`. lgtm runs all of it in the Check step, and agents are told to run only the piece that they doubt or changed. Their instructions, and `lgtm history`, show what it said the last time and where its log is. After your yes, **Test together** keeps that result when the files are exactly the same.

`scripts` lists the small programs of your project that agents use before they write their own. They fix a broken one in the same task, and propose a new one only when a second task needs it.

```yaml
checks:
  - name: Browser tests
    run: npm run e2e
    once: true
scripts:
  - name: seed
    run: npm run seed
    for: made-up data in a local database
```

lgtm needs `site` to take pictures of pages. It starts the site on a free port in the folder for pictures and closes it again, so `run` must have `{port}`. `address` is where you open the site yourself. The site also gets the time to show in `SITE_TIME`, if it wants to use it.

A site that needs a database or a login needs a small program that starts it with made-up data. `scripts/sites` has two examples: `lgtm.ts` for lgtm itself, and `ranking-site.ts` for a Next.js site with a Postgres database in memory. That one refuses to start beside an `.env` file that Git does not track.

`env_files: leave` is the default, so a copy gets no `.env` files. In a project that has them, lgtm also adds no `site` by itself, because the site may then use the real database. Set `env_files: copy` only when they point to a test database.

A decision counts as proven only when a test that lgtm ran shows it by name. For that, the test command must write a JUnit list to `{results}`. When Claude names a test that is not in that list, the task goes back to it once with the closest names. That is no failed try. The second time you see the decision without proof. lgtm takes pictures with your installed Chrome or Edge.

### Risky changes

Say in Settings or in the project file which changes need a yes of their own, whatever the plan says:

```yaml
risky:
  - name: Changes the database
    files: ["db/migrations/**", "src/store/!(*.test).ts"]
    lines: CREATE TABLE|ALTER TABLE   # leave this out when every change of these files counts
    database: true                    # ask only when no part of the plan says so already
  - name: Changes who can sign in
    files: [src/proxy.ts]
```

`files` counts from the top of the project and takes `*`, `**`, `{a,b}` and `!(…)`. Write `db/**` for all of a folder, because `db` alone matches only a file of that name. A `*` skips names that start with a dot, so name those yourself: `.github/**`. Square brackets have a meaning of their own, so write `app/*/page.ts` for `app/[id]/page.ts`. `lines` is a pattern that an added or removed line must match, in small or capital letters. A file that Git shows as binary counts as a match. Without `risky` lgtm asks only for the parts that the plan calls high risk. The file is outside your project, so a task can't change it, and a change of the file counts at once. lgtm reads the commit that your yes is for, and not what lies in the folder.

### Settings

**Settings** stands at the bottom of the sidebar and has all of this on one page. **General** is for all projects, and each project has its own settings below it. Press or rest on an **i** to read what something means.

A value of the project comes first, then the one under **General**. That goes for the merge strategy, the team, the open tasks, the silent minutes and the `.env` files. A new project has no such values of its own, so it follows **General** until you choose something else for it, and **Same as General** brings it back. An older project file may name some of these itself, mostly the team, `merge` and `env_files`. It keeps the values that it names until you choose **Same as General**. Checks, site, scripts and risky changes are only of a project. Agents at once, the wiki, lessons and Tailscale are only under **General**.

The team and the merge strategy count for tasks that start after you save, and everything else counts at once, except that a copy which a task has already keeps its `.env` files. What you type stays in your browser until you save or undo it.

Your teams, projects and settings are YAML files in `.lgtm` in your user folder, and you can change them in an editor too. The page changes only the values that differ and keeps your comments. A comment goes when you remove what it stands above, or when you give something another name and another command in one save. When a file changed after the page read it, the page doesn't write over it and lets you load it again. When `settings.yaml` has a mistake, lgtm goes on with the last good values, shows the mistake and lets no other device in until you correct it. A start with a mistake in it stops.

## Licence

The code is under the MIT licence, see `LICENSE`. The fonts in `src/web/fonts` are not part of it and keep their own licences, see below.

## Thanks

The Board and Order are drawn with [React Flow](https://reactflow.dev), which is free under the MIT licence.

The page uses [Geist](https://github.com/vercel/geist-font), under the SIL Open Font License 1.1, see `src/web/fonts/geist-licence.txt`. It is the font of Orca.

Geist has no Thai, so Thai is in [Anuphan](https://github.com/cadsondemak/Anuphan) by Cadson Demak, under the same licence, see `src/web/fonts/anuphan-licence.txt`. Both are included in `src/web/fonts`.

## Access

The server listens on this computer only, and every request needs the token in `.lgtm/token` in your user folder. Delete that file and restart lgtm to get a new token.

### From your phone or another computer

You need Tailscale on both devices, signed in with the same account. lgtm itself keeps listening on this computer only. Tailscale passes the requests on, and lgtm lets in only the account that this computer is signed in with.

1. Turn on Tailscale under **General** in Settings, or add `tailscale: true` to `.lgtm/settings.yaml`.
2. Run `tailscale serve --bg 4517`. It stays on after a restart of the computer.
3. Open the address that `tailscale serve status` shows, on the other device.

`tailscale serve --https=443 off` turns it off. The first visit makes a certificate for the address, and the name of your computer then stands in a public list of certificates. Rename the computer in Tailscale first if that name says too much. Never use `tailscale funnel` for lgtm, because that opens the address to the internet. lgtm would still refuse everyone there.

Whoever holds an unlocked device of yours can approve work in lgtm, and can change the settings, also the commands that lgtm runs on this computer. Only the risky changes of a project can't be changed from another device.

## What lgtm reads of Claude

To show chats outside Orca and the helpers inside a chat, lgtm reads three kinds of files in Claude's folders: `sessions/<number>.json` for the chats that run and their ids, the end of a chat's transcript in `projects`, and the `subagents` folder beside that transcript. It only reads them, and it never opens the `.key` files there. Values from your `.env` files are hidden in everything it shows. A chat in your home folder, or above it, is private: its title, its words and what its helpers do never leave the server. While its terminal has an open lgtm task, you do see its helpers and what they do, but still not its title or its words. A chat outside Orca that is in none of your projects is private too. The page gets only its state, its times and how many helpers work or are done.

## Check a change

```
npm test
npm run typecheck
npm run paths        # every move a loop can make
npm test -- walk     # proves on every path that only what you approved is merged
npm run check-orca   # tries each Orca feature lgtm needs, with one short agent
```

`npm run demo` serves the pages with made-up work in every state, on port 4543. It has its own folder, its own Orca and its own chats, so it never touches yours. It builds the page into that folder too, so it also runs in the main folder beside your real lgtm.

```
npm run check-ui                                         # starts a demo, checks every page in Chrome at several sizes, and stops it
node scripts/check-ui.mjs 5,12                           # only two of its slices. Add a port to use a demo that runs already
node scripts/demo/demo.ts start 4600                     # starts a demo and comes back when it is ready. `stop 4600` ends it
node scripts/demo/shots.mjs 4600 <folder> home           # takes pictures of pages of that demo
node scripts/compare-pictures.ts <before> <now>          # says what is different between two pictures, or two folders of them
node scripts/read-db.ts "SELECT id, open FROM tasks"      # reads lgtm's own database, and can't change it
node scripts/where-time-goes.ts 11 --chats a1b2,c3d4     # what the time inside the steps of a task went to. Name every chat that worked on it
```
