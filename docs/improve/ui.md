# What should change in lgtm's screens and review flow

Written 26 December 2026. Research only. Nothing in lgtm was changed.

How to read this:

- **[READ]** means I opened the page. A small tool turned each page into text for me, so exact wording is second hand.
- **[SEARCH]** means I only saw a search summary. Check it before you lean on it.
- **[CODE]** means I read it in `C:/project-code/lgtm`. **[PICTURE]** means I measured a screenshot. **[INFERRED]** means it is my own conclusion.
- Cost: small is up to a day of agent work, medium is a few steps of the plan, large is a stage. These are guesses.
- iPhone sizes are CSS pixels on a screen of 390 × 844.

---

## The ten changes, most valuable first

| # | Change | Page | Cost |
|---|---|---|---|
| 1 | Proof first on the phone | Review | Medium |
| 2 | On the Home Screen, with a notification and a count | Whole app | Medium |
| 3 | Answer an agent's question from the phone | Review, List | Medium |
| 4 | Links to the task's site that open on the phone | Review | Medium |
| 5 | One big "now" card on the phone's home screen | Work, List | Medium |
| 6 | Remember what you looked at, on every device and after a change | Review, server | Medium |
| 7 | A yes that costs a look only where it matters | Review | Medium |
| 8 | A phone shell made for thumbs | All pages, phone | Small |
| 9 | A review desk on the big screen | Review, Board | Large |
| 10 | A craft pass with fixed values | All | Small to medium |

Changes 1, 3 and 4 fix things that do not work on the phone today. Change 8 is cheap and changes 2 and 5 build on it, so it is a good first step even though it is not worth the most.

### 1. Proof first on the phone

**Build.** The first screen of a review shows, from top to bottom: the title in one or two lines, the steps as one row of small blocks with arrows (icon only, the current one in amber with its name), and the first decision that needs your eyes with its picture or test result. The action sits in the bottom bar. The full flowchart and the decision tree open with a tap on the small row.

**Why.** With five decisions the proof starts about 1,060 px down, more than one full screen of scrolling. With one decision and a five-step flow, the flowchart alone takes about 390 px and the sticky bar covers the proof [PICTURE]. Devin's review opens on the changes on a phone, and Cursor's phone app leads with pictures, demos and logs [READ: 1, 2]. The flowchart stays, as you decided. Only its size on the phone changes.

**Page.** Review, under 640 px. `ReviewPage.tsx`, `Path.tsx` (it already has a "row" form, but switches to a column when narrow), `Scan.tsx`.

**Cost.** Medium.

**It worked if** a screenshot at 390 × 844 shows the first proof without scrolling, for a task with 1, 5 and 10 decisions.

### 2. On the Home Screen, with a notification and a count

**Build.** Add a web app manifest, icons, and a button `Tell me on this phone`. Send one notification when a task turns amber or red, and nothing when work goes well or finishes by itself. The icon shows how many things need you. The text says no more than "A task is ready for you".

**Why.** Without it you must open the page to find out whether you are needed, which is exactly the load you want to lose. In a study with 237 people, notifications in three batches a day lowered stress, while none at all raised anxiety [READ: 3]. So: few, but not zero. Today the page has no manifest, no worker and no notification code [CODE]. See question 4 for how it works and what leaves the computer.

**Page.** Whole app. `alert.ts` already knows when something turns amber or red, so it is the natural trigger [INFERRED].

**Cost.** Medium. Do a two-hour trial on the real iPhone first, because one open bug report says some notifications never appear [READ: 4].

**It worked if** 19 of 20 test notifications arrive within a minute with the phone locked, and you stop opening lgtm "just to check".

### 3. Answer an agent's question from the phone

**Build.** When an agent used `lgtm ask`, show the question with a text box and, if the agent gave options, one button per option. lgtm saves the answer as a decision and hands it to the terminal. If the terminal is closed, the question stays and the page says the answer did not arrive. On a phone, never show `Show terminal` as the main button.

**Why.** Today the phone can only read the question. `Show terminal` brings a window forward on the computer, and in the phone list it is the only button on a "Needs you" row [CODE, PICTURE]. Claude Code, Codex and Linear all let you answer from the phone [READ: 5, 6, 7].

