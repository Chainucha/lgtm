# Space and backups

lgtm keeps everything about your tasks in `.lgtm` in your user folder. Open **Settings**, then **Database**, to see how much room it takes, make a backup, and delete what you no longer need.

Only you can delete, and only on the page. No command and no agent can. Before it deletes anything, lgtm makes a backup. If that fails, nothing is deleted.

## Make a backup

Press **Back up now**. The backup is a file in `.lgtm/backup` with the tasks, their history, your comments, the lessons, and the tokens. It has no pictures, no logs, and no settings.

lgtm never deletes a backup. Delete old ones yourself when they take too much room, and copy one to another disk if you want to be safe when this one breaks.

## Go back to a backup

1. Run `lgtm stop` in a terminal.
2. In `.lgtm`, move `lgtm.db` into another folder. Move `lgtm.db-wal` and `lgtm.db-shm` with it if they are there.
3. Copy the backup into `.lgtm` and name the copy `lgtm.db`.
4. Run `lgtm restart`.

lgtm then knows only what it knew at that time. Your code and your branches stay as they are now. A picture that was deleted does not come back, and its page says "No picture is left". Tasks that you started later are gone from lgtm. Their branches stay, and no new task gets the number of such a branch.

## Clean up

The page lists what probably nobody needs any more, and deletes only what you leave ticked:

- **Pictures** of tasks that ended over 30 days ago. Everything else about these tasks stays. Their pages say when the pictures were deleted.
- **Lessons no longer used**, which you rejected or which a later task showed to be out of date. If you have a wiki, they come into the list only after the wiki has heard of it.
- **Lessons that no task got lately.** They are still in use, so lgtm only proposes them, without a tick. No task got them for 90 days, although at least 10 tasks of the project started in that time.

If something changed after you opened the list, lgtm deletes nothing and shows you the new list. Your Obsidian wiki is never touched.

## Remove a task

Press **Remove this task** at the end of the page of a task that ended. lgtm names what goes and what stays before you say yes:

| Goes | Stays |
|---|---|
| Its history, comments, proof, pictures, and tokens | Its branch with all commits |
| Its copy of the project | Its lessons, which say that the task was removed |

A copy can hold files that Git ignores, such as a small database. If your project folder does not have the same file, the question names it with its size, because it goes with the copy. Many of them in one folder become one line with their number. lgtm does not name what a tool makes again, such as `node_modules`, `dist`, `.next`, caches, and logs. A link in the copy goes, and what it leads to stays.

Tasks that come after it no longer wait for it. No other task ever gets its number. Its numbers are gone from [Statistics](board.md#statistics).

lgtm does not remove a task while:

- it is open
- its copy has unsaved work, or commits that are on no branch
- a rebase, merge, or cherry-pick is not finished in its copy
- it is an attempt of a contest that you did not decide yet
- the adviser reads it, or writes about it in your wiki
- its proof folder holds a link to another place

To delete only the copy and keep everything else, use `lgtm remove 3`.
