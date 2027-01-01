# Change lgtm itself

You need Node 26 or later. Run the commands in the `lgtm` folder.

## Check a change

```
npm test             # all unit tests
npm run typecheck
npm run check-ui     # starts a demo, checks every page in Chrome at several sizes, and stops it
npm run check-claude # tries how lgtm starts, reads and stops an agent, also one that leaves a command running
npm run check-orca   # tries each Orca feature that lgtm needs, with one short chat
```

Run the last two also after an update of Claude, and `npm run check-orca` after an update of Orca. `check-claude` needs a folder that Claude trusts. Name one with `node scripts/check-claude.ts <folder>`, or run `claude` once in the `lgtm` folder.

A test run puts its temporary files in one folder, and removes that folder when it ends. When you stop a run halfway, a run on a later day removes what it left.

Two commands are for the rules that a task follows:

```
npm run paths        # shows every move that a loop can make
npm test -- walk     # proves on every path that only what you approved is merged
```

After a change of the code, run `lgtm restart` to use it. Or run `lgtm stop` and then `npm start`, which keeps lgtm in your terminal and shows there what it prints.

To try lgtm without touching your own tasks, set these variables before you start it:

| Variable | What it does |
|---|---|
| `LGTM_HOME` | The folder for its tasks and settings, in place of `.lgtm` |
| `LGTM_PORT` | Its port, in place of 4517 |
| `LGTM_BROWSER` | A JavaScript file that Node runs with the address, in place of your browser. The address holds the token |

`lgtm restart`, `lgtm open` and `--with-computer` give the home and the port to the lgtm that they start.

## Use the demo

`npm run demo` serves the pages with made-up work in every state, on port 4543. It has its own folder, its own Orca, and its own chats, so it never touches yours. It also runs beside your real lgtm.

| Command | What it does |
|---|---|
| `node scripts/check-ui.mjs 5,12` | Runs only two slices of the browser checks. Add a port to use a demo that already runs |
| `node scripts/demo/demo.ts start 4600` | Starts a demo and comes back when it is ready |
| `node scripts/demo/demo.ts stop 4600` | Stops that demo |
| `node scripts/demo/shots.mjs 4600 <folder> home` | Takes pictures of pages of that demo |

The pictures in this guide are the pages `home` and `review` of the demo.

## Look inside

| Command | What it does |
|---|---|
| `node scripts/compare-pictures.ts <before> <now>` | Says what is different between two pictures, or two folders of them |
| `node scripts/read-db.ts "SELECT id, open FROM tasks"` | Reads lgtm's own database, and can't change it |
| `node scripts/where-time-goes.ts 11 --chats a1b2,c3d4` | Says what the time inside the steps of a task went to. Name every chat that worked on it |
