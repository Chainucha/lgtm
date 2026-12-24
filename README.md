# lgtm

A local board for work done by coding agents. You review the output, then say "looks good to me" and mean it.

## Start

You need Node 26 or later and Orca running.

```
npm install
npm start
```

lgtm opens in a tab in Orca. Run `npm start` again to open another tab. Press Ctrl+C in the first terminal to stop it.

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