**How it fits.** `host.wake` already hands a message to a main terminal, and saving a decision already clears the question [CODE]. Options would need a small addition to `lgtm ask`. A permission prompt in the terminal is different: Claude Code's own Remote Control already sends those to the Claude app on the iPhone [READ: 5]. Link to that instead of building it again. It stores the chat at Anthropic while connected, so that is your choice.

**Page.** Review and List.

**Cost.** Medium. This adds a new way to send text to an agent, so it needs the same login check as approving.

**It worked if** you can answer a question on the phone with the computer untouched, and the agent goes on.

### 4. Links to the task's site that open on the phone

**Build.** While a task waits for you, offer its site to your own devices through Tailscale Serve on its own port, and use that address in links on the phone. Until that exists, hide the link on other devices and show a phone-size picture.

**Why.** The links go to `localhost` addresses [CODE]. On the iPhone, `localhost` is the iPhone, so they cannot work [INFERRED, not tried]. Linear added opening the preview from the diff so people can test a phone change on a real phone [READ: 7].

**Page.** Review. `siteOf` in `src/server/review.ts`.

**Cost.** Medium. **Risk:** unfinished work becomes reachable from your private network. Keep it to your own login, only while the task waits, and close it after merge. Some development servers refuse an unknown host name, so test one site first.

**It worked if** `Open this task's site` opens on the iPhone and stops working after the merge.

### 5. One big "now" card on the phone's home screen

**Build.** The first screen has three layers. One large card for the most urgent thing: picture, project, title, why it needs you, one button. Under it short rows for the rest that needs you. Then one grey line, such as `3 at work, all moving`, which opens on tap. If nothing needs you, the card says so and shows the shapes of what runs.

**Why.** With 32 waiting items, all rows look the same and about six fit on a screen. With few items, the screen is mostly empty text [PICTURE]. Graphite and GitHub group by whose turn it is [READ: 8, 9]. Newer agent inboxes use one ranked list in which each card holds all you need to decide [READ: 10, 11]. It is the dark cockpit in one screen.

**Page.** Work, the List, under 640 px. The order (red first, then longest wait) already exists in `work.ts` [CODE].

**Cost.** Medium.

**It worked if** you can say what needs you, in which project, within three seconds of opening. Test it with a screenshot shown for three seconds.

### 6. Remember what you looked at, on every device and after a change

**Build.** Save "looked at" and unfinished comments on the server, for each decision. After a change, keep the looks of decisions whose proof is the same, and put the changed ones first with before and after pictures.

**Why.** "Looked at" lives in one browser and starts at zero for each new version [CODE]. So the phone and the computer disagree, and one small fix makes you look at everything again. Linear syncs viewed files between phone and desktop [READ: 7]. In Chromatic an accepted picture needs no second look until it changes [READ: 12]. In a Microsoft study, people who came back to interrupted work with automatic cues succeeded twice as often as with notes alone [READ: 13].

**Page.** Review and server.

**Cost.** Medium. This must not carry over an approval. The rule that a changed task needs a new yes stays.

**It worked if** you look at two of five on the phone, open the desktop, and see two of five. After a fix to one decision, only that one is new.

### 7. A yes that costs a look only where it matters

**Build.** Low-risk decisions with proof go together in one yes. A decision with high risk or without proof gets its own card, with the proof and the button on the same screen. Replace `Show approvals`, which skips the looking, with a jump to the next thing you have not seen. Show the size of the change, and suggest a split above 400 changed lines.

**Why.** Anthropic reports that people approved 97% of permission prompts, and that only 13.6% of 1,053 testers stopped a planted dangerous command [READ: 14]. Asking more often is not a cure. Meta sorted 535,290 changes by risk, landed 331,720 without a person, and saw fewer reverts and incidents in that group [READ: 15]. Most of the server rule exists: high-risk parts must be approved one at a time [CODE].

**Page.** Review, the approval bar (`Decide.tsx`).

**Cost.** Medium. Use buttons, not a swipe: swipes are hidden and people expect them to delete [READ: 16].

**It worked if** approvals of a decision whose proof was never on screen go to zero, without a longer time per task. As a check, put a wrong picture in a test task now and then and see if you notice.

### 8. A phone shell made for thumbs

