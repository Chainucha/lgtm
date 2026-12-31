# Set up the agents

lgtm starts an agent for some steps of a team. An agent is a Markdown file with a prompt, and Claude Code reads it from `.claude/agents` in your user folder. This guide describes how to install the templates in this repository and how to make them your own.

## The templates

| File | Used for |
|---|---|
| [`tech-lead.md`](../../templates/agents/tech-lead.md) | The plan in the **Build** team |
| [`code-reviewer.md`](../../templates/agents/code-reviewer.md) | Code review in the **Build** and **Design** teams |
| [`ux-ui-designer.md`](../../templates/agents/ux-ui-designer.md) | The plan in the **Design** team |
| [`researcher.md`](../../templates/agents/researcher.md) | The plan and the work in the **Research** team |
| [`adviser.md`](../../templates/agents/adviser.md) | Advice when a task fails twice, lessons, and the last look in the **Research** team |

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
- **Keep the name.** lgtm finds an agent by the `name` at the top of its file. If you change it, choose the new name on the **Teams** page. Keep `adviser` and `code-reviewer`, because lgtm looks for these two names itself.

## Write your own agent

Any agent in `.claude/agents` can do a step. Choose it on the **Teams** page. The [Claude Code documentation](https://code.claude.com/docs/en/sub-agents) describes the format of the file.

lgtm sends the agent a brief with the decisions, what happened so far, and what to hand over. The last message of the agent must begin with one of these lines, and the brief says so:

```
LGTM: passed - why, in one sentence
LGTM: failed - why, in one sentence
```

If your agent has an answer format of its own, tell it that the brief comes first.
