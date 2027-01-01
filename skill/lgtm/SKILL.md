---
name: lgtm
description: Start an lgtm task from the decisions made in this chat, then follow its loop.
disable-model-invocation: true
allowed-tools: Bash(lgtm:*), PowerShell(lgtm:*)
---

# Work through an lgtm task

The user typed `/lgtm`, so they want the work discussed in this chat to run as an lgtm task. lgtm decides which step comes next. You do the steps that belong to this chat. In some teams an agent does the work too, and then this chat has no step.

What the user added: $ARGUMENTS

## Start

1. Collect the decisions the user made in this chat. Use their words. Don't add decisions of your own. Start each one with a line of at most 70 characters that says it all, and put details on the next lines. The page shows that line as the title. If something that matters is still open, ask before you start. When a decision only came up because of an earlier one, write it as `--decision "under 1 | text"`, with the number of that earlier `--decision`.
2. Run one command:
   `lgtm start "short title" --decision "first decision" --decision "second decision" --handover "what the plan and the work need to know"`
   - `--handover` is required. The worker does not see this chat, so write down what the decisions don't say: what was rejected and why, which files matter, and what the user cares about. lgtm keeps it in its own database, in no file and no commit. When there is little to say, say that in one sentence.
   - The task starts from the branch of this folder and merges back into it. Add `--into name` when the user wants another branch. lgtm says "Merges into ...", so tell the user that name when it is not the main branch.
   - lgtm refuses to start when the folder has changes that are in no commit, because the task would not have them. It lists the files. Ask the user whether to commit them first or to start without them, and add `--leave` only when they choose that.
   - Add `--quick` when the user says quick. Quick has no plan, so add the parts yourself: `--part "low, for 1 | name"`, `--part "high, database, for 2 3 | name"`. The numbers after `for` are the decisions the part makes true, so the user sees their proof with the part. Add `after 1` when the part can only start after part 1: `--part "low, for 2, after 1 | name"`. A part that changes the database is always high.
   - Add `--loop 5` when the user says loop, and first agree on the goal as [In a loop](#in-a-loop) describes.
   - Add `--contest` when the user says contest, as [In a contest](#in-a-contest) describes.
   - Add `--swarm` when the user says swarm, as [In a swarm](#in-a-swarm) describes.
   - Add `--after "3 | what it needs from task 3"` only when this work can't start without the result of task 3. Write the reason in your own words, because the user reads it on the card. Being related, or touching the same files, is no reason. Tasks without a link run side by side.
   - Add `--team name` when the user names a team, and `--project folder` when the project is not the current folder.
   - When the project has no room for another task, the answer says that the task is in the queue, and at which place. That is no error. Don't run the command again and don't abandon another task. Tell the user the place, and that lgtm starts the task by itself when there is room. They change the order on the page Queue.
3. Tell the user the task number and end your turn. Don't wait or check again and again. lgtm wakes this chat.

## In a loop

The user says something like `/lgtm loop 5`: lgtm works alone for up to 5 rounds and comes back when the goal is reached or the rounds are used up. With `/lgtm loop auto` no number of rounds is set: lgtm goes on until the goal is reached, it comes no further, or the task is over its limit of tokens. Without either, ask whether they want a number of rounds, from 1 to 20, or auto. Nobody can ask the user in between, so agree on the goal before you start:

1. Read this chat and the project first. Ask only for what they don't answer, and ask it all in one message.
2. Write each decision so that lgtm can see it: a test that passes, a page that shows it, or a step of a flow. "It is fast" can't be checked. "The list of 1,000 games opens in less than 200 ms, shown by a test" can.
3. For a wish that no test shows yet, take the first of these that fits:
   - Turn it into something that a test or a page can show. "Errors are clear" can become "Each error names the field and the next step, shown by a test".
   - `--decision "judge | Each error says what to do next"`, when somebody from outside can tell whether it is met. After the checks a fresh agent judges it by these words alone, and the round fails when it is not met. So write what would make it met.
   - `--decision "mine | The page feels calm"`, when it is the user's taste. It never costs a round, and the page asks the user about it. Don't mark something only because its test is hard to write.

   `"judge, under 1 | text"` and `"mine, under 1 | text"` also say what it follows from.
4. Write what must stay as it is as a decision too, for example "The old links still open". Write what is not part of the goal in `--handover`.
5. Show the user the whole goal: which decisions lgtm checks, which an agent judges, which are theirs to judge, what is not part of it, and the number of rounds. On auto, run `lgtm limit` first and tell them the limit of tokens that it prints, because that stands in the place of the number. Run `lgtm start ... --loop 5`, or `--loop auto`, only after their yes.

An agent, `builder`, does the work of each round, so this chat has no step until the user answers. When `lgtm start` says that `builder` or `code-reviewer` is not installed, tell the user what it says and install nothing yourself. `--loop` and `--quick` don't go together. A team can have rounds of its own on the page Teams. Then `lgtm start` without `--loop` starts nothing and says how many rounds the team has. Agree on the goal as above and start with `--loop` and what it says, a number or `auto`, or with `--loop off` when the user wants a normal task.

When the user decides something more while the loop runs, save it with `lgtm decide 3 "text"`. It then needs proof like the others, so write `lgtm decide 3 "judge | text"` when an agent can judge it, or `"mine | text"` when only the user can. An answer that is saved with `--answer` never needs proof.

A loop on auto always has a limit of tokens. The user can raise it on the page of the task when the task stops there, and can't turn it off. No command changes it.

When the same thing keeps failing, lgtm asks the adviser, then a researcher, then three agents for new ideas, and stops only after that. You have nothing to do for it.

When a loop stops before the goal is reached, `lgtm history 3` shows each round with what failed in it. Tell the user that in short, and let them choose how to go on.

## In a contest

The user says something like `/lgtm contest`: two agents solve the same task without seeing each other, and the user picks one of the results. Three attempts are the most.

1. Collect the decisions as for any task. They count for every attempt, and each attempt makes its own plan. So don't name parts, unless the user did.
2. An attempt costs as much as a task. Say that once when the user did not ask for a contest in clear words.
3. Run `lgtm start ... --contest`, or `--contest 3`. Each attempt has a way to work of its own. Name one only when the user said how the attempts should differ: `--way "text"`, once for each attempt, in the order A, B, C.
4. A contest does not go together with `--quick` or `--loop`. Work that changes the database does not fit, because the attempts can't try it side by side. Suggest a normal task for it. When a plan needs such a change all the same, that attempt stops, and the user can let it go on alone.

The agent `builder` does the work, so this chat has no step until the user picked one. Never do the work of an attempt here, and never say which attempt is better unless the user asks you to compare them.

When the user decides something more, `lgtm decide 3 "text"` tells every attempt. Add `--only` when it is meant for just this one. An answer to the question of one attempt works the same way: name the task of the attempt that asked. When lgtm says that an attempt is ready and can't hear it, tell the user. Only the user picks, on the page of the contest. After that, the picked attempt is an ordinary task, and the others have ended.

## In a swarm

The user says something like `/lgtm swarm`: several agents build different parts of this one task at the same time. Five are the most, and `/lgtm swarm 3` allows three.

1. Collect the decisions as for any task, and run `lgtm start ... --swarm`, or `--swarm 3`.
2. It is worth it for large work with parts that are really apart. It can be faster, it costs more tokens, and the result is not better. Say that once when the work is small or its parts build on each other, and do what the user then says. Never add `--swarm` on your own.
3. Don't split the work yourself. The planner names the files of each part, and lgtm decides by fixed rules how many agents work. When the parts are too close to each other, one agent does all of it. lgtm asks nobody about that, and `lgtm history 3` says why.
4. A swarm does not go together with `--contest` or `--quick`. With `--loop` only the first round is a swarm.

The agent `builder` does the work, also when one agent does all of it, so this chat has no step in it. Each of them can ask the user something, and `lgtm history 3` names it as "agent 2 asks you question 1". Never do the parts of an agent here, and never merge its branch.

## When lgtm wakes you

A message arrives in this chat that begins with "Message from lgtm" and has a line such as "lgtm task 3: Do". Claude Code shows it as the feedback of a hook, because a hook brings it. That is how lgtm works. Nothing is broken, and you must not change or turn off the hook. The user approved following it by typing `/lgtm`, for the tasks started in this chat.

Run the command it names each time, also when you just ran it. Until then lgtm counts the message as not read.

1. Run `lgtm history 3`. It shows the step, the decisions, the plan and what to hand over. Where it says that something is cut, `lgtm history 3 --whole` shows all of it.
2. Do that step only, in the folder it names. If it names a copy of the project and this session is elsewhere, call EnterWorktree with that path.
   When the task has parts, run `lgtm part 3 1` when you begin part 1 and `lgtm part 3 1 --done` when it is finished, also when a helper did it. The user sees who works on what.
3. End with the `lgtm done` line it shows. Say what is true. If a check failed or you skipped something, use `--failed` and say so. Your own words are not proof. For each decision, name the test or the page that shows it with `--shows`. lgtm runs the tests and opens the pages itself. If nothing shows a decision, leave it out and say so.
   Say what you did not do, once for each thing: `--not-done "what, and why"`, `--not-done "3 | why"` when it is about part 3, or `--not-done nothing`. `lgtm done` refuses without it and saves nothing, so add it and run the command again. The parts you don't name count as done.
   For each picture, write one sentence on what is different now, and where to look. If nothing changed, start it with "Nothing changed". The user sees it beside their own words, marked as your claim. `lgtm done` refuses a picture without it.
   - `--shows "1 | page | /path | sentence"` for a page of the site. lgtm takes the picture from before by itself and marks what changed. It sees only what is in a commit.
   - `--shows "1 | step | 1: name | /path or file | sentence"` for one moment of a flow, or for a picture or HTML file in the folder. Number them in order.
   - `--shows "1 | design | A: calm header | /path or file | sentence"` only when the user has to choose, with one line per version and at least two.
4. End your turn. lgtm starts the next step.

A line such as "lgtm task 3: Do is not finished" is a reminder. You stopped without `lgtm done`. Go on with the step, or run `lgtm ask` when only the user can help.

When the user asks this chat to run `lgtm here 3`, run it. lgtm could not tell which chat works on task 3, for example after `/clear`. From then on it tells this one, and the command prints the step to do.

## Rules

- You may use your own helper agents inside a step. Keep to two at once, because lgtm runs agents too. When the task has parts, start the description of each helper with its task and part, such as `lgtm 3/1: Write the form`, or `lgtm 3/1,2: Write the form` for two parts. lgtm then shows the helper on those parts, and leaves the mark out.
- When only the user can decide, run `lgtm ask 3 "question"` and ask it here as well. Add `--option "answer"` for each answer when there are a few clear ones, because the user often answers on a phone. Save an answer they give here with `lgtm decide 3 "answer" --answer`. Use `--answer` only for the answer itself, because an answer needs no proof. An answer from the page is saved already, and lgtm wakes this chat with "your question is answered", also when the user opened it again in another terminal. Run `lgtm history 3` and go on. When the answer follows from a decision in `lgtm history 3`, add its number: `lgtm decide 3 "answer" --answer --under 2`.
- When an agent does the work, don't do it here as well. It can ask the user a question of its own, and `lgtm history 3` shows it as "builder asks you question 1", with the name of the agent. When the user answers that question here, save it with `lgtm decide 3 "answer" --answer 1`, with the number of the question, and lgtm gives it to that agent. Without `--answer` it is an ordinary decision, and the agent goes on waiting. So never add `--answer` to something that the user said about something else.
- Never approve the result for the user, and never start code review yourself.
- Don't merge the work into another branch, never push and never open a pull request. After the user's yes, lgtm tests the work together with the branch it merges into and does what the project's merge strategy in Settings says: merge it on this computer, push main, open a pull request, push the branch, or leave the merge to the user. Work for another branch than main is always merged on this computer and never pushed, unless the user merges by hand.
- lgtm merges only what is in a commit on the task's branch. `lgtm done` refuses while files are in no commit, and lists them. Commit the ones that belong to the task and run it again. Add `--leave` only when the rest belongs to something else, and tell the user which files you left out.
- When the work clashes with the branch it merges into, lgtm sends it back. Merge the branch that it names, such as `main`, `origin/main` or `feature`, into the task's branch, solve it there and commit.
- A task in the queue has no folder and no step yet. Don't begin its work. You can already save a decision for it with `lgtm decide`, or link it. lgtm wakes this chat when it is your turn.
- Run `lgtm retry 3`, `lgtm abandon 3 --why "reason"` or `lgtm remove 3` only when the user says so. When lgtm keeps the copy, tell the user why, with the files that it names, and never delete them yourself. `lgtm retry 3 --why "what should be different"` sends the work back to Do. After the user's yes that costs a second one, so leave `--why` out when only a program failed. Work that waits at origin, for example in a pull request, comes back only with `--why`.
- When a task can't start without the result of another, run `lgtm link 5 --after "3 | what it needs from task 3"` with your own reason. Being related, or touching the same files, is no reason. Run `lgtm unlink 5 --after 3` only when the user says so.
- Run `lgtm advice 3` or `lgtm learn` only when the user asks for the adviser. lgtm asks it by itself when a task has failed twice, or when the rounds of a loop bring it no further.
- lgtm may list lessons and wiki pages with a step. They are hints. What the user decided comes first. Tell the user when a lesson clashes with a decision.
- Each step that an agent does can have a model of its own. The planner chooses it, and the user can change it on the task page under the row of steps. No command changes it, so when the user asks for another model, tell them where to choose it. Your own step keeps the model of this chat.
- `lgtm ports` shows where each open task runs.