**Build.** Move the main navigation to a bar at the bottom: `Work`, `Agents`, `Teams`, `Lessons`, with the amber or red count on Work. On a review page the approval bar takes that place, with a back button at the top. All buttons at least 44 px high with 12 px between them, all text fields 16 px, and space for the iPhone's home bar.

**Why.** Buttons are 32, 36 or 40 px high today, and the comment box has 15 px text [CODE]. Apple's default is 44 pt [READ: 17]. Vercel asks for 44 px on phones and fields of at least 16 px, because iOS zooms in on smaller ones [READ: 18]. Apple advises a visible tab bar for navigation, no "More" tab, and a badge only for what is critical [READ: 19].

**Page.** All pages on the phone. `button.tsx`, `App.tsx`, `Comments.tsx`, `index.html`.

**Cost.** Small. Hiding the tab bar on a review page goes against Apple's advice to keep it visible. I chose it because two bars would take about 150 px of a small screen. It is easy to undo.

**It worked if** a script finds no tappable thing under 44 px at 390 px wide, and the page does not zoom when you tap the comment box.

### 9. A review desk on the big screen

**Build.** From about 1,280 px, the review page has three parts. Left: what waits for you, in all projects. Middle: the proof at real size, with Flip and Side by side. Right: the steps, the decisions and the approval. `J` and `K` move between decisions. The code view groups files by decision in reading order, with one sentence each, and puts tests and generated files last. Board cards get a small picture of the work.

**Why.** At 1440 px the page is one column of 1,100 px, the flow and the tree fill the first screen, and the right side is empty [PICTURE]. Code is one raw patch with sideways scrolling [CODE]. Devin and Linear both explain a change in sections and show the core first [READ: 1, 20].

**Page.** Review and Board at 1,280 px and up.

**Cost.** Large. Build the three parts first and the code grouping second. The explanations come from an agent, so mark them as the worker's words, not as proof. No single key for "looks right", as your spec already says.

**It worked if** at 1440 × 900 the proof, the decision and the button are visible together, and you go through five decisions without the mouse wheel.

### 10. A craft pass with fixed values

**Build.** Set these values once in the theme, then use only them:

| What | Now [CODE] | Change to |
|---|---|---|
| Body text on the phone | 15/21, light weight | 17/24, regular weight if the font has one |
| Body text on the desktop | 15/21, light weight | 15/22, regular weight |
| Small text | 13/18, light | 13/18, regular, never lighter than `soft` on cards |
| Titles | 20/26 | 22/28 on the phone, 20/26 on the desktop, tighter letters |
| Spacing | Free | 4, 8, 12, 16, 24, 32, 48 |
| Corners | `rounded-lg` for blocks | 6 for controls, 8 for blocks, 12 for menus and dialogs |
| Pressed button | None | Scale 0.97 in about 100 ms |
| Fades | 120 to 320 ms | 150 ms |
| Moves and opening parts | 120 to 320 ms | 240 ms, closing a little faster |
| What moves | `transition-all` | Only colour, opacity and transform |
| Loading sign | Not checked | Wait 200 ms, then show for at least 400 ms, shaped like the content |
| White screenshots | Full brightness | Slightly darker until you open them |

**Why.** Thin letters need a larger size, and Apple's default body text is 17 [READ: 17, 21]. The dimmest text colour has a contrast of about 7.0 on the page but about 5.9 on a card (my sum), and Apple aims for 7 for small text [READ: 22]. The time and size values come from Vercel, Nielsen Norman and Apple, see question 5. Colours, font and calm stay as you chose them.

**Page.** All.

**Cost.** Small for the theme, medium for all pages. You like to compare, so show old and new behind one button for a week. Linear did that with its own refresh [READ: 23].

**It worked if** you choose the new one in a side by side comparison on the real iPhone, in daylight and at night.

### Good ideas that did not make the ten

- **Draw on a picture to ask for a change.** Cursor's phone app does it, and Vercel lets you drag over part of a page [READ: 2, 24]. It fits a person who thinks in pictures. I would build it right after change 1. Medium.
- **"Remind me tonight".** Linear hides an item until a time or until something new happens [READ: 25]. Useful once you have more than about ten waiting items. Small.
- **One quiet summary a day** of what went well, instead of a notice for each. Small, after change 2.

