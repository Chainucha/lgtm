# Set up the agents

lgtm starts an agent for some steps of a team. An agent is a Markdown file with a prompt, and Claude Code reads it from `.claude/agents` in your user folder. This guide describes how to install the templates in this repository and how to make them your own.

## The templates

| File | Used for |
|---|---|
| [`tech-lead.md`](../../templates/agents/tech-lead.md) | The plan in the **Build** team, and new ideas when a [loop is stuck](tasks.md#when-a-loop-is-stuck) |
| [`code-reviewer.md`](../../templates/agents/code-reviewer.md) | Code review in the **Build** and **Design** teams, and what [no test can show](tasks.md#let-a-task-work-in-a-loop) in a loop |
| [`ux-ui-designer.md`](../../templates/agents/ux-ui-designer.md) | The plan in the **Design** team |
| [`builder.md`](../../templates/agents/builder.md) | The work [in a loop](tasks.md#let-a-task-work-in-a-loop) and [in a contest](tasks.md#let-attempts-compete), and that of each agent [in a swarm](tasks.md#let-several-agents-share-the-work). Choose it for **Do** in a team when an agent should always [do the work](#let-an-agent-do-the-work) |
| [`researcher.md`](../../templates/agents/researcher.md) | The plan and the work in the **Research** team, and facts when a [loop is stuck](tasks.md#when-a-loop-is-stuck) |
| [`adviser.md`](../../templates/agents/adviser.md) | Advice when a task fails twice or a loop comes no further, lessons, and the last look in the **Research** team |

Each one is only a prompt. It needs no skills, plugins or other files.

## Install them

Run one of these in the `lgtm` folder. Both leave a file alone that you already have.

On Windows, in PowerShell:

```
robocopy templates\agents $HOME\.claude\agents /XC /XN /XO
```

On macOS or Linux:

```
mkdir -p ~/.claude/agents
cp -n templates/agents/*.md ~/.claude/agents/
```

Open **Teams** in lgtm to check. A step whose agent is missing has a warning.

Claude can use these agents in your other chats too, because they are in your user folder.

## Make them your own

- **Add the rules of your team.** Each file ends with **Rules of this team**. Replace "None yet." with what a new colleague would need to know, for example "Never change the public API without a new version" or "Reply in Thai".
- **Choose a model.** Add a line such as `model: opus` at the top of the file. Without it, the agent uses your normal model. A team, the planner or you can choose another one for [a step](tasks.md#the-model-of-each-step).
- **Change what an agent can do.** `tools` at the top lists its tools. Keep both `Bash` and `PowerShell` for an agent that runs commands, because some Windows computers have only one of them.
- **Keep the name.** lgtm finds an agent by the `name` at the top of its file. If you change it, choose the new name on the **Teams** page. Keep `adviser`, `code-reviewer`, `builder`, `researcher` and `tech-lead`, because lgtm looks for these names itself.

## Let an agent do the work

In the ready-made teams, Claude does the **Do** step of Build and Design in your own chat. An agent can do it too. Open **Teams**, choose the step, and choose `builder` or another agent that edits files. Then your chat stays free, and each try of the step starts with a fresh agent. A task [in a loop](tasks.md#let-a-task-work-in-a-loop) uses `builder` for this by itself.

- **It works on the branch of the task and commits there.** If it finishes with files in no commit, lgtm asks it once to commit them or to name them as left out. The task page shows what is still in no commit.
- **It can ask you.** The task page, the board and your phone show the question, and the task waits. Your answer goes to the same agent, and it goes on where it stopped. What you decide without answering the question reaches the agent together with the answer. Answer there, and not in the terminal of the agent. If you wrote in its terminal all the same, the question stays open until the agent is finished or asks something else. If that agent is gone, a fresh one starts the step again and reads your answer with the other decisions. An agent that waits for your answer does not count in **Agents at once**.
- **Its permissions are the ones in your Claude settings.** `builder.md` sets none. When Claude asks for a permission that your settings don't give, the card turns amber, and the agent waits until you [answer in its terminal](tasks.md#an-agent-waits-for-you). So allow there what the work needs, such as editing files, `git commit`, `lgtm part` and your tests.

## Write your own agent

Any agent in `.claude/agents` can do a step. Choose it on the **Teams** page. The [Claude Code documentation](https://code.claude.com/docs/en/sub-agents) describes the format of the file.

lgtm sends the agent a brief with the decisions, what happened so far, and what to hand over. The last message of the agent must begin with one of these lines, and the brief says so:

```
LGTM: passed - why, in one sentence
LGTM: failed - why, in one sentence
```

An agent that does the work before your check can also end its turn with a question, and the brief tells it how:

```
LGTM: asks - the question
OPTION: an answer to choose
OPTION: another answer
```

If your agent has an answer format of its own, tell it that the brief comes first.
