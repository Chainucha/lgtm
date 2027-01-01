# Settings

Change settings on the **Settings** page, or in the files behind it. The files are in `.lgtm` in your user folder:

| File | What it is for |
|---|---|
| `settings.yaml` | **General**: all projects |
| `projects/<name>.yaml` | One project |
| `teams/<name>.yaml` | One team |

On the page, press or rest on an **i** to read what a setting means.

How much room lgtm takes, backups, and deleting old work are on the page **Database**. See [Space and backups](database.md).

## Which value counts

A project can have its own team, merge strategy, number of open tasks, silent minutes, and `.env` rule. If it has no value of its own, it follows **General**. **Same as General** removes the project's own value.

When a project has as many open tasks as you allow, a new one waits in [the queue](tasks.md#when-a-project-is-full).

| Only in General | Only in a project |
|---|---|
| Agents at once, models, compacting, limit of tokens, wiki, lessons, Tailscale | Checks, site, scripts, risky changes |

An older project file may already name its team, `merge`, and `env_files`. It keeps those until you choose **Same as General**.

A change of the team or the merge strategy counts for tasks that start after you save. Everything else counts at once, with two exceptions. A copy that a task already has keeps its `.env` files, and an agent that already runs keeps [its size for compacting](#when-agents-compact).

### Files and the page together

- The page changes only the values that differ, and keeps your comments. A comment goes when you remove what it is about, or when you change both the name and the command of something in one save.
- If a file changed after the page read it, the page does not write over it and lets you load it again.
- What you type stays in your browser until you save or undo it.
- If `settings.yaml` has a mistake, lgtm goes on with the last good values and shows the mistake. No other device can open lgtm until you correct it. lgtm does not start with a mistake in this file.

## Checks

The first task of a project writes its project file, with the checks that it finds in `package.json`. lgtm runs only what this file lists:

```yaml
checks:
  - name: Tests
    run: npm test -- --reporter=junit --outputFile.junit={results}
    minutes: 10
```

- **`{results}` makes tests count as proof.** A decision is proven only when a test that lgtm ran shows it by name, so the test command must write a JUnit list to `{results}`.
- **`minutes`** is the longest time that the check may take.
- **`once: true`** is for a slow check, such as a browser test. lgtm runs it in the Check step. **Test together** then keeps that result if the files, the command, and the `.env` files are the same. Files that Git ignores, other than `.env` files, are not compared. Agents are told to run only the piece that they doubt or changed. `lgtm history` shows them the last result and where its log is.

lgtm runs the checks of one task at a time, over all projects. A card that waits for this names the other task.

### Scripts

`scripts` lists the small programs of your project, so agents use them before they write their own. An agent that finds a broken one fixes it in the same task. It proposes a new one only when a second task needs it.

```yaml
scripts:
  - name: seed
    run: npm run seed
    for: made-up data in a local database
```

## Models

`models` lists the Claude models that the planner and you can choose from, from the cheapest to the strongest:

```yaml
models: [haiku, sonnet, opus]   # the default
```

A name is one word that Claude Code takes after `--model`, such as `opus` or `claude-opus-5-6`. It can end like `opus[1m]`, and then it needs quotes inside such a list: `[haiku, "opus[1m]"]`. The order matters, because for risky work lgtm takes only the last one from the planner. See [The model of each step](tasks.md#the-model-of-each-step).

A step of a team can have a model of its own. Choose it under **Model** on the **Teams** page, or write it in the file of the team:

```yaml
  - id: review
    name: Code review
    who: code-reviewer
    model: opus
```

If the variable `LGTM_MODEL` is set when lgtm starts, every agent gets that model and no choice counts. lgtm does not start when that is no name of a model.

## Pictures of your site

lgtm needs `site` to take pictures of pages:

```yaml
site:
  run: npm run dev -- --port {port}
  address: http://localhost:3000
```

`run` must have `{port}`, because lgtm starts the site on a free port and closes it again. `address` is where you open the site yourself. lgtm uses your installed Chrome or Edge.

lgtm takes the pictures in a folder of its own beside the project, with the clock set to the same time. The site gets that time in `SITE_TIME`.

If your site needs a database or a login, write a small program that starts it with made-up data. `scripts/sites` has two examples. `lgtm.ts` starts lgtm itself. `ranking-site.ts` starts a Next.js site with a Postgres database in memory, and refuses to start beside an `.env` file that Git does not track.

### `.env` files

`env_files: leave` is the default. A copy of the project then gets no `.env` files, and lgtm deletes every `.env` file that Git does not track from its folder for pictures. In a project with `.env` files, lgtm adds no `site` by itself, because the site might use the real database.

**Set `env_files: copy` only when your `.env` files point to a test database.**

lgtm can't see what your own commands do. If a command in `run` fetches keys by itself, check that yourself.

## Risky changes

A plan can miss a risk. List the changes that need a yes of their own, whatever the plan says:

```yaml
risky:
  - name: Changes the database
    files: ["db/migrations/**", "src/store/!(*.test).ts"]
    lines: CREATE TABLE|ALTER TABLE   # leave this out when every change of these files counts
    database: true                    # ask only when no part of the plan says so already
  - name: Changes who can sign in
    files: [src/proxy.ts]
```

When a change matches, the review gets one more stop that shows only that code. lgtm reads the commit that your yes is for, not what is in the folder. Without `risky`, lgtm asks only for the parts that the plan calls high risk.

How to write `files` and `lines`:

- `files` counts from the top of the project and takes `*`, `**`, `{a,b}`, and `!(…)`.
- Write `db/**` for all of a folder. `db` alone matches only a file of that name.
- `*` skips names that start with a dot, so name those yourself: `.github/**`.
- Square brackets have their own meaning, so write `app/*/page.ts` for `app/[id]/page.ts`.
- `lines` is a pattern that an added or removed line must match, in small or capital letters. A binary file counts as a match.

The project file is outside your project, so a task can't change it. A change of the file counts at once.

## How work reaches main

Choose the merge strategy under **General** or for one project:

| In Settings | `merge:` | After your yes, when all checks passed |
|---|---|---|
| Merge on this computer | `lgtm` | lgtm merges here, into the branch that the task started from, and does not push. This is the default |
| Merge here and push to origin | `push` | lgtm merges here and pushes main to origin |
| Pull request on GitHub | `pull-request` | lgtm pushes the task's branch and opens a pull request |
| Push the branch only | `branch` | lgtm pushes the task's branch, and you merge it there, on any host |
| By hand | `hand` | lgtm does nothing more, and does not test together |

With **By hand**, a done task stays under "Needs you" until its work is in the branch it merges into, or until you delete the task's branch. If the branch it merges into is gone, the task says so.

Only work for main is ever pushed. A task that [merges into another branch](tasks.md#where-a-task-works) is always merged on this computer, whatever you choose here. With **By hand** you merge that one yourself too.

These rules are the same for every strategy that pushes:

- lgtm pushes only the work that you approved. It never forces a push. The agents and your terminal never push.
- Git must be able to push without asking, because lgtm opens no window to sign in.
- If others added commits to the task's branch at origin, the work goes back to Do to take them in.
- If origin has a branch of that name that the task never pushed, the task stops and asks you.
- **Pushing to main can put your site live.**

### Merge here and push

lgtm first gets the newest main from origin and tests on that.

- If main here and main at origin each have commits of their own, lgtm stops, and you bring them together.
- Commits on your main that are not at origin go along with the work. The page names them before your yes. If others came after it, lgtm stops and names them.
- If origin refuses the push, for example because main is protected, the task stops and says so.

GitHub lets owners and administrators push past the protection of main, unless the rule forbids that too. If main is protected, choose a pull request.

### Pull request on GitHub

You need [gh](https://cli.github.com), signed in with `gh auth login`, and an origin on github.com. The title of the pull request is the title of the task. Its text has the results of the checks, and nothing of your decisions.

```yaml
merge: pull-request
pull_request:
  then: checks   # you (default), checks or open
  how: squash    # merge (default), squash or rebase
```

| `then` | What happens once the pull request is open |
|---|---|
| `you` | You merge it on GitHub. The task stays under "Needs you" until it is merged or closed |
| `checks` | lgtm merges it when all checks on GitHub are green, in the way that `how` says |
| `open` | The task is done |

With `checks`:

- A failed check or a clash goes back to Do, and you check the result again.
- If a workflow runs for the push and for the pull request, both runs must be green.
- If main at origin moved, lgtm tests again first.
- If GitHub runs no checks, wants a review, or gives an answer that lgtm does not know, lgtm merges nothing and asks you. It never merges past a rule of GitHub.

While work waits at origin, lgtm looks there every 30 seconds. The task does not count as an open one of its project. **Send it back** on its page returns it to Do with your words, and the next push goes to the same pull request. If you close a pull request for a moment and open it again, the task goes on.

Once the work is in main at origin, main here follows, unless your unsaved work or your own commits are in the way. The history says which. If you abandon a task, its branch and its pull request stay at origin. The page says so if the work went out just before that.

## When agents compact

Claude sums up a long conversation, so that it fits and costs less. It decides by itself when to do that. The size counts in tokens. A token is a piece of a word, and 100,000 tokens are roughly 75,000 English words. To choose the size for the agents of lgtm, use **Compact at** under **General**, where you type thousands of tokens, or `settings.yaml`:

```yaml
compact_at: 200000   # tokens, from 100000 to 1000000. Leave this out for Claude's own size
```

An agent does it shortly before that size. A change counts for agents that start after you save. Your own chats keep their size, also for the steps in your terminal.

A small size has a price. The agent forgets details, and Claude stops an agent that fills the conversation again at once, for example with several big files. lgtm then does the step once more. If that fails in the same way, the task stops, and its history says why. Choose a larger size and press **Try again**.

## Limit the tokens of a task

A task can go round many times and use a lot of tokens before you notice. To stop that, turn on **Limit the tokens of each task** under **General**. The page suggests 15 million weighted tokens. [What a task used](tasks.md#what-a-task-used) says what weighted means. The limit is off until you turn it on. A [loop on auto](tasks.md#a-loop-on-auto) always has one, and without yours it gets 15 million. In `settings.yaml` it looks like this:

```yaml
token_limit: 15000000   # weighted tokens for each task, from 100000 to 1000000000. Leave this out for no limit, except in a loop on auto
```

A change counts at once, also for tasks that have begun. A task over its limit [stops and asks you](tasks.md#a-task-is-over-its-limit-of-tokens) before its next step. A step that runs is never cut off, so a task can use more than its limit.

## Wiki and lessons

If you keep a wiki, name its folder under **General**, or in `settings.yaml`:

```yaml
wiki: C:\path\to\wiki
lessons_after: 5   # leave this out to read only when you ask
```

New tasks then get up to three pages of the wiki that fit. lgtm only reads the wiki. The adviser writes to it after each [reading](tasks.md#lessons-and-the-adviser).

The folder needs an `index.md` that lists each page under a heading with the name of its folder:

```markdown
## topics
- [[screenshots]]: how the pictures are taken
```

This line stands for the file `topics/screenshots.md`. lgtm leaves out the pages under `sources`.