---

## 1. The best tools now

### Findings

| Tool | Worth taking | What people complain about | Confidence |
|---|---|---|---|
| **Linear** | Core change first, then what follows from it. Viewed state syncs between phone and desktop. A preview link opens from the diff. Tap a changed line to talk about it [READ: 7, 20, 26] | Not looked up beyond Linear's own pages, which publish no sizes and no limits | High for features |
| **Linear's look (March 2026)** | Dimmer sidebar so the content leads, fewer and softer lines, fewer and smaller icons, warmer grey [READ: 23]. A theme built from three values: base, accent, contrast [READ: 27] | No values published | High |
| **GitHub Mobile and web** | Live notification with four states: at work, waits for you, idle, finished [READ: 28]. Inbox grouped by whose turn it is [READ: 9] | Users say the phone is for quick triage and small changes, with zooming and sideways scrolling for the rest [READ: 29]. The new files page had delays on large changes [SEARCH] | High for features, medium for complaints |
| **Graphite** | Sections: needs your review, returned to you, approved, merging, waiting for others [READ: 8] | Its page says nothing about phones | High |
| **Devin Review** | Groups changes in reading order, shows moved code as a move, leaves tests and generated files out of the size, warns when the code changed after you started [READ: 1] | Not found | High |
| **Chromatic** | One picture, one yes or no. Switch old and new in the same place. Accepted pictures stay accepted until they change [READ: 12] | Not found | High |
| **Vercel** | A comment sits on the page itself, with a screenshot of the part you dragged over [READ: 24] | The screenshot needs a browser extension [READ: 24], so not on a phone [INFERRED] | High |
| **Cursor on iPhone (June 2026)** | Review through pictures, demos and logs. Draw on a screenshot. The inbox opens from saved data at once [READ: 2] | Not found | High for features |
| **Codex on the phone (May 2026)** | Screenshots, tests and diffs, answer questions and pick a direction. Files stay on the computer [READ: 6] | Windows computers were not supported at launch. Not checked since | High for launch |
| **Claude Code, web and phone** | Permission prompts and questions go to the phone and stay open until answered. No push while you sit at the computer [READ: 5] | Several reports in 2026 of notifications that never arrive [SEARCH] | High for features, low for complaints |
| **Conductor** | One tab with all that is left before a merge: code state, checks, comments, to-dos [READ: 30] | Not found. Phone control of a Mac came in late 2026 [SEARCH] | Medium |
| **Vibe Kanban** | A warning, not a pattern: the company closed in April 2026 and the boards were dropped [SEARCH] | A board of agent tasks was not enough as a product [INFERRED] | Low |
| **Newcomers: handup, Fleet Command** | Four card types: update, question, review, go or no-go. Answer on one device and it clears on the other. A no comes with a reason [READ: 10]. One ranked list, with quiet items in a summary [READ: 11] | handup is described by its maker, the only user he names. Fleet Command had no ratings | Medium for features, low for value |

### What the good ones share [INFERRED]

1. The queue is sorted by whose turn it is, not by project or state.
2. The phone shows results first and code last.
3. The explanation comes in sections, the most important first.
4. A look or an answer counts on every device.
5. Nobody puts a terminal on the phone's first screen.

---

## 2. Reviewing on a phone and approving automated work

### Hands and screens

| Finding | Source | Confidence |
|---|---|---|
| 1,333 people watched, 780 of them touching the screen: 49% one hand, 36% phone in one hand and touch with the other, 15% two hands. From 2013, with smaller phones | [READ: 31] | Medium today |
| Touch is more exact in the centre (about 7 mm) than in the corners (about 12 mm). Put main actions in the middle and navigation at the edges. The author later rejected the well-known "thumb zone" drawings | [READ: 32] | Medium |
| WCAG 2.2 asks for 24 × 24 CSS px at least. The stricter level asks for 44 × 44 | [READ: 33] | High |
| Apple: 44 × 44 pt by default, 28 × 28 at least, about 12 pt around buttons with an edge and 24 pt around those without | [READ: 17] | High |
| Swipes are hidden and forgotten, and people expect them to delete. If used, give a clear undo | [READ: 16] | High |
| 276 readers understood text on phones as well as on computers, but hard text took longer | [READ: 34] | Medium |
| A small study of 79 phone and 102 desktop reviews concluded that phones can work for code review. I read the summary, not the results | [READ: 35, numbers SEARCH] | Low |

