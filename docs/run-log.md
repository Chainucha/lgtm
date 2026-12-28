# Run log, started 2026-12-25

The user's order: keep working until the board is finished. After that, build features that are useful.
Done means: every item below is ticked, tests, types and build pass, and each screen was looked at in a browser.

Limits: no push. The user approves gamerank parts on the page, nobody else. Gamerank's `.env` stays closed and no server runs against its real database.

## Items

- [x] 1. Gamerank task 1 (slice 5b, the follow-ups) goes through lgtm up to "ready for you to check"
- [x] 2. Fix what that run shows about lgtm
- [x] 3. The page shows all current work in Orca
- [x] 4. The review page compares designs: before and after, and versions side by side
- [x] 5. `ux-ui-designer` reviews the pages, with github.com/21ar/open-ui as reference, and the fixes are in
- [x] 6. One more useful feature: a finished task stays under "Needs you" until its branch is merged
- [x] 9. The board from the Quiet A mock-up (the user, 2026-12-25: "drop that wait and build the board now")
- [x] 10. The graph
- [x] 11. The team editor
- [x] 12. The adviser
- [ ] 7. Keep using lgtm for real work on gamerank, and fix what gets in the way (the user, 02:50: "just keep working, you can also test the lgtm flow")
- [ ] 8. README, skill, plan and wiki are up to date

## What happened

| When | What | Result |
|---|---|---|
| 02:25 | lgtm no longer copies `.env` files or starts a site that has them | 174 tests pass |
| 02:27 | Gamerank task 1 started, plan by `tech-lead` in about 6 minutes | five parts, one high risk |
| 02:45 | Do: five commits on `lgtm/task-1`, tests first | 56 mod tests, types and lint pass |
| 02:52 | Gamerank task 1 checked by lgtm: 568 tests, types and lint pass, all five decisions proven | waits for the user's approval |
| 03:05 | `ux-ui-designer` wrote docs/ui-spec.md | dropped my slider, one list for all work |
| 03:40 | Home shows all Orca work, review compares designs, approve bar as rows | 224 tests, a walk through every screen in Chrome without errors |
| 04:10 | A finished task stays on top until its branch is merged, also with a squashed merge | 228 tests, walk through in Chrome |
| 04:15 | Found two gamerank repos: `ranking-site` (last work of the user October 12) and `C:\Users\ACER\project` (December 23) | item 7 waits until the user says which one |
| later | The user asked whether this was a skeleton. It was: a plain list had been called a finished board. The wait before stage 2 is dropped | the board is built for real |
| later | Five workers: three designs (board, graph, teams), two on the server (task links, saving teams) | all reported PASS, merged |
| later | Board with cards, drag, notes, undo and keyboard | 60 demo tasks in Chrome, a middle frame takes about 7 ms |
| 12:10 | Graph and Teams pages | 377 tests, each page used like a person would in Chrome, no console errors |
| 12:20 | The adviser: advice after two failed tries, lessons from ended tasks, wiki pages with each step | 391 tests, each new part used in Chrome. One real adviser answered in 45 seconds and found the old decision the task went against |
| 14:30 | lgtm task 2, the first task on lgtm itself: chats outside Orca, Agents page, calmer pages, path and decision tree. One designer and four `poteto-agent`s | 498 tests, every page used in Chrome with made-up data, then looked at with a copy of the real data |
| 17:30 | The user reviewed task 2 on their iPhone over Tailscale and asked for two changes: blocks with arrows instead of indented lists. Built by one `poteto-agent` | 509 tests, pictures at 390 and 1440 px, a read-only copy of the real data |
| 23:30 | The user approved tasks 2, 3 and 4 from their phone. Combined in a separate copy, tested together, merged into main and live. Two small clashes, README and one test file | 524 tests, ten pages at two widths on a copy of the real data, database version 4 to 5 with every task kept |
| 00:10 | Tasks 5 (helpers of a home-folder chat with a task) and 6 (Test together, then Merge) approved by the user, merged one after the other with the new merge code itself, and live. ranking-site is set to `merge: hand` | 551 tests on both together, database version 5 to 6 with every task kept. Demo with three tasks: the third passed alone, failed together and was sent back |

## Found in lgtm

