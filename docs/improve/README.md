# How to improve lgtm

Researched on 26 December 2026, before anything was built. You asked for the UI, the flow, the features and the speed.

![Today on an iPhone: the list, a review and a question](today-phone.png)

## What is wrong today

1. **UI.** On an iPhone a review opens with a flowchart that fills the screen. The proof is below it. The list is only text, and every row looks the same.
2. **Flow.** When a program fails, lgtm treats it as if the work failed. That costs more test runs and sometimes a second yes. When the work in your terminal stops, nobody notices.
3. **Features.** Nothing reaches your phone, and you can't answer a question from it. After a small change you look at everything again.
4. **Speed.** Nothing is compressed or kept, so your phone downloads about 930 KB on every visit.

## What gets built

| | What | Lands in |
|---|---|---|
| Flow | A program that fails repeats its own step, and never costs you a second yes | Task 8 |
| Flow | Work that stopped in your terminal gets one reminder, then an amber mark | Task 8 |
| Flow | A clash or unsaved files show before your yes | Task 8 |
| Flow | `lgtm done` returns forgotten files and wrong test names to the worker | Task 8 |
| Feature | A second look shows only what changed | Task 8 |
| Feature | Answer a question from the phone | Task 8 |
| Feature | Removed and skipped tests are shown | Task 8 |
| Feature | Times for each task, mainly how long it waited for you | Task 8 |
| Feature | A message on your iPhone. It stays off until you turn it on, because it goes through Apple | Task 8 |
| Speed | Small files that the phone keeps | Task 8 |
| UI | The proof comes first, with the steps as one small row of blocks | Next task |
| UI | One large card for what needs you now | Next task |
| UI | A bar for your thumb at the bottom, larger buttons and larger text on the phone | Next task |
| UI | On the PC, what waits, the proof and the approval side by side | Next task |

## What does not get built

- **Opening a task's site on your phone.** It would open unfinished work to your Tailscale network. That is your choice.
- **Using a check result twice.** It saves one test run, but a forgotten file could slip through.
- **A list for later.** Useful, but it can become a second to-do list. Worth asking you first.
- **Teams of agents, more AI reviewers, an automatic yes, cloud agents, an iPhone app, scores.** The reasons are in [flow-features.md](flow-features.md).

## What is not certain

- Nothing was tried on a real iPhone. The numbers come from Chrome acting as a phone.
- The reports are based on web pages that a tool summarised. Check a number at its source before you use it elsewhere.
- Nobody has measured how often each problem happens to you. The times for each task will show it.

Reports: [ui.md](ui.md), [flow-features.md](flow-features.md), [speed.md](speed.md). Decisions on the way: [decisions.tsv](decisions.tsv).