### Automation and rubber-stamping

| Finding | Source | Confidence |
|---|---|---|
| People get complacent with automation most when they do several tasks at once. Experts too, and practice alone does not fix it | [SEARCH: 36] | Medium, a known review from 2010 that I could not open |
| People who felt accountable checked the automation more and made fewer mistakes | [READ: 37, 38] | Medium, 1996 and 1997, flight simulators |
| 97% of permission prompts were approved, and 13.6% of 1,053 testers stopped a planted dangerous command | [READ: 14] | Medium. The seller of the automatic option did the test, and it is about commands, not code |
| Sorting by risk worked for Meta: reverts at about one third and incidents at about one fiftieth of the other changes, and 35% less review time | [READ: 15] | Medium. The easy changes were picked for it, so this is not a fair comparison |
| Asking about everything adds delay and lowers attention. Ask about what matters | [READ: 39] | Medium, built from articles by practitioners |
| Aircraft rules: red means act now, amber means act soon, use both rarely elsewhere, limit false alarms, and make it hard to silence an alert by reflex | [READ: 40] | High. This supports your own colour rule |

### Size of a review

| Finding | Source | Confidence |
|---|---|---|
| 200 to 400 lines at a time, under 500 lines an hour, about 60 minutes at most | [READ: 41] | Low to medium. About 2006, one company, published by a seller of review tools |
| 100 lines is usually fine, 1,000 is usually too much, and many files count as size too | [READ: 42] | High as Google's advice. It is not a measurement |

### What it means for lgtm [INFERRED]

- Fewer questions with proof beside them beat more questions.
- The best number to watch is not how fast you approve, but whether you catch a planted mistake.
- The phone is fine for pictures, test results, small decisions and questions. Large code belongs on the desk. The phone should say so and offer `Keep this for the computer`.

---

## 3. "What needs me now?"

This part is mostly my own conclusion, built on the inboxes in question 1 and your dark cockpit rule. Confidence: medium.

### The first iPhone screen

```
+--------------------------------+
|  2 need you                    |   count, amber or red
|  +--------------------------+  |
|  |  [ picture of the work ] |  |   largest thing on the page
|  |  shop                    |  |
|  |  Share a filter as a link|  |
|  |  1 decision has no proof |  |   why it needs you
|  |  [        Review        ]|  |   one button
|  +--------------------------+  |
|  blog   Question: which date?  |   the rest, one row each
|                                |
|  3 at work, all moving         |   grey, opens on tap
+--------------------------------+
|  Work 2   Agents  Teams  Less. |
+--------------------------------+
```

- The button says what will happen: `Review`, `Answer`, `Try again`. Never `Open`.
- The order is fixed, red first, then who waited longest. The list must not jump while you look at it. New items appear after a pull or behind a line `1 new`.
- Something without a picture, such as a server change, shows its small flow as blocks, or its test result as a shape.
- When nothing needs you, say so, with the time of the last update. A stale page that looks calm is worse than an alarm. If the computer does not answer, the page must say so.

### What only the big screen shows

| Phone | Big screen adds |
|---|---|
| One thing at a time | The queue, the proof and the approval side by side |
| Flip between two pictures | Side by side at real size |
| Files changed and their size | The code in reading order, beside the decision |
| One grey line for what runs | The board with all projects, and the order graph |
| Answer, approve, ask for a change | Change teams and steps, bring a terminal forward |

---

## 4. iPhone web apps from the Home Screen

### What works now

