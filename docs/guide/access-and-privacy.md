# Access and privacy

## Who can open lgtm

lgtm listens on this computer only. Every request needs the token in `.lgtm/token` in your user folder. To get a new token, delete that file and restart lgtm.

## Open lgtm on your phone

You need [Tailscale](https://tailscale.com) on both devices, signed in with the same account. lgtm keeps listening on this computer only. Tailscale passes the requests on, and lgtm lets in only the account that this computer is signed in with.

**Read this first:**

- Whoever holds an unlocked device of yours can approve work in lgtm. They can also change the settings, and with them the commands that lgtm runs on this computer. Only the risky changes of a project can't be changed from another device.
- The first visit makes a certificate, and the name of your computer is then in a public list of certificates. Rename the computer in Tailscale first if that name says too much.
- **Never use `tailscale funnel` for lgtm.** It opens the address to the internet. lgtm would still refuse everyone there.

To turn it on:

1. Turn on Tailscale under **General** in Settings, or add `tailscale: true` to `.lgtm/settings.yaml`.
2. Run `tailscale serve --bg 4517`. It stays on after a restart of the computer.
3. On the other device, open the address that `tailscale serve status` shows.

To turn it off, run `tailscale serve --https=443 off`.

## Get messages on your phone

lgtm can tell your phone when a task is ready for you, has a question, or stopped. It sends nothing when work goes well.

1. On an iPhone, add lgtm to your Home Screen and open it from there.
2. Tap the bell at the top right of **Work**. If you see no bell, your browser can't have messages.
3. Turn on **Tell me on this device**.

A message names only the number of the task. A [contest](tasks.md#let-attempts-compete) sends one message for all its attempts. It travels through Apple, Google, Mozilla, or Microsoft, whichever made your browser. The text is encrypted, so they can see that a message was sent, but not what it says. lgtm forgets a device when you turn the messages off or take back its permission.

## What lgtm reads

To show chats outside Orca and the helpers inside a chat, and to read what its own agents answer, lgtm reads three kinds of files in Claude's folders. It never changes them:

- `sessions/<number>.json`, for the chats that run and their ids.
- The end of a chat's transcript in `projects`. If the chat works for a task, lgtm reads all of the transcript to count its tokens. It keeps only the numbers, the times, the models, the ids, and where the file is.
- The `subagents` folder beside that transcript.

The hook of lgtm starts in every Claude chat. It tells lgtm the id of the chat, the number of its process and the name of its Orca terminal, and nothing else. It never leaves your computer.

It never opens the `.key` files there. It hides values from your `.env` files in everything that it shows.

When a loop is stuck, an agent can search the web for it. What it gets names neither you nor the project. [The guide says what that is](tasks.md#when-a-loop-is-stuck).

### Private chats

| Chat | What the page gets |
|---|---|
| In your home folder, or above it | Not its title, its words, or what its helpers do |
| The same chat, while it has an open lgtm task | Also its helpers and what they do, but not its title or its words |
| Outside Orca, in none of your projects | Only its state, its times, and how many helpers work or are done |