- Fixed: the word "postgres" showed as "[hidden]", because gamerank's `.env` has it as a value.
- Fixed: text you typed but did not save was lost when you went to another decision.
- Fixed: a double click on the first approve button could also approve the high-risk part.
- My mistake: the first demo server used the real Orca and opened two review agents there. Both are closed, and the demo no longer starts agents.
- Fixed: "Approved. Code review starts next" was wrong when another task had to finish first.
- Fixed: what you wrote with "Try again" reached the next worker cut off after 300 characters.
- Fixed: one broken project file made all projects unreadable.
- Fixed: `lgtm start --team nope` answered "lgtm has a bug" instead of naming the teams.
- Fixed: a terminal with two tasks showed its work under the older one. Only the real data showed this.
- Fixed: a click on a card in Graph did nothing.
- Fixed: while Orca was closed, the whole list of chats failed.
- Open: the first task of a project works in the normal folder. For lgtm itself that is the folder it is served from, so a build changes the page you are using. For task 2 the live lgtm ran from a second checkout.
- Open: agents that lgtm starts in a folder Claude does not trust yet stop at the trust question.
- Fixed in task 4: a picture file was photographed inside a small window, so a phone showed it at half width and blurry.
- Fixed in task 6: the user missed a step for testing and merging. lgtm tests each task alone and stops at "ready for you to merge". Nobody tests approved tasks together.
- Fixed in task 6: `lgtm history` said "ready for you to merge" also after a merge.
- The user said "Done" while task 5 had no yes on the page. Always read the approval from lgtm, never from the chat.

## Improvement run, 26 December 2026

- Task 7 is the research in `docs/improve`.
- Task 8 has the features, the speed work and the seven flow fixes. A fresh reviewer read all of it, and its findings are fixed except one small one, see `docs/improve/decisions.tsv`. Types pass, and so do 619 tests.
- Task 9 is the new UI, on top of task 8, after `docs/improve/ui-spec.md`. All eleven slices are built, and each has a check in a real browser (`scripts/check-ui.mjs`). A fresh reviewer read it, and its nine findings are fixed, see `docs/improve/decisions.tsv`. Types pass, and so do 674 tests.
- Task 8 brings database version 7 and task 9 version 8. Back up `~/.lgtm` before either starts for the first time, because an older lgtm can't open it afterwards.
- Messages were never tried on a real iPhone.
- `main` stays at `a46d7ac` until the person has checked the tasks.

## Task 11, 26 December 2026

- The user could not tell from a picture what changed. None of the 8 picture sets of tasks 2, 6 and 7 was shown as before and now, because no project file had a `site` and workers handed in pictures as designs.
- The review now shows what the user asked, one sentence from the worker, what lgtm saw itself and the marked picture. The pictures of before and now come from one clean copy without keys.
- Tried on clones of lgtm and ranking-site, 32 to 37 seconds each. Two pictures of the same commit were identical. 758 tests and all slices of `scripts/check-ui.mjs` pass.
- Known limits: a bar that stays in place while the page scrolls can get a mark, and a column that moved beside another one gets many. A pair of very tall pictures takes up to 3 seconds to compare, in a thread of its own.
- To switch it on, add `site` to the project files of lgtm and ranking-site, see `scripts/sites`.

## Task 12, 28 December 2026

- The user: "I want the ui feeling like orca". They also chose the review page, tasks at work and the Work page from a list of what could be better.
- The colours and sizes are read from the installed Orca 1.4.321, dark theme. Geist is its font, under the SIL Open Font License 1.1. Anakotmai now only draws Thai.
- One sidebar replaces the header, the list beside the board and the list beside a review.
- `orca worktree ps` names the tool that an agent uses and what it gave it, cut after 160 characters. A cut secret would slip past the filter, so `src/host/doing.ts` lets only known words through.
- The Parts drawing keeps its own colours, because the user chose them in task 10.

## Anuphan and the Orca plugin, 28 December 2026

- The user chose Anuphan for Thai, because the licence of Anakotmai forbids sharing it. Geist still draws all other letters. The old commits still hold the files of Anakotmai.
- The repository is an Orca plugin too. While lgtm is live, "senior dev: lgtm" stands at the bottom right of Orca and opens it in the default browser. The user wants the plugin silent, so it shows no messages, and nothing at all while lgtm is off.
- Since 0.2.0 the plugin starts lgtm with Orca, through `lgtm serve`. Orca gives a plugin few variables, and `orca` is the app there and not the command, so `src/start-server.ts` and `src/cli/environment.ts` put back what lgtm needs.
- `orca plugin restart` leaves a plugin idle, and turning it off takes away its approval. And Orca ends what a terminal started when you close the terminal. So `lgtm restart` leaves a file in `.lgtm`, and the plugin starts lgtm.
- Orca installs the newest tag named `vX.Y.Z`. Raise the version in `package.json` and `orca-plugin.json` together, and a test compares them.