| Topic | Finding | Source | Confidence |
|---|---|---|---|
| Install | From iOS 26 each site you add opens as a web app by default. A manifest is still worth it for name, icon and look | [READ: 43] | High |
| Push | Works only for a site on the Home Screen, and only after a tap on a button that asks. The manifest must say standalone or fullscreen | [READ: 44] | High |
| Easier push | From iOS 18.4 a notification can be plain data with a title and a link. No service worker needed. It can set the count too | [READ: 45] | High |
| Rules | Each push must show something. At most 4 KB. A new message can replace an old one with the same topic. Apple answers 410 when the phone is no longer subscribed | [READ: 46] | High |
| Count on the icon | Needs the permission for notifications. The page or the push can set it | [READ: 47] | High |
| Buttons in the notification | Did not work on iOS in user reports up to November 2024. Plan without them | [READ: 48] | Medium, old |
| Live activity on the lock screen | For native apps only, as far as I know. Not checked | [INFERRED] | Medium |
| Storage | The Home Screen app does not share storage with Safari. It is exempt from the seven-day clean-up | [READ: 49] | High |
| Safari 27 (September 2026) | Nothing new for push or Home Screen apps in the parts I read. It does keep your place when content is added above | [READ: 50, page cut off] | Medium |

### Edges and bars

- Set `viewport-fit=cover`, and pad the bottom bar with `env(safe-area-inset-bottom)`.
- Do **not** use the `black-translucent` status bar. An open bug describes a dead strip of 62 px with that combination on iOS 26.3 to 27.3 [READ: 51]. Another open bug describes wrong bar colours on iOS 26 [READ: 52].
- Paint `html` and `body` in the page colour #22242A and set `theme-color` to match, so a gap does not show.

### Does push work with Tailscale Serve?

**Yes by design, but I did not test it.** Confidence: medium.

```
+-----------------+   encrypted text   +---------------+
|  Your computer  | -----------------> | Apple's push  |
|      lgtm       |                    |    server     |
+-----------------+                    +---------------+
        ^                                      |
        | opens the page,                      | notification
        | only over Tailscale                  v
        |                              +---------------+
        +----------------------------- |    iPhone     |
                                       +---------------+
```

1. The phone needs a real HTTPS address. Tailscale Serve gives one [READ: 53].
2. The computer sends the message out to Apple. Apple never has to reach your computer. The computer only needs to reach `*.push.apple.com` [READ: 44].
3. The notification arrives without Tailscale. The page behind it opens only when Tailscale is on [INFERRED].

Two similar projects, Codeman and local-pilot, say their notifications work on a phone over Tailscale [READ: 54, 55]. Neither page shows a test on a current iPhone. One open bug report from July 2026 says Apple accepted messages that never showed on iOS 18.7 [READ: 4].

### What leaves the computer

| Who | Can see | Cannot see |
|---|---|---|
| Apple | That a message was sent, when, how large, to which phone, the public key and contact address of the sender, and your internet address | The text. It is encrypted for the phone [READ: 56] |
| Public certificate list | The full name of your computer in Tailscale, once HTTPS is on [READ: 57] | Pages and content |
| Anyone who sees your lock screen | The whole notification | |

So: keep project names, titles and code out of the text, even though it is encrypted. Use a contact address that says nothing about you or your projects.

---

## 5. What makes a dark, calm, dense screen look crafted

### Published values

| Topic | Value | Source |
|---|---|---|
| Apple text sizes | 34/41, 28/34, 22/28, 20/25, body 17/22, 16/21, 15/20, 13/18, 12/16, 11/13 | [READ: 21] |
| Vercel text sizes | 32/40, 24/32, 20/26, 16/24, 14/20, labels 13/18. Weights 400 for body, 450 for headings, 500 for labels | [READ: 58] |
| Letter spacing | −0.04em at 24 and 32 px, −0.02em below 24 px, for Vercel's own font. Test it with Anakotmai, above all with Thai | [READ: 58] |
| Spacing | 4, 8, 12, 16, 20, 24, 32, 40, 48, 64 | [READ: 58] |
| Corners | 6 controls, 8 surfaces in one Vercel guide. 6 surfaces, 12 menus and dialogs, 16 full screen in Geist. An inner corner is never rounder than the outer one | [READ: 58, 59, 18] |
| Fades and moves | Fades 150 to 180 ms, size changes 240 ms, no bounce | [READ: 58] |
| Motion in general | 100 ms for small feedback, 200 to 300 ms for large changes, out faster than in | [READ: 60] |
| Keyboard actions | No motion | [READ: 61] |
| Loading | Wait 150 to 300 ms, then show for at least 300 to 500 ms. The grey shape matches the content | [READ: 18] |
| Colour steps | 12 steps with fixed jobs: backgrounds, rest, hover, pressed, three borders, solid, text | [READ: 62] |
| Depth in the dark | Things in front are lighter, not only shadowed. White pictures a little darker | [READ: 22] |

