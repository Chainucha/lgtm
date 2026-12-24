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

lgtm opens in a tab in Orca. Run `npm start` again to open another tab. Press Ctrl+C in the first terminal to stop it.

## Run a task

1. Talk the work through with Claude in an Orca terminal, inside the project.
2. Type `/lgtm`. Add `quick` for a small change without a plan.
3. lgtm starts the agents and wakes the terminal when it is Claude's turn to code.

A Claude window where you never type `/lgtm` works as before.

The first task of a project uses your normal folder. While it is open, each further task gets its own copy beside the project, with its own address and ports. `lgtm ports` lists them. Claude may ask once whether you trust a new copy, and the task waits for your answer.

Your teams, projects and settings are YAML files in `.lgtm` in your user folder.

## Font

The page uses [Anakotmai](https://peoplesparty.or.th/font-anakotmai/) by Cadson Demak, included in `src/web/fonts`.

Settle the licence before you share lgtm. The download page offers the font free for any use, but the licence text inside the font file forbids embedding it and giving it away.

## Access

The server listens on this computer only, and every request needs the token in `.lgtm/token` in your user folder. Delete that file and restart lgtm to get a new token.

## Check a change

```
npm test
npm run typecheck
npm run paths        # every move a loop can make
npm run check-orca   # tries each Orca feature lgtm needs, with one short agent
```
