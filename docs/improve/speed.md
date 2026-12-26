# Speed: what was measured

Measured on 26 December 2026 with lgtm at `a46d7ac`, made-up data (11 tasks, 10 chats) and Chrome acting as a phone: 390 px wide, 100 ms delay, 5 Mbit/s, processor at half speed. Each number is the middle of four loads. A real iPhone over Tailscale was not measured.

| What | Today |
|---|---|
| Open the list, first visit | 2.1 s, 929 KB |
| Open the list, next visit | 2.5 s, 958 KB |
| Open a review, first visit | 2.6 s, 972 KB |
| Open a review, next visit | 2.5 s, 944 KB |
| A page that stays open, for one minute | 30 requests, 222 KB |
| lgtm while nobody looks | 0.1% of one processor core with made-up data, 1.7% with the real data and an open page |
| `orca worktree ps`, one time | 119 ms |

## What limits it

1. **Nothing is compressed.** The JavaScript is 807 KB. The same file is 260 KB with gzip and 217 KB with brotli.
2. **Nothing is kept.** Every file is sent with `cache-control: no-cache`, and Chrome fetched the whole file again on each visit. The file names already hold a code that changes with the content, so a browser may keep them for good.
3. **One big file.** The list on a phone also loads the board, the order graph and the team editor.
4. **A review can be big.** The largest real one is 608 KB, because it holds every changed line. The page hides those lines until you open them.
5. **The page asks for everything again.** Every 3 seconds it gets all tasks, also when nothing changed.

The server itself is not the limit. The slowest answer took 0.33 s, for that largest review.

## What to build, by effect

1. Keep the app files for good and compress every answer. Expected: a first visit around 300 KB, a next visit under 20 KB.
2. Load the board, the order graph and the team editor only when they open.
3. Send the changed lines of a file only when you open it.
4. Answer "nothing changed" when nothing changed.

Not worth it: less work on the server while nobody looks. It is already close to nothing.

## After the work

Measured in the same way at `4e805da`, and once more side by side with `a46d7ac`.

| What | Before | After |
|---|---|---|
| Open the list, first visit | 2.1 s, 929 KB | 1.0 s, 228 KB |
| Open the list, next visit | 2.1 s, 929 KB | 0.5 s, 3 KB |
| Open a review, first visit | 2.6 s, 972 KB | 1.5 s, 262 KB |
| Open a review, next visit | 2.5 s, 944 KB | 1.1 s, 5 KB |
| A page that stays open, for one minute | 30 requests, 222 KB | 30 requests, 42 KB |
| The largest real review | 680 KB | 191 KB |

Points 1, 2 and 4 of the list above are built. Point 3 is not needed any more, because the largest review is small once it is compressed. The new pages of task 9 are not in these numbers.