Confidence: high for what the sources say. Medium that these values suit Anakotmai, because no source is about that font.

The two Vercel pages disagree on surface corners (6 or 8) and on shadows: one asks for at least two layers, the other for none. I follow your present two layers for things that float and no shadow for things that lie flat.

### What I would look at first [INFERRED]

1. **Weight.** All normal text is set in Anakotmai Light [CODE]. On a dark page at 15 px this is likely the main reason that it looks weak. It is one line in the theme, so try it first.
2. **Rank.** Many blocks have the same size, border and brightness. Give each screen one thing that is clearly largest.
3. **Lines.** A border around each block, plus arrows, plus dividers is a lot. Keep borders for the blocks in a flow. Separate the rest with space.
4. **Pictures.** The list, the board and the queue have none [PICTURE]. A small picture of the work does more than another line of text.
5. **Empty screens.** Design four states for each page: empty, few, many, and no connection.

---

## What sources disagree on

- **Phone reviews.** GitHub users advise against large reviews on a phone [READ: 29]. Linear says sections make large ones possible [READ: 7]. I trust the users more, because Linear sells the feature. Sections still help.
- **More steps or fewer.** Accountability studies say people check more when they feel responsible [READ: 37, 38]. A later text says that being told so is not enough [SEARCH]. So I advise fewer and better questions, not a warning text.

## What I could not check

- Nothing was tried on an iPhone: no push, no install, no safe areas, no links to the task's site.
- lgtm was not started. All facts about it come from the code and from screenshots that already existed, some from demo data. The newest screens may differ.
- Complaints are thin. For Cursor, Codex, Devin, Conductor, Chromatic and Linear I found none that I could trust, which does not mean there are none.
- The 2010 review on complacency, one study behind it and the full study on phone reviews refused to open.
- I do not know which weights of Anakotmai you have. A regular weight is needed for change 10.
- Whether the server's security rules allow the manifest and notification code was judged from the code, not tested.

---

## Sources

All opened unless marked.

