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

The page uses [Anakotmai](https://peoplesparty.or.th/font-anakotmai/). Its licence does not allow passing the file on, so install it in Windows yourself. Without it, the page uses Segoe UI.

## Access

The server listens on this computer only, and every request needs the token in `.lgtm/token` in your user folder. Delete that file and restart lgtm to get a new token.

## Check a change

```
npm test
npm run typecheck
```
