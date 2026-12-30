# Change lgtm itself

You need Node 26 or later. Run the commands in the `lgtm` folder.

## Check a change

```
npm test             # all unit tests
npm run typecheck
npm run check-ui     # starts a demo, checks every page in Chrome at several sizes, and stops it
npm run check-orca   # tries each Orca feature that lgtm needs, with one short agent
```

Run `npm run check-orca` also after an update of Orca or Claude, because it tries the messages to a real chat.

Two commands are for the rules that a task follows:

```
npm run paths        # shows every move that a loop can make
npm test -- walk     # proves on every path that only what you approved is merged
```

After a change of the code, run `lgtm restart` to use it.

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