1. Devin Review: https://docs.devin.ai/work-with-devin/devin-review.md and https://cognition.com/blog/devin-review (21 January 2026)
2. Cursor for iOS: https://cursor.com/blog/ios-mobile-app (29 June 2026) and https://docs.grok.com/build/agents-window/cloud-agent/mobile.md
3. Notification batches, 2019: https://scholars.duke.edu/publication/1402953
4. WebKit bug 319865, open: https://bugs.webkit.org/show_bug.cgi?id=319865
5. Claude Code: https://code.claude.com/docs/en/remote-control.md and https://code.claude.com/docs/en/mobile.md
6. Codex: https://openai.com/index/work-with-codex-from-anywhere/ (14 May 2026)
7. Linear Mobile Diffs: https://linear.app/now/mobile-diffs and https://linear.app/mobile-diffs (November 2026). Coding sessions on the phone: https://linear.app/changelog/2026-07-30-coding-sessions-on-mobile
8. Graphite inbox: https://graphite.com/docs/use-pr-inbox.md
9. GitHub pull request dashboard: https://blog.github.com/changelog/2026-04-23-global-pull-requests-dashboard-moves-to-opt-out-public-preview/
10. handup: https://dev.to/arielf/one-inbox-for-all-my-agents-42lk (10 October 2026, by its maker)
11. Fleet Command: https://apps.apple.com/ms/app/fleet-command-agents/id6784483356
12. Chromatic: https://www.chromatic.com/docs/quickstart/
13. Parnin and DeLine 2010, summary only: https://www.microsoft.com/en-us/research/publication/evaluating-cues-for-resuming-interrupted-programming-tasks/
14. Anthropic: https://claude.com/blog/auto-mode-default-in-claude-code (August 2026, updated October 2026)
15. Meta RADAR: https://arxiv.org/html/2605.30208 (June 2026)
16. Nielsen Norman on swipes: https://www.nngroup.com/articles/contextual-swipe/ (2017)
17. Apple accessibility: https://developer.apple.com/design/human-interface-guidelines/accessibility.md
18. Vercel guidelines: https://vercel.com/design/guidelines
19. Apple tab bars: https://developer.apple.com/design/human-interface-guidelines/tab-bars.md
20. Linear Diffs: https://linear.app/changelog/2026-05-27-linear-diffs
21. Apple typography: https://developer.apple.com/design/human-interface-guidelines/typography.md
22. Apple dark mode: https://developer.apple.com/design/human-interface-guidelines/dark-mode.md
23. Linear design refresh: https://linear.app/now/behind-the-latest-design-refresh (12 March 2026)
24. Vercel comments: https://vercel.com/docs/comments/using-comments (updated 29 October 2026)
25. Linear triage and inbox: https://linear.app/docs/triage and https://linear.app/docs/inbox
26. Linear mobile app: https://linear.app/changelog/2025-10-16-mobile-app-redesign
27. Linear redesign: https://linear.app/now/how-we-redesigned-the-linear-ui
28. GitHub Mobile live notifications: https://blog.github.com/changelog/2026-07-08-github-mobile-live-notifications-for-copilot-cli-sessions/
29. GitHub community thread: https://github.com/orgs/community/discussions/168685
30. Conductor checks: https://www.conductor.build/docs/reference/checks
31. Hoober 2013: https://www.uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php
32. Hoober 2017: https://www.uxmatters.com/mt/archives/2017/07/design-for-fingers-touch-and-people-part-3.php
33. WCAG 2.2 target size: https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html
34. Nielsen Norman on reading on phones: https://www.nngroup.com/articles/mobile-content/ (2016)
35. Frącz and Dajda: https://journals.agh.edu.pl/csci/article/view/1407
36. Parasuraman and Manzey 2010, **not opened**: https://pubmed.ncbi.nlm.nih.gov/21077562/
37. NASA 1996: https://ntrs.nasa.gov/citations/20020041010
38. NASA 1997: https://ntrs.nasa.gov/citations/20020043179
39. Code review opinions, first part read: https://arxiv.org/html/2607.07980 (July 2026)
40. US aircraft rule 25.1322: https://www.law.cornell.edu/cfr/text/14/25.1322
41. SmartBear: https://smartbear.com/learn/code-review/best-practices-for-peer-code-review/
42. Google on small changes: https://google.github.io/eng-practices/review/developer/small-cls.html
43. Safari 26: https://webkit.org/blog/17333/webkit-features-in-safari-26-0/
44. Web Push on iOS: https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/ (February 2023)
45. Declarative Web Push: https://webkit.org/blog/16535/meet-declarative-web-push/ (March 2025)
46. Apple on sending web push: https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers.md
47. Badges: https://webkit.org/blog/14112/badging-for-home-screen-web-apps/
48. Apple forum on notification buttons: https://developer.apple.com/forums/thread/726793
49. WebKit storage rules: https://webkit.org/tracking-prevention/
50. Safari 27: https://webkit.org/blog/18325/webkit-features-for-safari-27-0/ and https://webkit.org/blog/17967/news-from-wwdc26-webkit-in-safari-27-beta/
51. WebKit bug 313800, open: https://bugs.webkit.org/show_bug.cgi?id=313800
52. WebKit bug 301108, open: https://bugs.webkit.org/show_bug.cgi?id=301108
53. Tailscale Serve: https://tailscale.com/kb/1312/serve
54. Codeman: https://github.com/Ark0N/Codeman
55. local-pilot: https://daveforan.github.io/local-pilot/
56. Encryption for Web Push, RFC 8291: https://www.rfc-editor.org/rfc/rfc8291.html
57. Tailscale HTTPS: https://tailscale.com/kb/1153/enabling-https
58. Vercel design file: https://vercel.com/design.md
59. Geist materials: https://vercel.com/geist/materials
60. Nielsen Norman on motion: https://www.nngroup.com/articles/animation-duration/ (2020)
61. Emil Kowalski on motion: https://emilkowal.ski/ui/great-animations. The pressed scale of 0.97 is **from a search summary only**
62. Radix colour steps: https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale

The complaints about Claude Code notifications, GitHub's delays on large changes, Conductor's phone control and the end of Vibe Kanban (https://vibekanban.com/blog/shutdown) come from **search summaries only**.
