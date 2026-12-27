# Changelog

Newest first. Releases are tags (`vX.Y.Z`); every package's `version` moves together.

## Unreleased

- **An agent's chat moves while it works**: it showed your messages and finished replies only, so after you sent something nothing moved until a whole reply popped in. Now the turn it's on is drawn live under the chat: its steps as it takes them (the running one spinning), what it's writing as soon as its screen shows it (`writing` in `agents.follow`, until Claude's history saves the reply), and what it's doing now; the laptop looks twice a second while it works (once a second when idle).
- **Queued messages, readable**: each message waiting for the agent is its own row, numbered in the order it reads them, in full words (three lines) at body size, under "N messages waiting · It reads them when this step is done", with Send now beside it. The note under the box while it works is larger and says what holding Send does.
- **Which account is in use, and which come next**: the accounts tile on Agents labels the account **In use**, and lists the rest as a lineup in the order they'd be used: **Next** (vesha's pick; green when it switches by itself), then each **Then**: the ones with room (most first), those at a limit (soonest back first, with when), paused ones last. Each row says its 5-hour and weekly use at a readable size; it was one small grey line.
- Fixed: **"connecting" for good on mobile data, with a good network** (14 Dec, after the socket fix below was installed). On the user's mobile data IPv6 answers ping but TCP to Cloudflare over IPv6 hangs; IPv4 connects in half a second. OkHttp 4 dials addresses in the order DNS gives them (IPv6 first) and doesn't race them, so each try waited out a 10 s connect timeout per IPv6 address and opened about 22 s in, after the phone had given up at 10 s, every time. The link's sockets now alternate address families, the one that last worked first (IPv4 when nothing is known), with 4 s per address, and the phone waits 20 s for the tunnel instead of 10 (`LinkSockets.kt`, `core/link.ts`).
- **The terminal scrolls back all the way**: it showed the screen and the 300 lines above it, and no further. Now reaching the top reads the 1,000 lines before, again and again, up to the first line tmux kept (`history-limit`). The lines are a virtual list keyed by their place in the window's history, so a page arriving above or new output below leaves the line you're reading where it is; while you read back, the screen is pinned to where the older lines end (`terminal.screen`'s `from`), so nothing falls between them. Back at the bottom, it's 300 lines again. New on the laptop: `terminal.older` and the screen's `history` (its size). Docs: Features → Terminal.
- Fixed: a demo or test daemon (the screenshot scripts' made-up laptop) attached to the real ekatva-link and offered itself as your session, so the phone flapped between the two (seen 14 Dec, 12:41 to 12:53). A daemon attaches to the link only when it runs as the logged-in user's own session (its `XDG_RUNTIME_DIR` is `/run/user/<uid>`), or `EKATVA_LINK_SOCKET` says where; `EKATVA_LINK=off` keeps it away, and the demo scripts set it.
- Fixed: **the phone could stay "connecting" for hours with a good network** (seen 11 Dec, 16:54 to 18:45, and 753 stalled tries by 14 Dec). React Native's WebSockets share one network client that runs at most 5 connections per host, sends no pings, and ignores `close()` until a socket has opened. Tries the phone had given up on (a slow tunnel open over mobile data) went on opening behind its back, and sockets whose network had gone (a new mobile address) were never noticed: together they filled the 5 places, so every new try queued behind them and reached the laptop only after the phone had stopped waiting. The laptop saw a request every 15 s that never sent its handshake, until Android's TCP keepalive cleared the dead sockets about two hours later. Now the link's sockets have their own pool (32 per host), OkHttp pings each one every 30 s (a dead one fails at once and frees its place), and a try that opens after the phone gave up on it is closed right away (`LinkSockets.kt`, `platform/index.ts`).
- **The connecting screen covers the whole app** (not Home alone, under the tab bar): while the phone can't reach the laptop, one cover hides every screen and the tab bar, after a 1.2 s grace so a quick reconnect doesn't flash, and fades away once linked, leaving you where you were. It offers Try now, the tunnel address (change or add it), Pair again and what's kept on the phone; Back leaves the app.
- **An agent's question says what it's about**: a permission prompt's words alone ("Do you want to proceed?") showed as a question with just "Yes" under it. The laptop now reads what's above the question on the agent's screen (Claude Code's "Bash command", the command and its description, in its box or under its rule) and sends it as the question's `context`; the sheet, the session's dock and the Agents tile show it first, in a code card. The context is part of the question's hash, so an answer to "proceed?" for one command can't land on the same words for another, and the action log names the command answered.
- **Questions look and answer the same everywhere**: the sheet over any screen, the dock on the session's page and the tile on Agents share their parts (`ui/agents/question-parts.tsx`): what it's about, the question, the options as rows with a round mark, and a button that says the answer. A tap picks, the button sends: the dock and the Agents tile used to answer on the first tap. The tile now opens the session to answer. The session's page sends the hash of the question you answered, not whatever the screen shows by the time it's sent.
- **Agents is smoother**: the page no longer draws itself again every second (a clock at its top re-rendered every tile); a session's tile is drawn again only when what it shows changes, the grid keeps each tile in place as sessions move (it was rebuilt in pairs), and the times on the tiles and the account's resets keep their own slow clocks.
- **Download and install are separate steps**: a checked download stays on the phone until its app is installed. When the install fails (you said no in Android's dialog, Android refused, no answer in time), **Install again** (or **Update again**) installs that same file, after checking it's still whole; only a failed download is downloaded again (**Download again**). Dismissing deletes the download. An update says Update at every step, in the app and its notification.
- **Apps, tidier**: a build under "New from your agents" shows where its install is (Waiting, its percent, Checking, Installing…) instead of a button stuck on "…" until the end, and offers the step again when it failed; builds already on the phone at that version leave the list, and a failure is said once, in "On their way", not in a toast as well.
- **An agent's question rises as a sheet, wherever you are in the app**: a question on an agent's screen (Claude Code's, in tmux) used to be a row at the top of Home and a dock on the agent's page only. It now comes up as the same bottom sheet as dvarapala's questions, over any screen (swipe it down to a pill; Open goes to the agent's page, where the dock stays). Every answer, in the sheet, the dock and the Agents tab, is a full-width row with its text from the left, never centred.
- **Logging in from the phone, redesigned and followed to the desktop** (design C, ~/Documents/mockups/ekatva-login-screen.html): Home at the login screen mirrors, as text, what the laptop's console shows (the login box, "Logging in…", a bare cursor), and you log in with a slide (a fingerprint knob) instead of a button. Fixed: on 3 Dec a login from the phone opened the session but sway never came up; the laptop showed a blinking cursor and the phone said all was well (it only knew ekatva had attached). Now the laptop's status says whether a desktop answers (`desktop`: up / starting / none); the phone shows password → session → desktop, and after 45 s without one offers **Start the desktop** (`power.desktopStart`), **Log out** (`power.logout`) and **Restart**, with sway's last log lines. A phone login's session runs inside a small wrapper in ekatva-greeter: it says what's happening on tty1, resets the console tuigreet left in raw mode, can start sway again in the same seat session (the retry with `sway -d`), and 40 s in logs where a stuck sway waits (`journalctl -t ekatva-session`). The link's status also says whose login it is.
- Fixed: apps sent from the laptop failed to install ("not an APK Android can read"), most of all big ones. In Expo SDK 58 a file's `write`, `move` and `copy` return promises, and ekatva didn't wait for them, so a download's pieces reached the file in whatever order they finished: the right size, scrambled. Every write, move and copy waits now; that also fixes files sent to the phone (Send) and the undo store's moves.
- **Every app sent gets installed**: builds install one at a time, in the order sent; each download is checked (size, readable by Android, hash) and fetched again up to three times if damaged; one that still fails stays on the Apps tab with Try again and Dismiss.
- **"On their way", design A** (~/Documents/mockups/ekatva-on-their-way.html): the install running now is a card with its three stages, Download → Check → Install, each a segment that fills, its percent large, and speed and time left worked out from how fast the bytes arrive; the ones waiting fold into small numbered rows ("Next", "Waiting"); a finished one turns green with **Open**, a failed one marks the stage it stopped at in red, in words, with Try again and Dismiss. Every row shows the app's own icon.
- Fixed: an install failed with "Unknown error" when the link to the laptop dropped for a moment mid-download (on 3 Dec, ekatva's own build, while the laptop was busy building). A download now waits for the laptop ("waiting for the laptop") and goes on from the same byte, for up to two minutes, before it gives up.
- **Every app shows its own icon**: a row asks Android for the app's real icon whenever the app is on the phone, however it got there (ekatva itself, installed over USB, showed an "E"); a build on the laptop's shelf brings its launcher icon along (read with the Android SDK's `aapt2` when shelved, or on the next listing for builds shelved before), shown on the Apps page and its install until the app is on the phone. The `app_shelf` tool leaves the icons out.
- **Installs, redesigned**: the Apps tab's new "On their way" lists every install with its progress. Elsewhere in the app nothing floats over the screen: the Apps icon in the tab bar says it instead, a thin ring that fills as the download runs (spinning while it waits or installs), then a green dot (installed) or a red one (didn't finish) until you've looked at the Apps tab; amber still means an app waits to link. Outside the app, one notification per install shows the same progress bar, updated in place; tap it for the Apps tab.
- **Every approval, robust** (checked flow by flow, 2026-12-01): a sheet that's up (a root request, a question, a merge) asks the laptop again every few seconds, so one answered on the laptop goes even if a pushed change was missed; an agent's question its window never ends is dropped after 11 minutes, like root requests. With dvarapala's and pramana's updated phone module, a request still unanswered when ekatva restarts is offered again, and the phone can answer it (tested: the daemon restarted mid-request, approved on the phone after).
- Fixed: while ekatva on the laptop restarted, the phone's Home said "At the login screen" and offered Power off. It says "Reconnecting to ekatva on Ace…" now and offers nothing, until it's back (by itself) or a minute has passed.
- A busy button keeps its label (what's on its way) with a spinner, rather than "…" alone.
- Fixed: after a password from the phone, the request stayed "Checking…" for good (on the phone and the laptop), and every request after it waited behind it. The check that the password goes only to dvarapala's window handed the socket itself to a small helper, and Node stopped reading it: the window's "done" never arrived. The helper gets a copy of the descriptor now; a test runs the real check and makes sure the request still ends. A request left past dvarapala's 10 minutes (plus one) is dropped, whatever happened to its window.
- **Secrets from the phone** (S1): an agent's request for a secret (an API token, a password for a service) can be answered on the phone now, not only in dvarapala's window: what it is, why, and where it will be saved, a field with an eye to check it, and Save (your fingerprint first). It goes end to end only to dvarapala's verified window, which saves it as if typed there; the log never keeps it.
- **The approval sheet, redesigned** (R2, ~/Documents/mockups/ekatva-root-approval.html): who and what in one line with the reason under it and the time on the right; chips saying what the commands touch (removes files, disks, users and permissions in red; packages, network, services, system files in amber); root commands edged in red; Deny and Approve side by side, and what the fingerprint does under them.
- Fixed: approving root on the phone was refused ("answer it on the laptop"): dvarapala's window makes itself non-dumpable (so no program of yours can read the password in its memory), which also hid it from the check that the password goes only to it. The check now asks the kernel who is on the socket (SO_PEERCRED) and systemd what it started (the window's own unit, exactly as dvarapala or pramana start it), without reading the window itself.
- Fixed: after approving with the fingerprint, the root sheet could stay on "Checking the password…" when the run was quicker than the phone (the push was dropped while the fingerprint prompt was up). While it waits for the verdict the sheet asks the laptop every 1.5 s; the 30 s safety poll no longer skips a round.
## v1.0.0-nightly.1 -- 2026-12-01

The first nightly of 1.0: everything below, to use for real before 1.0.0 is called stable. Reviewed by two engineers and a security advisor; what they found that isn't fixed yet is under *Known issues*.

- Fixed: in the phone's Files, a long press on a Recent card of **this phone** offered the laptop's actions (Delete, Rename…), which would have acted on the laptop's file at the same path. Only the laptop's cards have them now.
- Fixed: if the storage scan couldn't start (`find` missing, too many open files), the daemon could stop. The scan is skipped and the last one is kept.
- Fixed: approving only an agent's commands **as you** didn't ask for the fingerprint, nor did approving a **comment or review** from the phone (an approving review counts toward the branch's protection). Every yes asks now.
- Fixed: the **link** could be worn down by connections that start a handshake and never finish (a thread each, and they no longer counted toward the shut-out). The upgrade and handshake now have 20 seconds in all; at most 64 handshakes are in flight (8 per address); 60 that give up in 10 minutes shut the address out. Wrong keys and used codes still count as before (10).
- Fixed: the **audit log** wrote a repeated read once per 10 minutes even when it returned something new (the clipboard, messages, a changed file). Only reads a screen repeats while open (the root requests' history, an agent's chat) are written once now, per device *and agent* (every agent on the laptop shares one key), and that memory is capped.
- Fixed: a root run that **stopped early** (the window closed, a runner error) was reported on the phone as "Done". It says *Stopped for X · Ran 1 of 3 commands* now.
- Fixed: a merge, comment or review answered **on both sides at once** could mix the phone's method or text with the laptop's yes, a late phone answer was reported as approved, and approving unedited on the phone posted an edit made meanwhile in the laptop's popup. The first answer now takes a claim (one of them only); a late one is told *already answered on the laptop*; the phone's yes posts what the phone showed.
- Fixed: a sangam request whose asker died stayed on the phone forever. It goes at its expiry.
- Fixed: the **storage scan** split `find`'s output on newlines, so a file name holding one could add a made-up entry (and *biggest* didn't check its paths). Records end in NUL now, *biggest* checks each path like any file call, overlapping folders are scanned once, a folder named like an option is refused, a broken cache is ignored, and stopping the daemon ends a running scan.
- Fixed: a Vayu tool's logo wasn't found when its command started with an interpreter's full path (`/usr/bin/python3 -I /usr/local/bin/dvarapala`).
- Fixed: the action log kept the last side's entries on screen after switching (and said *intact* of the laptop's log, which this phone doesn't check); offline it said *Nothing yet*. Each side starts clean, offline says so, and **search now covers the whole log** (the laptop's through the new `journal.search`, not just the newest 300).
- Fixed: a second root request arriving while the first sheet closed was skipped until ekatva was opened again.
- Fixed: a merge, question or root request arriving while a sheet (an app, the biggest files) or a menu was open showed only once it closed. They close for it now (a form being filled in stays). Put-away pills and an install's progress stack instead of covering each other; a waiting merge's pill is amber.
- Files: **sort** (name A–Z or Z–A, newest, oldest, biggest; folders first, the path breaking ties), search by any words with a clear button, and an empty search that names what was searched.
- Files: without all-files access the phone's storage said every kind was empty; it says why now, and a tap opens the setting. It's read at most once a minute (files only) and again when you come back.
- Files: the kinds have colours of their own (no longer red for documents), in both themes; a file under 1 kB shows its bytes; a file outside the shared storage (an SD card) isn't offered as a folder to open.
- The merge sheet: past its time the buttons are off and it says *expired*; with the keyboard up the text shrinks, not the title.
- Apps: every list follows the chosen sort, with a tie-break (when an app was linked is kept now); taking a refused app off the list says it may ask again; the installed apps are read again after an install (one from the laptop too) and when you come back. App logos follow an app's updates.
- Agents: an attachment removed from a message is removed from the laptop too.
- Pairing: the toast keeps its few words, the ⓘ has the whole reason.
- A **development build** (`build-apk.sh --dev`) is now its own app (`….ekatva.dev`), signed with the debug key only: a debuggable build can no longer replace, or pose as, the paired release app.
- SECURITY.md: what asks for the fingerprint, the link's limits, what the audit log writes, and dev builds.

Then three penetration tests (from the network, as a program on the laptop, as a hostile paired phone or Android app) and a last critical review; everything they found:

- **Security: the laptop's password goes only to a real approval window.** ekatva handed the password typed on the phone to whatever had sent the root request: an agent could send a harmless one ("run `id`") and, once you approved it, keep your sudo password. Now the peer must be dvarapala's or pramana's root-owned window, started by your systemd, with the kernel's ptrace protection on; anything else is refused and told to answer on the laptop.
- **Security: pairing asks on the phone too.** A laptop you were tricked into pairing (its QR code, a link on the clipboard) got every permission on the phone at once, messages included, and its emoji match by design. After the laptop's yes the phone now shows the laptop's name, its key's fingerprint and what it may do, and asks for your fingerprint; a new laptop starts with the low-risk things only (messages, calls, files, notifications, the clipboard, installs and logs are a switch away, then or later).
- **Security: the link can't be locked up from the network.** 64 stalled connections from one address filled every handshake slot before any limit applied. A network address is now counted (8 at a time) and checked for a shut-out the moment it connects, the tunnel has a pool of its own, the request must come in 5 seconds, and a connection that never gets to `/link` counts toward the shut-out.
- **Security: the pre-handshake hello says nothing about the laptop** (it had its name and the link's version, readable by anyone who starts a handshake); the name comes in the welcome, once the phone is known. Pairing codes are compared in constant time.
- **Security: the action log.** The clipboard's text before a change was in the log (any device allowed the log read it; the chain kept it for good): it's kept apart now, in memory. Private file names are hidden from a phone not allowed private files. Undoing an entry checks what the phone may do now (its files, the app's own grant). Terminal key presses are written to the log.
- **Security: no more memory floods.** A paired device could hold 16 MB of partial message on each of 256 ports (frames for a port nobody listens on are dropped; 32 MB in all). Uploads to the laptop's apps go to disk, not `/tmp` (memory), at most 4 at once and 4 GB in all, never filling the disk. Every id a phone sends has a length limit.
- **Security: Android apps.** An app can't be linked under the name of one already linked (it would take that app's calls); the request shows the package Android vouches for. "Share → ekatva" takes only what an app hands over (no `file://` paths, nothing of ekatva's own), and a link can't name the app's own files to send.
- **Security:** wrong unlock passwords from the phone get a growing pause after three (30 s, doubling to 15 min), so a stolen phone can't guess until the laptop locks you out. `agents` and `agents.start` are rated critical: an agent runs as you, so they're as strong as a terminal (their fingerprint checks are on the phone; SECURITY.md says what that means).
- Fixed: phones paired before the app shelf couldn't install what agents built (the shelf needs a grant they didn't have): they get it once, and the Apps page says why when the shelf can't be read. An older phone app is told to update itself first.
- Fixed: a crash or a full disk mid-write left half a line in the journal, and the next entry was glued onto it and lost: the half line is cut off.
- Fixed: a merge answered on the phone was reported as approved even when sangam never got it (the helper gone, a full disk); it says it isn't known, or that nothing was done, and a retry after a dropped link is told how it was answered. A daemon restart while a merge waits no longer cuts the phone out of it.
- Fixed: the app shelf could serve a download spliced from two builds (rebuilt meanwhile); a build's content is in its id now, the phone checks the hash before installing, and two agents publishing at once no longer lose one. An install left waiting on Android's dialog gives up after 10 minutes.
- Fixed: a file name split across two chunks of the storage scan came out garbled.
- **Pictures and files for an agent, from its chat**: the paperclip in the message box picks photos or files (several at once); each uploads to the laptop at once, into `~/.cache/ekatva/uploads/<day>/` (outside any project, so an agent never commits it), shown as a chip with how far it got (× to drop it). Send waits for them and names them in full after your words (`[Attached from the phone: /home/…/shot.png]`), so the agent reads them; a message can be only files. `agents.reply` takes `files` (only paths under the uploads folder).
- **The agent chat's buttons are on the right**: the message box on the left; attach, stop and send on its right.
- Fixed: every toast showed the text of the first one since the app started (e.g. "Approved · running on Ace" when pairing failed): the React Compiler cached the text read from a module variable; it lives in state now. Pairing errors are a toast too, not a panel that stayed: the screen stays as it was, Scan and Paste right there.
- Fixed: on weak mobile data the phone could be shut out for up to 10 minutes. ekatva-link counted a reconnect that was merely slow (its handshake timed out) or dropped as a failed attempt, and 10 of those shut the phone's address out. Only real failures count now (a broken handshake, an unknown phone, a used pairing code); a slow one is logged as "didn't finish its handshake".
- **Files: what fills each disk.** The storage tile says whose disk it is (the laptop or this phone: its icon, its name, what it is) and shows the free space, then a bar split by kind with each kind's size: pictures, videos, music, APKs, archives, PDFs & documents, and apps & other. Tap a kind for its biggest files; tap one to open its folder. Both sides have it: the phone's from Android's own index of its files (at once), the laptop's from a quiet scan of the shared folders at the lowest priority, about once a day (kept, so it shows at once after a restart; private files count in the sizes but their names show only to a phone that may see private files). The ⇄ at the top right switches between the two; the line under the title is gone.
- **Apps show their logos**: the Apps tab draws each app's own icon (linked, waiting, new builds, installed: read from Android, once per app) and the laptop's apps theirs (the desktop's icon for it, else the tool's own `assets/logo.svg` from its repo), instead of a letter. The sort is a dropdown beside the search, as is the action log's Ace / This phone.
- **Apps has its own tab** (Home · Agents · Files · Apps · Settings), with a dot while an app waits to link. Everything app-shaped in one place, under one search (any words, any order) and one sort (newest, oldest, name A–Z / Z–A): an app asking to link (Allow, with your fingerprint, or Refuse, right there), the linked Vayu apps as tiles (tap one to choose whether the laptop may reach it, or to unlink it), new builds from your agents (Install / Update), the apps installed from the laptop (Open, Uninstall, Forget), then the refused ones, the laptop's own apps and the links between apps.
- **Settings, redesigned**: the laptop as a card (connected or not, then How, From anywhere, Paired and Encrypted in a small grid; its key hidden until you tap the eye), four tiles: the tunnel address (the one thing about the connection you can change: the tile shows the address, whose it is and whether it's live, and a tap edits it, or adds one, right there), then What the laptop may do, Permissions and History, each opening its own page, Lock now and Pair another, and **Slide to forget** the laptop (a knob you drag, like Power off, then your fingerprint) instead of a button and a dialog.
- **Comments and reviews from the phone too** (with sangam): an agent's comment on a PR or review (approve, request changes, comment) opens on the phone as well as the laptop's popup, first answer wins. It shows the PR and its branches, the text in a box you can edit before it goes (as Edit in the popup), who gets notified, and one button saying what happens (Post, Approve, Request changes, Submit). Only merges ask for your fingerprint.
- **History is one page**: Settings → History opens on the root requests; the ⇄ at the top right switches to the action log and back (the title says which). The root requests have a search (what ran, why, who asked), newest or oldest first, chips for ran · failed · denied · expired, and are grouped by day, each named by what it was for; tap one for what ran. The action log has Ace · This phone, the same search and sort, and chips for undoable · failed · undone. The action log used to send you back to Home: it lived as a hidden tab, outside the page that opened it.
- An audited read repeated by the same device (a screen that refreshes) is written to the action log once every 10 minutes, not on every refresh: History re-reading the root requests every 10 s filled the log with "Read the root requests' history". Failed and refused reads are always written.
- **Merge pull requests from the phone** (with sangam): when an agent asks sangam to merge a PR, the request opens on the phone as a sheet from the bottom, as well as sangam's popup on the laptop; the first answer wins. It shows the PR, which branch goes into which, the latest commit (its id, message, author, when), every check with its state and time (a failed one opens its log), the review and conflicts, and why it isn't ready when it isn't. Answer with Deny, Merge (as the agent asked) or Squash merge instead; merging asks for your fingerprint, and the sheet goes at once. sangam hands the request over with the new `ekatva sangam-ask <dir>`, through the same local socket as dvarapala; the phone needs the `agents` permission. sangam's own "… wants to merge" notifications aren't copied to the phone (the sheet and ekatva's notification are there).
- **A request goes as soon as you answer it**: the phone's sheet for a dvarapala request (root or as you) closes the moment it's answered, here or on the laptop, or declined ("Approved · running on Ace"); a wrong password keeps it, to type again. The commands run on in the background and their end is a notification of its own: "Done for Claude Code · Ran 2 commands", or "A command for Claude Code failed · Exit 7: …". dvarapala's own notifications ("Approval requested") stay in the laptop's history but aren't copied to the phone any more: akashvani expires them on the laptop in seconds, and an expired one was never closed on the phone, so they piled up.
- Home's header is just the laptop's name (no एकत्व under it).
- **Restart and Power off on Home**: under Clipboard, Send, Lock and Sleep, Restart as a pill and Power off as a knob you slide to the end (a stray tap can't start it). Both go through ekatva-link, logged in or not, and need the `power` grant as at the login screen. Lock, Sleep, Restart and Power off each ask for your fingerprint first (Lock didn't before).
- **Attach asks: Camera or Files**: the attach button in an agent's chat opens a small sheet; Camera takes a photo with the phone's camera app (asks for the camera the first time; `expo-image-picker`), Files opens the phone's file picker as before.
- Voice input in the agent chat was taken out again (the phone's recognizers had no en-IN language pack and failed at once; not worth it for now).
- **The app shelf, and installing in two steps** (new capability `shelf`: the phone may see and download it): agents put what they build on the laptop's app shelf (`~/.local/share/ekatva/shelf/<package>/`, the last 3 versions of each, read on the laptop without the SDK: a small reader for the APK's binary manifest, `aapt2` for a name kept in resources). `phone_install` / `ekatva phone install` puts the build there, then the phone **downloads** it (a card at the bottom of any screen: "Downloading · 12.4 of 25.0 MB" with its bar; a notification when ekatva isn't open) and **installs** it ("Installing…", then how it ended). With no phone connected the build waits on the shelf; the phone's Apps page lists the shelf with Install, Update to … or Reinstall. `ekatva shelf [list] | add APK | rm ID`; the agents' `app_shelf`. This replaces sending an APK to the phone in pieces (`packages.fetch` instead of `begin/put/finish/install`).
- **A request from dvarapala opens its sheet by itself**, from the bottom, over whatever screen you're on (`ui/root-opener.tsx`), like a question does: no red strip on Home or Agents to find and tap any more. Once per request: closed, it waits (its notification stays) and opens again the next time you come back to ekatva if it still waits; one already being answered on the laptop doesn't open.
- `ekatva phone install` waits longer for a big APK: 11 minutes plus the time to send it at 16 KB/s, so a slow tunnel no longer ends it with "the ekatva service didn't answer" while the laptop is still sending. (Seen on a Nothing phone: even an update of an app ekatva installed asks "Update?" and Play Protect scans it first, so the 11 minutes are for your answer.)
- **Apps from the laptop, on the phone** (new capabilities `phone.install` and `phone.logs`, both off until you allow them on the phone): `ekatva phone install app.apk` (and the agents' `phone_install` tool) sends a build over the encrypted link, from any network, and installs it. The phone reads the APK first (its package, version and signing key) and refuses a downgrade or an APK signed by another key, saying why; a new app asks you (Android's own dialog, opened at once with ekatva on the screen, else from a notification); an update of an app ekatva installed goes in by itself (Android 12+: ekatva is its installer). `ekatva phone apps` / `phone_apps` lists what ekatva installed (who sent it, when, still there or not); `phone open|uninstall` (uninstalling asks you on the phone); the phone's Apps page has them too, with search and sort. **Logs for the agent fixing it**: `ekatva phone logs PACKAGE [--crashes]` / `phone_app_logs` gives an app's logcat lines (or its crashes), only for apps ekatva installed and ekatva itself; Android shows them whole once you grant READ_LOGS over USB, and the answer says how until then. Android 13+ also asks you once on the phone ("Allow access to all device logs?") the first time after ekatva starts. ekatva holds QUERY_ALL_PACKAGES (not on the Play Store), since Android 11+ hides the apps it installed from it otherwise; `ekatva phone install|uninstall` wait up to 11 minutes for your answer (other commands still give up after 15 s). `build-apk.sh` always makes the JS bundle again: Gradle took it for up to date when only @ekatva/protocol had changed, and an APK went out with the old JS. The install is one step and one log entry on the laptop (`admin.installApk`: the pieces aren't logged one by one). Android's own `Installer.kt` does the work (PackageInstaller sessions, no library).
- **Files, seen whole**: a picture fills the screen on black and zooms like a photo app (pinch around your fingers, drag when zoomed, double-tap to zoom in there and again to come back, a flick carries on and it springs back inside its edges; two fingers turn it, and it settles on the nearest quarter turn, filling the screen sideways (double-tap at its size turns it upright again); one tap hides the title and the button). **PDFs read in the app**: page after page, sharp at the phone's resolution (Android's own PdfRenderer, a small native piece, `Pdf.kt`: no library), with the page you're on; tap a page and it opens full-screen to zoom, drawn sharper still; there, as in Vāgdevī, a tap on the right side turns to the next page, on the left back, in the middle shows or hides the controls (zoomed in, taps don't turn pages), with the page before staying until the next is drawn. What to do with a file is one round button at the bottom right, not a bar across the bottom, opening a small menu that rises from it: Download to the phone (now really saved: a picture in Pictures/ekatva, where the gallery shows it, anything else in Download/ekatva, through MediaStore with no permission, `Saver.kt`; it used to open the share sheet), **Add to Vāgdevī** (onto your Vāgdevī shelf in one tap: opened with it, read-only, through the app's file provider; only when Vāgdevī is on the phone), Share… (Android's share sheet) and Copy the path; Add to Vāgdevī only for a book. The Files list's menu has Download to the phone and Share… apart too. Text and code files get the chat's colours. Before, a picture was a fixed preview and a PDF had none.
- **A new session, one question at a time** (a sheet from the bottom): which agent, which project (searchable: every word, any order, the name or the path), what to call it, whether you trust the folder (Claude asks that before anything: the laptop now answers it Yes for you, only when you said so here), then what it should do. Start opens the chat straight away, with nothing left to answer there, and nothing flashes on the way: your first message shows at once as your bubble, with "Starting Claude in ~/x…" then "Claude is thinking…" under it, and the conversation fades in once its history has it (before, a bare "Agent" screen said "Reading…", then a starting panel, then "Reading its history…"). The session starts on a clean screen: no oh-my-zsh update check (its "[Y/n]" ate the agent's first letter, its notice landed in the chat) and the command that started it is cleared away. `agents.start` takes `name` and `trust`. A name you give it stays: it goes to Claude as its own `/rename` before your first message, so Claude's title for the conversation ("Casual greeting") never replaces it, on the phone, on the laptop or in `claude --resume`; left as the folder's name, Claude names it from what you ask. The screen reader takes a rule with the session's name in it ("──── my fix ─") for the input box's, and the chat leaves the `/rename` out. The trust question it answers for you is never shown on the phone (it flashed up for a moment), and the first message goes in even with Claude's dim suggestion in the empty box ("❯ Try …"): it waited on that and was never typed. Answering it moves the menu's cursor one step at a time, each step seen on the screen, and presses Enter only once it's on Yes: sent at once, Claude dropped the Down while its menu was still drawing and Enter answered "No, exit". If the cursor won't move, nothing is chosen and the phone gets the question.
- **The chat is the conversation**: your messages and the agent's replies, nothing else (its steps and notes are in the Terminal). While Claude starts, before it has a history, a calm "Starting Claude… / Claude is ready" instead of its raw screen. A question on its screen (a permission, the folder trust) docks at the bottom in the message box's place, rising in: a tap answers it; the trust question is said plainly, "Yes, I trust this folder" first.
- **Code in replies is coloured**: comments, strings, numbers, keywords, types and function names for JS/TS and the other C-like languages, Python, shell, JSON, YAML/TOML, and diffs (added green, removed red); fixed colours made for the code block's black, in light mode too. A small tokenizer of our own (`core/highlight.ts`), no library.
- **Agents, as tiles like Home** (~/Documents/mockups/ekatva-agents-grid.html A1): each session a square, two to a row (its agent, its name, the line it's on, its folder and how long; a breathing green dot while it works, brass when it finished and you haven't looked, a dashed edge when idle), a question on an agent's screen as a wide amber tile with its first answers as buttons, and a round + floating above the tab bar for a new session (it tucks away while you scroll down). The "New session" button at the bottom of the list is gone.
- **The Claude account as twin rings** (~/Documents/mockups/ekatva-usage-tile.html option 1): the 5-hour and weekly limits as rings with big numbers and when each resets, filling from where they were; amber at 80% with a Switch button, red at a limit. Under them, **where auto-switch goes next** (vesha's own pick: `→ Next yash 49%`, or "from 7 pm" when every account is near its limit) and the other accounts in a line. The accounts sheet marks it too, and its auto-switch line names it. Replaces the account and limit cards.
- Fixed: opening ekatva from a link (`ekatva://…`) while it was closed left a black screen with the JS thread at 100%: the guarded screens sent it to `/` while it loaded, and the link sent it back, forever. A cold start from a link now begins at the gate (`+native-intent.tsx`), which decides: setup, unlock or in.
- **An agent's questions, in a sheet from the bottom** (dvarapala's new `ask_user`): when an agent asks you something (one to four questions, pick one or several, your own words always welcome), a sheet rises over whatever screen you're on, the same moment the question opens in dvarapala's window on the laptop; the first answer wins. Each question is a step with its options as cards ("Recommended" where the agent says so), and the button says what will be sent. Swipe it down (or tap outside) to put it away: it waits as a pill at the bottom, and a notification says who asks. "Dismiss" tells the agent you won't answer. It comes through ekatva-root.sock like dvarapala's root requests (`"kind": "ask"`), kept apart in a new `asks` router under the `agents` capability. Any agent can ask, not just Claude Code. This replaces reading Claude Code's own question menu off its screen and typing keys into it (and claude-tmux's `@claude_ask` hook), which broke on pick-several menus.
- **Claude accounts on the phone** (new capability `accounts`, off until granted): Agents shows the account in use with its 5-hour and weekly limits and when each resets, a red card when it ran out (one tap to the account with the most room, resuming it first when every other is paused, so vesha's own auto-switch being stuck doesn't leave you stuck), and a sheet with every account: Use this one, Pause or Resume, the auto-switch and the folder rules. Straight to vesha on the laptop (`vesha list --json`, `auto --json`, `map --json`, `switch`, `pause`, `resume`, `auto`), not through an agent; each change is undoable from the action log; emails stay on the laptop.
- **The media tile, redesigned** (option A of ~/Documents/mockups/ekatva-media-tile.html): the cover (fading in once loaded), the title and the artist, a scrub bar the width of the tile, and 10 s back · play/pause · 10 s on (the side buttons seek; swiping the tile changes the song, as before). Seeking no longer flickers: you drag the bar (it grows from 3 to 7 pt, a handle and the time you'll land on appear, a light tick every 10 s) and the song keeps playing, where the old record paused it on grab and played it on release, flipping the button, the spin and the rim twice. After you let go the phone keeps where you dropped it until the laptop reports a position within 1.5 s of it (or 2.5 s pass), so an older reading can't pull it back; and positions are timed from when a reading reaches the phone, not by the laptop's clock. The bar and both times run on the UI thread; nothing re-renders while it plays.
- Fixed: the app crashed ("ekatva keeps stopping") when you turned the media tile's record to seek. The "+0:12 · 1:34" label is drawn on the UI thread, and the time helper written inside it was hoisted out by the compiler as plain JS: calling that from the UI thread aborts the app once a turn passed half a second. It's a top-level worklet now (`clockW`), and `build-apk.sh` fails if any worklet in the bundle captures a hoisted helper again.
- The service names itself `ekatva-daemon` (`process.title`), not `node-MainThread`: a low-memory killer that goes for Node dev jobs first (earlyoom `--prefer node.*`) killed it twice on 2026-11-30 while a Gradle build filled memory, and the phone lost the laptop. Vayu's earlyoom now avoids `ekatva-daemon` and `ekatva-link`.
- `build-apk.sh` runs Gradle with `--no-daemon`: its daemon stayed for hours holding ~5 GB.
- dvarapala on the phone, open on both screens at once (~/Documents/mockups/ekatva-dvarapala-screens.html): the request shows each command's `as` (root, or you, with its folder); commands that run as you need no password; root ones take the laptop's password kept behind the fingerprint (the same one Unlock keeps; a refused one is forgotten at once) or typed, with "keep it". While it's being answered on the laptop the phone locks and says so, then follows the run whoever answered: each command ticks to done with its exit code. The root bridge follows dvarapala's new `checking`, `answered` and `ran` messages (older windows still work). The notification names the counts and goes once it's answered.
- Fixed: the media tile lost the song you paused. With nothing playing, the players came in playerctl's own order, so pausing nāda (from the phone or the laptop) could put another paused player (drishya) in its place. The daemon now asks D-Bus to start **playerctld** (part of playerctl, event-driven, ~6 MB), which keeps the players in the order they were used, and lists them playing first, then paused, then stopped, each in that order: a song you paused stays on the tile and resumes from there, and a video you start in the browser takes its place (and stays, paused).

## v0.4.0 -- 2026-11-30

- **The fingerprint page is plain black** (option A of ~/Documents/mockups/ekatva-unlock-dark.html): the plum glow behind it is gone, so the page you open the app on is true black like the rest (the page colour in light mode).
- **All black, drawn by hairlines** (design B, ~/Documents/mockups/ekatva-true-black.html): in dark mode the panels, tiles, sheets and the tab bar are black too, each drawn by a fine warm hairline (`edge`); pressed and chosen things lift a little (`lift`); colour only where it means something. The Jyoti tile is black with its mandala; the light mode has the same tokens, soft. The device tile's corner is the route alone: Wi-Fi on the same network, the globe through the tunnel (no "Away").
- **A connecting screen** (~/Documents/mockups/ekatva-connecting.html, option 1): while the phone isn't linked, Home is the phone and the laptop with the line between them, travelling while it connects, broken when it can't, with when it last saw the laptop, a countdown to the next try, the reason, Try now, and the way into what the phone keeps on its own. It replaces the one-line bar above empty tiles.
- **True dark, and a light mode.** Dark is now true dark: the page is pure black (an OLED turns those pixels off), the panels and tiles rise from it in the warm plums, the terminal is black too, and the splash and window match. A light mode follows the phone's setting: lacquer and brass by day, warm parchment rather than white, panels a step brighter, dark ink, the meaning colours deepened to keep their contrast; the Jyoti and record tiles keep their own dark, like pictures. The palette is chosen as the app starts (`mode` in ui/theme.ts); when the phone switches, the app's JS reloads in place through the new native `reloadApp()` (ReactHost), so every screen takes the other palette.
- The demo shooter (`scripts/demo/shoot.sh`) takes another APK through `EKATVA_APK` (the release APK is arm64 only; an x86_64 emulator needs its own build) and retries the install while the emulator's package manager comes up.

## v0.3.0 -- 2026-11-28

- **Jyoti's tile is the mandala** (the user's pick from ~/Documents/mockups/ekatva-jyoti-cards-3.html): the bar's own diya (an outline flame in sky for Akhaṇḍa, a filled one in kesari for Nandādīpa, unlit for Śānta) ringed by fine petals, none lit for Śānta, two rings for Akhaṇḍa, three for Nandādīpa, hanging off the tile's top right as the flame did. The swipe, the panes, the words and the pager stay; the background, rim and colours follow the diya. `mandala()` in ui/jyoti-art.ts; `jyoti-art.mjs` also writes `mandala-*.svg` for Darpaṇa.
- Fixed: the phone couldn't reach the laptop through ekatva-link from outside: the link gave out its tunnel as `wss://host/link` and the phone adds `/link` itself (`/link/link`, turned away). The link now says `wss://host`, the phone takes either, and the link logs any request it turns away.
- Fixed: "Unlocked Ace" right after locking. The Lock/Unlock tile lagged the laptop by up to one status check, so a tap meant as Lock could open Unlock. `power.unlock` now says whether the laptop was locked (`{was}`), the phone says "Ace was already unlocked" when it was, the tile turns at once after Lock (and ignores taps while it's locking), and Unlock is amber.
- The session's daemon says "waiting for ekatva-link" (not "attached … port 0") when it starts before the link.
- **ekatva-link: the phone reaches the laptop from boot, before anyone logs in** (docs/plans/link-and-session.md, features/link). ekatva splits in two, like nginx: **ekatva-link** (Rust, apps/link) is a system service running as its own `ekatva` user (never root; a locked-down unit), holding the laptop's identity, the paired phones and grants, the Noise link (byte-compatible with @ekatva/link: tested against the TypeScript phone side), the LAN beacon, the ntfy mailbox and, through `ekatva-tunnel.service`, the named tunnel. The session's daemon attaches to it over `/run/ekatva/session.sock` (SO_PEERCRED: only the owner's uid) and gets each phone as a `PortChannel` with its ports decrypted, so `laptopRouter` serves it unchanged (`PortChannel` interface in @ekatva/link, `SplicedChannel`/`LinkClient` in apps/daemon/src/link.ts, the daemon's attached mode). With nobody logged in the link answers port 3 itself (`PORT_LINK`): status, **log in** (through **ekatva-greeter**, which wraps the login screen and speaks greetd's IPC, so PAM, faillock and the keyring behave as for a typed login), reboot and power off (a polkit rule). The phone gets a login-screen Home (Log in with the saved password, Restart, Power off) when the welcome says `session: false`, and comes straight back (no error) when the link hands it over as someone logs in or out. Installing: `ekatva link stage` (as you: the key from the keyring, so no re-pairing), then `apps/link/install/install.sh` as root. Without the link installed, the daemon works on its own as before.
- **Unlock the laptop from the phone** (new capability `unlock`, critical, off until granted, not in "everything but root"). While the laptop is locked, Home's Lock tile turns into Unlock: the laptop password, typed on the phone once and then kept in the vault behind the fingerprint (`LaptopPasswords` in core/vault.ts, the same keystore-sealed box as the keys), goes to `power.unlock`; the daemon types it into swaylock through `ydotool type -f -` (stdin, never a command line; Escape first, Enter after) and waits for the lock to go, so PAM decides as for a keypress. A wrong password is `UNAUTHORIZED`; the phone then forgets a saved one and never retries it (faillock locks the account after 3). The journal stores the input as `[redacted]` (tested). Docs: features/unlock.
- **Nandādīpa never locks, and survives ekatva restarting.** Closing the lid at Nandādīpa locked the screen (by design until now); it no longer does, so the laptop stays as you left it. And the logind block lived in a child of the daemon: a restart at night with the lid closed (2026-11-28, 01:45) let it go, and logind suspended the laptop on the spot, dropping the phone's link until morning. The block is now its own systemd user unit (`ekatva-jyoti-on` / `ekatva-jyoti-high`, `systemd-run --user --collect`): the daemon's exit leaves it, a restarted daemon adopts it, a change of level starts the new one before stopping the old, and only turning Jyoti off stops it. Without a user systemd it falls back to a child process, as before.
- **Jyoti stays at the level you set.** Nandādīpa no longer drops to Akhaṇḍa by itself when the battery reaches 10% and is discharging: the user wants the level to be theirs alone (a timer they set is still the only thing that ends it). The lid still locks the laptop at Nandādīpa.
- **The media panel follows Vyom's live state when Vyom runs.** While a phone watches the media panel, the volume and the backlight come from Vyom (vyom/live.py follows the sound server and the backlight for the whole desktop anyway): its `PropertiesChanged` on `/dev/vayu/Vyom/State` comes through the `dbus-monitor` that already follows the players, and its state files (`$XDG_RUNTIME_DIR/vayu/state/volume.json`, `brightness.json`) are read then. So no `pactl subscribe` or `udevadm monitor` of ekatva's runs (about 2.3 MB), and a change costs no `wpctl` or `brightnessctl`. As responsive: in a private session with fake sound tools (a real `pactl`'s ~9 ms), a volume step reached the phone's side in 116 ms median, against 140-143 ms through ekatva's own watchers (both include the 100 ms burst wait; the fake `wpctl` there took ~30 ms where a real one takes ~10, so call it as fast, without a command). When Vyom isn't on the bus, stops, or is older (its volume has no `sink`), ekatva follows them itself as before, and switches back when Vyom returns. After a change made from the phone, the volume and the backlight are still read straight from wpctl and brightnessctl.
- Tests: the real-tmux agents test runs a copy of `bash` as its fake `claude`, not of `sleep`: on Ubuntu 26.04 (the CI runner) coreutils is uutils' multicall binary, and a copy named `claude` exits at once with "unknown program 'claude'", so no agent ever showed up.
- Fixed: the agents' tmux watch could miss a tmux server that restarted, on filesystems that give a new socket the old one's inode number (ext4, xfs): the socket is now told apart by its inode and change time.
- **Fewer wakeups while nothing happens.** Measured on the laptop it was made on (2 cores), idle:
  - **The tunnel speaks HTTP/2, not QUIC** (`cloudflared tunnel --protocol http2`, quick and named tunnels alike). Idle, QUIC woke cloudflared ~44 times a second per edge connection (a named tunnel holds 4: ~106 wakeups/s and 2 ms of CPU a second, all day); HTTP/2 over TCP idles at ~2 per connection (throwaway quick tunnels against a local server, 90 s each; `GOMAXPROCS=1` saved one more wakeup a second, not worth a busy tunnel's second core). The phone's WebSocket goes through it the same way.
  - **The mailboxes are listened to, not polled**: one long-lived ntfy stream over every paired phone's mailbox (`Ntfy.stream` in `@ekatva/link`) rings when anything is posted, and the mailboxes are read then, so a phone's "where are you?" is answered at once instead of within 10 s, for one keepalive from ntfy every 45 s instead of an HTTPS request every 10 s. A stream silent for a minute is dropped and opened again; each opening reads the mailboxes, so nothing posted meanwhile is missed; while it can't be opened, it polls every 10 s as before, and it looks anyway every 10 minutes. Pairing or unpairing a phone listens on the new set at once.
  - **Nandādīpa is told when the lid closes**: logind's `LidClosed` and UPower's battery send `PropertiesChanged` on the system bus, watched with `dbus-monitor` (no root: it falls back to a plain match), instead of reading the lid and the battery every 2 s. Each (re)start of the watch reads them once, so a change while it was down isn't missed; without `dbus-monitor`, or if it keeps failing, it polls every 2 s as before.
- **Test sessions can't outlive their run.** `test/session/run.sh` and the demo scripts (`apps/mobile/scripts/demo/shoot.sh`, `apps-e2e.sh`) run inside a systemd user scope of their own (`ekatva-session-<pid>`, `ekatva-demo-<pid>`), ended at the end of the run with everything in it: what the private bus or sway started (portals) went on for days before. The session's private `XDG_RUNTIME_DIR` is set before its bus starts, and a FUSE mount a portal left in it is unmounted before it's removed. Without a user systemd they run as before.

## v0.2.0 -- 2026-11-27

- **The daemon is told about changes instead of asking every 1.5 s.** While a phone is linked and watching, it used to run `wl-paste`, `playerctl`, `wpctl` and tmux every 1.5 s; now each of those sleeps until something happens. Measured with a test daemon and a fake phone watching (60 s each): idle **0.15% CPU and 3.2 wakeups/s, from 2.6% and 62**; with a player playing 0.27% and 5, from 3.5% and 75 (the session bus 1.4 wakeups/s, from 28); with an agent printing all the time 1.0% and 38, from 2.9% and 71.
  - **Clipboard sync**: one `wl-paste --watch` child the compositor wakes on each copy, running only while sync is on and a phone is connected (before, a timer ran all the time). The content is still read with `wl-paste --no-newline`, and what the phone set is still not sent back (now remembered by hash, not as text).
  - **Media**: the players' own D-Bus signals through `dbus-monitor` (status, track, seek, a player coming or going), the volume's through `pactl subscribe`, the backlight's through `udevadm monitor`; a burst is one look after 100 ms, and only the part that changed is read again. A seek on the laptop now reaches the phone at once (it was missed until the next change). Everything is read again every 30 s while watched.
  - **Agents**: a tmux control-mode client (`tmux -N -C`) in a small session of its own, `ekatva-watch` (it runs `sleep`, is left out of ekatva's lists, and tmux removes it when nobody watches), subscribes to the agents' panes over every session; Claude's session records and transcripts are watched as files. Changes are looked at together, at most once a second; with no tmux server it waits for one (it never starts one). Nothing in your tmux config changes.
  - Each one falls back to its old polling when its tool is missing or fails (no Wayland display in the service, tmux before 3.2, no `dbus-monitor`/`pactl`/`udevadm`). Nothing changed in the protocol or for the phone: an older phone app works as before.
  - Tests: fakes for each watcher, a private tmux server for control mode, and `pnpm --filter @ekatva/daemon test:session` for `wl-paste --watch` and a made-up MPRIS player in a private D-Bus and headless sway.

- **Agents' MCP sessions through pranali.** `ekatva mcp` is now `pranali ekatva --agent "$EKATVA_AGENT" --fallback <the TypeScript server>` when [pranali](https://github.com/Theyashsawarkar/pranali) is on your PATH (else the Node server, as before); `ekatva-rs mcp` is gone, and with it the bug where it replayed queued calls before the session was set up again. The daemon speaks pranali's hello on its MCP socket (`{"pranali":1,"agent":…,"env":…}`, answered `{"pranali":1,"ok":true}`) and still takes the old `{"agent":…}` line for one release, so pipes in running sessions keep working.
  - **Approvals open on the agent's screen**: `sms_send` and `call_dial` ask with the session's `DISPLAY`, `WAYLAND_DISPLAY` and `XAUTHORITY` from its hello, not the service's (they were silently declined when sway's environment hadn't reached systemd yet).
  - **Socket activation**: `apps/daemon/systemd/ekatva-mcp.socket` (install it beside `ekatva.service`, see Install), tied to the desktop session like the service (`PartOf=`/`WantedBy=graphical-session.target`), so an early connection can't start the daemon without the session's display. `ekatva.service` lists it in `Sockets=`, so a daemon started at login also gets the socket from systemd instead of binding it itself. The daemon takes the listener systemd passes (fd 3) and binds the path itself only when it wasn't activated; it never removes a socket it didn't bind, and removes a leftover only when connecting to it is refused (a dead daemon's). Without `$XDG_RUNTIME_DIR` the socket is `~/.local/state/ekatva/run/mcp.sock` (never `/tmp`).
  - **Stopping drains**: on SIGTERM no new connections, a call arriving on an open one is refused (JSON-RPC error -32002, "ekatva is restarting; this call was not run, retry it"), calls in flight get up to 20 s (`TimeoutStopSec=30` on the service), and an SMS or call still waiting for your answer is called off at once ("Not done: ekatva was stopping…").
  - Fixed: answers written after an agent's pipe half-closed its side were lost (half-open connections are allowed now: owed answers still go out, for up to 10 s, then the session ends); a session leaked when its socket closed while the MCP code was loading.
  - A relative path given to `apps_call` is taken from the agent's working directory (from the hello).
- **`ekatva-rs` is built by `pnpm build`** (after the daemon; skipped with a warning without cargo), so it can't silently go stale; the launcher also skips it when it's older than the TypeScript build. The waybar watcher no longer wakes every 5 s when there's no call (measured idle: 0.2 wakeups/s before, 0 after).

- **Agents' MCP sessions without a Node process each.** The daemon serves MCP itself on `$XDG_RUNTIME_DIR/ekatva/mcp.sock` (0600 in a 0700 directory): a `{"agent":"name"}` line, then MCP as on stdio, with `ekatva mcp`'s tools calling the same router, so the log says "<you> via <agent>" as before and SMS and calls still ask in a dialog. `ekatva mcp` now goes to **`ekatva-rs`** (`apps/daemon-rs`, a small Rust binary) when it's built, which pipes stdio to that socket. It outlives a daemon restart (an update): a request the old daemon didn't answer gets an error saying to try again, and the session goes on. Without the binary, or with an older daemon, `ekatva mcp` is the Node server as before.
- **`ekatva call --waybar` in Rust** too (when built): the same lines as before, from a few hundred KB instead of a Node runtime. The installed `ekatva` is now `apps/daemon/bin/ekatva`, a shell launcher that picks Rust for these two and the TypeScript CLI for everything else (re-link `~/.local/bin/ekatva` to it, and `cargo build --release` in `apps/daemon-rs`).
- Docs: an app that links `@ekatva/connect` from a local checkout needs one Metro setting, or its bundle gets a second React Native and stops answering touches (it happened to nāda); the Apps page shows it.
- **"Tap to reconnect to your laptop" after the phone restarts.** ekatva's keys stay locked until your fingerprint opens them, so after a restart (or an update of ekatva) it can't reach the laptop by itself; when a laptop is paired, the phone now says so with one notification, and tapping it opens ekatva to unlock. The laptop side reconnects by itself as before.
- **Your own domain for the tunnel** (`[tunnel] kind = "named"`, `hostname`): a Cloudflare tunnel you made, at one fixed address (say `ekatva-tunnel.example.dev`) whatever network the laptop is on, instead of a quick tunnel's random one. Its address can be changed **while the service runs**: in Darpaṇa (Devices, From anywhere, **Change the address**), with `ekatva tunnel named HOST`, or `admin.link.set`; it's kept in `tunnel.json` over config.toml, and the phones hear the new one at once. The phone has its own setting too (Settings, **Its address from anywhere**), for a domain changed while it was away.
- **Agents, redone.** A Claude Code session on the phone is now its real conversation, not a reading of its terminal:
  - **The whole history**, from Claude's own transcript, live, older messages as you scroll up to the very start. Markdown with code blocks (Copy), tables and links; runs of tools fold into one row, each with what it ran and all of its output. What Claude dropped in a rewind is dropped here; hooks, reminders and subagents' talk stay out. Other agents are still read from their screen.
  - **Claude's names** for its sessions (its topic when the name is only made from the folder), not tmux's, and **rename** (tap the name): Claude's own `/rename`, so it changes on the laptop too.
  - **What's queued** is shown while it works, with **Send now** (Claude's ctrl+x ctrl+s); holding Send does both at once.
  - A message is refused, saying why, when it would land in a question or in words left unsent in its box on the laptop.
  - Whether it's busy comes from Claude itself. New API: `agents.history`, `follow`, `output`, `rename`, `sendNow`; `AgentSession.name`, `rich`, `queued`.
- **Two hubs: apps link once, and any app can reach any other.**
  - **Linking on the laptop**: an app that isn't linked waits until you accept it in Darpaṇa (or `ekatva apps accept`), which shows the program that asked. Accepted, it's linked for good and the paired phones may use it; refused, it isn't asked about again; `ekatva apps unlink` takes its link, grants and routes away. Apps seen before this ask once.
  - **Linking on the phone** is started by you, from the app's settings (`link()` in `@ekatva/connect`): opening an app no longer asks anything. It also lets the laptop reach that app, with a switch per app.
  - **Routes**: a call to a different app, or from an agent, asks you once (Allow always, Just this once, Refuse; high-risk methods every time). An agent can't pass for an app. MCP: `apps_list`, `apps_call`.
  - **Files with a call**, both ways: on the laptop in the app's own inbox (0700, a day), on the phone as file descriptors.
  - **`clients/android/EkatvaClient.kt`**: the phone side for any Kotlin or Java app, one file; `@ekatva/connect` is built on it, and so is **`clients/flutter/ekatva_connect`**, the same for Flutter.
- **Apps through ekatva, the phone's half.** Other Vayu apps on the phone reach their laptop halves through ekatva:
  - **AppBridgeService** (Android): an app binds to it and exchanges messages. Who the app is comes from Android (the message's sending uid → its package → its signing certificate), never from what it says. The first time, ekatva asks you (a notification, then a sheet: what the app wants, why, and how risky each part is), and **your answer is pinned to the package, the certificate and the app's id**: a re-signed copy, or another app under the same name, is refused. Every message is checked against the pin, not just the first.
  - A phone app reaches only the laptop app with its own id, and the laptop still checks its `app:<id>` grant. The laptop reaches an approved phone app (`apps.invoke`/`apps.emit` on the phone, behind the new `phone.apps` switch in Settings), with the same rules both ways: one shared hub (`AppHub` in the protocol: timeouts, kept events, rate limits, sizes).
  - Settings → **Apps through ekatva**: the apps you allowed (connected or not, who signed them), the ones you refused, Remove.
  - **`@ekatva/connect`** (`packages/connect`): the Expo module a phone app adds (`connectEkatva(manifest)`: status, `call`, `emit`, `on`, `onEvent`); it rebinds by itself when ekatva restarts, and says plainly why it can't reach the laptop (ekatva not installed, not open, not allowed yet…).
  - **`examples/echo-phone`**: the smallest phone app on ekatva, and `apps/mobile/scripts/demo/apps-e2e.sh`: on a headless emulator with a made-up laptop, the echo apps talk both ways after you allow it, a revoked grant stops the next call, and a re-signed copy is refused.
  - Closing the approval sheet (the shade, a stray tap) decides nothing: the request waits, its notification stays, and the sheet is back when you next come to ekatva. Only **Don't allow** refuses (a refusal is pinned, so a stray tap must never be one).
  - The demo scripts wait for what's on screen instead of fixed delays (a cold emulator is slow): the screen lock's prompt before typing the PIN, Chrome before copying the pairing link (a tap on the page copies it now), ekatva before tapping.
- **For this laptop's window**: `apps.watch` (the laptop's apps, live) and `apps.forget`. Darpaṇa has an Apps page.
- Risky actions on a phone with no fingerprint enrolled ask for the screen lock (they used to fail outright).
- **Apps through ekatva (the laptop's half).** Any Vayu app can now talk across ekatva's one encrypted link instead of building its own: a laptop app registers with the service over its local socket (`apps.register`) and answers the phone's **calls** (one answer, or an error in words: "nāda isn't running on the laptop", "didn't answer in 15 s") and **events** (fire and forget; `keep` holds one up to a day for an app that isn't running). A phone reaches an app only with `apps` and that app's own `app:<id>` grant, checked on the laptop for every call; every call is in the action log under the phone's name (unless the app's manifest marks the method `log: false`), with a rate limit per device and app, and bodies up to 1 MB. Apps seen once are remembered (`apps.json`), so you can grant one while it's off.
  - Clients: `clients/python/ekatva_app.py` (one file, the standard library only) and `@ekatva/app` (TypeScript); both reconnect and register again when the service restarts. The smallest example: `examples/echo/echo.py`.
  - `ekatva apps` lists the laptop's apps (and which phones may reach each) and the phone's; `ekatva apps call APP METHOD [JSON]` calls the phone's app. `ekatva grant PHONE +app:nada` adds one grant (and `-x` removes one) without replacing the rest.
  - The phone's half (phone apps through an Android service, approved once per app and pinned to its signing certificate), Darpaṇa's Apps page and nāda come next: `docs/plans/always-linked-and-the-hub.md`.
  - The website: Features, "Apps through ekatva".
- Tests: the daemon's hooks get 30 s (tmux-driven setups were flaky under the full parallel run).
- **Fixed: opening an agent on the phone said "not a pane".** A session's id is a tmux pane (`%6`), and Expo Router percent-decodes route params: `%15` became a control character, `%6` was mangled. The route carries `p6` now (`apps/mobile/src/ui/agents/route.ts`), turned back on the screen.
- **Fixed: starting an agent from the phone left a bare shell.** In a folder it hadn't seen, Claude asks "do you trust this folder?" (the cursor on **No, exit**); ekatva waited 20 s for the input box, then typed the first prompt and pressed Enter anyway, which answered No and quit Claude. Now the prompt goes in, in the background, only once the input box is there and nothing is being asked; while a question is up it waits (up to 10 minutes) for you; if the agent quits, nothing is typed.
- **Menus without numbers are questions on the phone** (Claude's folder trust: a cursor on one option, "Enter to confirm" below): their options show like any other question, and an answer moves the cursor there with the arrow keys and presses Enter. A menu the screen has moved past (still in the scrollback) isn't one.
- **Fixed: the phone could stay "connecting" for ever away from the laptop's Wi-Fi.** After a network drop, `cloudflared` kept running but lost Cloudflare for good (`readyConnections: 0`), and its quick tunnel's name stopped existing. The laptop only watched whether the program was alive, so it kept handing out that dead address: in the QR code, in its answers to "where are you?", in `ekatva status`. Now, while the tunnel is up, the laptop asks itself through it every minute (`GET /alive`, which the laptop answers): two misses in a row and it opens a new tunnel and posts the new address as usual. Before giving a phone the address, it checks first unless the tunnel answered in the last 30 s.
- The phone tries the tunnel **first** when you scan the code away from the laptop's network (it tried the laptop's Wi-Fi addresses first, waiting for each), and gives a tunnel up to **10 s** to open (it was 4 s, short for DNS, TLS and Cloudflare over mobile data); same-network addresses keep 4 s.
- **Fixed: the phone couldn't scan the laptop's QR code** ("Call to function 'EkatvaPhone.scanQr' has been rejected"). v0.1.0 turned on R8 for release builds and replaced the scanner's keep rules with ekatva's own, so R8 stripped ML Kit's barcode classes again (the same bug as in October). The rules are back beside ekatva's, and a test (`test/proguard.test.ts`) fails if they go missing. A native function's error now shows its cause, not Expo's "has been rejected" wrapper.
- **The laptop's notifications: one Filter button instead of a row of chips.** The row of app chips (a sideways scroll with many apps) is gone. **Filter**, at the top right, opens a sheet of the apps with their counts; while one is picked, a single pill under the title says which (tap it to show all again).
- **Volume and brightness flow like a liquid.** The capsules used to stutter: the level moved in 1% jumps through the JS thread as you dragged, the wave was one shape sliding on a loop, and late readings from the laptop (sent mid-drag) made the liquid jump back after you let go. Now it all runs on the UI thread (Reanimated): the finger moves the level directly; the surface is two waves of different lengths and speeds drawn every frame, so it rolls; a quick change sloshes and then calms, and a new reading springs there; the laptop's readings are ignored for 1.5 s after you let go; and the liquid is clipped by its own capsule shape instead of the view's rounded corners.
- **Jyoti is a flame now**, not a lamp: three layers with flying sparks, all vectors, so it's sharp at any size. Akhaṇḍa burns blue, Nandādīpa bright red, and Śānta is the same flame at dusk (its colour drained to lilacs, no sparks). On the phone's tile the flame is bigger than the tile (176 dp), running off its top right edge like a window onto a fire, with a fade under the words; the soft glow and coloured shadows are gone: the flame carries the light. One source, `apps/mobile/src/ui/jyoti-art.ts`: the full flame, a two-layer one for 18 px (the bar), and a one-colour glyph (kendra); `apps/mobile/scripts/jyoti-art.mjs` writes them as SVG files (`apps/mobile/assets/jyoti/`) for Darpaṇa, kendra and the bar. The old line-drawn diya and samai are gone.
- **Two ways to connect, and the phone always knows both.** On the same network the phone goes straight to the laptop (the beacon, as before). From anywhere else it goes through a secure tunnel (a free Cloudflare quick tunnel), which the laptop now keeps **up all the time while a phone is paired** and reopens by itself when it drops (`[tunnel] mode = "always"`, the default; `"on-demand"` is the old way).
- **The phone learns the tunnel on the same Wi-Fi, with no QR**: while linked, the laptop sends its route (`link.route` / `link.watch`: the tunnel's URL and state, its LAN addresses) and every change. Leaving the Wi-Fi, the phone comes back through the tunnel by itself; not hearing the laptop's beacon, it tries the tunnel before stale LAN addresses.
- **A paired laptop's QR code reconnects the phone** from any network: no emoji, no pairing again, and the new route is kept. A new phone still pairs with the four emoji. The window's button is **Connect a phone**.
- **The laptop posts each new tunnel URL to the pair's mailbox unasked**, so a phone away finds it without asking and waiting.
- **Fixed: finding the laptop through the mailbox never worked on ntfy.sh.** Messages were posted with `X-Cache: no`, so the server never kept them, and both sides *poll* (which only sees kept messages): the phone's "where are you?" and the laptop's answer were never seen. This was very likely why a phone on mobile data stayed "connecting".
- The window's Devices page shows **From anywhere** (open, opening, off: `cloudflared` isn't installed), and `ekatva status` says it too. The phone's Settings has a **Connection** section: how it's connected now, whether it's ready to come back from anywhere, and *Scan the laptop's code*.
- Tests no longer start a real `cloudflared` (`tunnelSpawner`); a daemon only keeps the tunnel up when asked (`keepTunnel`, the service sets it from the config).
- A plan for what comes next, `docs/plans/always-linked-and-the-hub.md`: the laptop keeps a secure tunnel up once a phone is paired (a stable address, a QR that attaches a phone to it, a link that survives changing networks), and ekatva becomes the hub every Vayu phone app (nāda, vāgdevī…) uses to reach the laptop.

## v0.1.1 -- 2026-11-18

- The website and README show the phone app too: Home, Agents, an agent's conversation and Files, shot with `apps/mobile/scripts/demo/shoot.sh` (the real app in a headless emulator, paired with a made-up laptop in a throwaway folder: made-up files, agents, song; nothing real is read or touched).
- **The phone app is built from source, signed with your own key**: `apps/mobile/scripts/build-apk.sh` builds a standalone APK and signs it with a key it makes on the first run in `~/.config/ekatva-release` (never in the repo; back it up). It updates a debug-signed install in place (a key rotation proof), so nobody pairs again. No APK is hosted: the app only works with a laptop running ekatva, and whoever runs that builds the app too.
- A test used a real phone number; it uses a made-up one now.
- The website and README show the laptop's window (Darpaṇa) in screenshots, with a made-up phone and people.

## v0.1.0 -- 2026-11-17

- The laptop's window has its own name: **Darpaṇa** (दर्पण, the mirror; it was ekatva-vyom), `kosha install darpana`; `ekatva window` opens `vyom darpana`.
- Permissions, all in one place (Settings, This phone, Permissions): every
  permission ekatva uses on the phone, needed ones first, with what each is
  for and whether Android granted it; "7 of 9 allowed" and one segment each;
  "Allow the rest" asks Android's dialogs all at once, then opens each of its
  settings pages in turn (the next one when you come back). Light and dark
  (granted once over USB) shows the command, ready to copy. Home reminds you
  while a needed one is missing.
- **Fixed: calls (and texts, notifications) reached the laptop only while the
  app was open.** With the screen off Android woke the phone only to hand over
  the call and slept again before the app told the laptop: a short wake lock
  now covers it. And a phone event went out once, fire-and-forget, so one
  sent while the background link was dead or reconnecting was lost: events now
  wait in an outbox, the link is checked at once (for a call or a text), and
  they're sent when it's back (a ring older than 45 s is stale and dropped;
  anything else is kept up to an hour).
- Settings, This phone: "Work with the screen off" asks Android to keep its
  battery saver off ekatva, so the phone's events get through while it sleeps.
- Laptop notifications on the phone keep their app's icon (Firefox's, not
  ekatva's) and their picture; each laptop app is its own group in the shade
  ("Mail, 3") instead of one pile; urgent ones get their own channel.
- The ekatva mark (the logo's laptop and phone) is the small icon of every
  ekatva notification, tinted brass, instead of the launcher icon Android
  drew as a white blob.
- Home has a bell: the laptop's notification history ("From the laptop"),
  by day, with app chips and each app's icon; a brass count shows what's new
  since you last looked. The laptop keeps the newest 300
  (`notifications.history`, the `notifications` grant).
- Phone notifications on the laptop keep their app's icon and the sender's
  picture (a contact's photo).
- The phone's notifications, calls and texts carry their kind, phone,
  contact, number and app (`x-ekatva-*` hints), so a notification server
  (akashvani) draws a call as a call.
- A phone's call events are handled in order: a ringing call reported twice
  (without the number, then with it) is one notification, not two.

- **Fixed: no incoming call reached the laptop.** The laptop refused every
  phone notification without a picture (the phone sent `picture: null`, the
  laptop expected text or nothing), and the phone's outbox retried the
  refused one forever, so calls queued behind it never went. Now null counts
  as none, a refused event is dropped instead of retried (only a lost
  connection retries), calls go to the front of the outbox, and the laptop
  logs a refused event (which field, why).
- **WhatsApp calls (voice and video) and other apps' calls reach the
  laptop**: ringing, as the same incoming-call card with the app's own Answer
  and Decline; going on, as the call on the bar ("WhatsApp · Suhani · 3m")
  and in the popup; Hang up ends it with the app's own button. The phone
  sent no ongoing notifications at all (music, downloads); now an app's call
  goes, marked `call`. A call-style notification (WhatsApp's video calls)
  says itself whether it rings or goes on, with its own Answer / Decline /
  Hang up: those are used, so a video call rings first. Its buttons are
  pressed with leave to open the app's call screen (Android 14 refused it
  from the background, so answering from the laptop did nothing).
  A video call says so (CallStyle's video flag, or its words): "video
  call" on the card, "WhatsApp video · Suhani · 3m" on the bar.
- **One card per call.** The phone's dialer's own notifications (the
  incoming call, "Missed call") aren't mirrored any more: ekatva shows calls
  itself, so one missed call made two or three cards. A missed call here has
  **Call back**; clearing the missed call on the phone clears it here, and
  dismissing it here clears it on the phone.
- **A call that rings out leaves a "Missed call" on the laptop.** The incoming
  call's notification closes when it stops ringing, and the phone only says
  the call ended, so one that rang for 8 seconds while you looked away left
  nothing behind. Now a call that rang and ended unanswered (not declined
  here) shows "Missed call: Aai", which stays until dismissed.
- **Fixed: calls, texts and notifications didn't reach the laptop with the
  phone's app in the background** (only once it was opened again). React
  Native pauses JS timers off screen unless a headless task runs: the link
  couldn't reconnect and the outbox waited. The link service now holds a
  headless task ("ekatvaStayLinked") while a laptop is paired: an incoming
  call notifies the laptop with the phone away (it reconnected in 10 s in the
  background, tested).
- **The call in progress on the bar**: `ekatva call --waybar` (Vayu shows it
  left of the bell: who, and for how long, "1h 20m"; ringing in yellow);
  `ekatva call` says it, `ekatva call hangup` ends it. A call dialled from the
  laptop shows at once.
- **Fixed: the call banner stayed after hanging up from the laptop.** The
  phone ended the call, but its "the call ended" event can arrive late or not
  at all (Android holds broadcasts back from an app in its background cache).
  Hanging up (or answering) through ekatva now updates the call at once.
- **Fixed: Lock from the phone did nothing, and said it worked.** It asked
  logind (`loginctl lock-session`), which nothing on Vayu answers. It now starts
  Vayu's locker (`vayu-lock`, through sway, so restarting ekatva can't unlock
  it), checks that the screen really locked, and says so when it didn't. The
  lid lock at the strongest level had the same bug and the same fix.
- **Fixed: Sleep did nothing while caffeine was on.** Its sleep block refused
  it. Now sleep always works: jyoti lets go for that one sleep and is lit
  again when the laptop wakes (the phone's confirm says so).
- **Caffeine is now Jyoti** (ज्योति, the flame), everywhere, with named
  levels: **Śānta** (शान्त, at rest), **Akhaṇḍa** (अखण्ड, the unbroken flame: no lock or sleep) and
  **Nandādīpa** (नन्दादीप, the lamp kept burning day and night: also with the
  lid closed). Each level has its lamp, a plain line drawing in its
  colour: the diya unlit (lilac-grey), the diya (blue), the samai (ember); on
  the phone's Home tile it's the focus, at 150 dp. `ekatva jyoti
  [shanta|akhanda|nandadipa]` (off, on, strong and high still work), the
  `jyoti.{get,watch,set}` routes (the wire keeps `off`/`on`/`high`), the
  `jyoti_set` MCP tool, `Status.jyoti`, the phone's Home tile and the docs. The
  state moves by itself (`caffeine.json` → `jyoti.json`, Vayu's
  `~/.local/state/jyoti/enabled`); old log entries still undo. Needs the phone
  app from this release.
- **The laptop's window is now a Vyom popup** ([ekatva-vyom](https://github.com/Theyashsawarkar/ekatva-vyom)):
  it opens at once (Vyom is already running) instead of starting Electron. Six
  places: Overview (the phone, jyoti, light and dark, the phone's clipboard,
  the last messages and calls), Messages, Calls, Files, Log and Devices.
  `ekatva window [PLACE]` opens it.
- **Removed the Electron window** (`apps/desktop`): the popup does everything it
  did. `ekatva window` without Vyom says how to install it. The launcher entry
  moved to `apps/daemon/ekatva.desktop`; the unused `packages/ui` mentions are
  gone from the docs.
- **Calls on the laptop**: an incoming call shows at the top of the window with
  Answer and Decline, a call in progress with its timer and Hang up
  (`admin.calls.watch`, from the call events the phone already sends), and the
  phone's call history (`calls.log`, logged on the phone when read; needs the
  call log permission, asked for with Calls).
- `admin.capabilities`: what each permission is and the presets, so every
  window reads them from the protocol.

- **Fixed: a blank screen when coming back to the app after a while.** Returning
  after more than 5 minutes locked the app, and the tab screens' redirect to
  the start screen and the start screen's redirect to the unlock screen fired
  again and again as screens regained focus: the JavaScript thread spun at
  100% (nothing drew, the link's heartbeat starved and the laptop dropped the
  phone). The lock is now a layer over the app (nothing navigates; you're back
  where you were after the fingerprint, and Back does nothing while it's up),
  and setup and the first unlock are guarded routes (`Stack.Protected`) instead
  of redirects inside screens.

- **A smaller app that starts sooner.** Pairing reads the laptop's QR code with
  Google's code scanner (Play services), so ekatva no longer asks for the camera
  and no longer ships CameraX, a barcode model or a document scanner; pasting
  the `ekatva://pair` link still works. Fonts are built in once and never
  loaded at runtime. Only English resources ship, no GIF or WebP decoder
  (Android decodes static WebP itself), builds are arm64 only, the phone uses
  the same TypeScript as the rest so tRPC is bundled once, Expo's own URL
  support replaces a polyfill, and the file picker and share sheet load only
  when used.
- **The laptop tells the phone what changed, instead of being asked.** Home and
  the Agents badge follow the laptop's push streams (`agents.watch`,
  `caffeine.watch`, `media.watch`, `root.watch`): one shared subscription each,
  held only while a screen showing it is in front, with a poll every 30 seconds
  as a safety net. A song that's simply playing no longer counts as a change.
  Unlocking reads only the end of the action log file. Agent conversations keep
  their blocks steady as old lines scroll away. The phone asks Android directly
  whether it may use all files; the link's 15-second check runs only in front;
  through the tunnel in the background it stops listening for beacons after 3
  minutes.
- **Smoother screens, compiled.** The React Compiler now optimises every screen
  (it skipped 23, including the Home grid, Files, the log and the toaster). The
  trackpad no longer re-renders on every finger move, sends only while a finger
  is down, and draws a native gradient instead of a pad-sized image. Files is a
  virtualised list of fixed-height rows, the phone's folders are read in one
  native call (`listDir`) and reload when you come back to the tab instead of
  every 15 seconds.

- **The record turns smoothly.** Holding and turning it to seek runs entirely on
  the UI thread (Reanimated): the turn, the rotation, the rim and the "+0:12 ·
  1:34" label (an animated text). Nothing re-renders while you turn, the record's
  animation is no longer rebuilt mid-turn (that was the stutter), and its cover
  is drawn once per song with a fixed source (that was the flicker).
- **The phone keeps less of the logs.** It no longer keeps a copy of the
  laptop's action log (thousands of entries, read on every connection): the Log
  tab reads it from the laptop, a page at a time, and the old copies are deleted.
  Its own log stays on disk for undo, with only the newest 200 entries in memory
  (older ones read from disk when asked for), and it's no longer decrypted and
  checked whole at every unlock (the Log tab checks it).
- **Fixed: "on battery" while plugged in.** With a charge limit the battery says
  "Not charging" with the charger in; the laptop now reports `plugged` (any
  online mains supply), and the phone says "plugged in".
- **The laptop's window opens at once, as a floating window.** It has a fixed
  Wayland app id (`ekatva`), so Vayu's sway floats it at 1040×720; it shows when
  its first frame is ready (no flash); closing hides it and `ekatva window`
  (Super+o) wakes it with a signal instead of starting Electron again; hidden
  for 30 minutes, it quits.

- **Lighter, smoother, kinder to the battery** (after a review of the whole app
  against Android and React Native practice):
  - **Home draws less and stops when you can't see it.** The caffeine glow, the
    lamp's wash and the lock screen's background are native gradients instead
    of full-size SVG bitmaps (about 4 MB off Home, 10 MB off the lock screen);
    only the caffeine level you see draws its art; the song's rim turns on the
    UI thread, so nothing re-renders every second while music plays; volume and
    brightness slide their liquid with a native transform. Every loop (steam,
    stars, waves, the record, the agents' spinners) stops when Home isn't in
    front, when the app isn't, or with Android's "remove animations", leaving a
    still frame.
  - **Less asking, less redrawing.** Polls run only while their screen is in
    focus and the app in front; screens asking the same thing share one request;
    an answer that's the same as the last changes nothing on screen; tabs you
    aren't on stop rendering. The terminal and an agent's conversation come again
    only when they change (`unless`, answered "unchanged"). The action log loads
    its newest 300 entries once, then shows new ones as they're written, checks
    its chain once and then only what's new (paging is a binary search, no longer
    quadratic), and scrolls a windowed list. Clipboard sync and the phone's
    light/dark mode no longer tick every 5 seconds.
  - **Files and covers.** Files move in 512 KiB pieces (they were 4 MiB, 30–40 MB
    of temporary strings each), read straight from the file and encoded in
    slices. Covers come scaled to 192 px, always as an image the laptop sends.
  - **Battery.** The phone pings the laptop every 15 s in front and 50 s in the
    background; asks the internet rendezvous at most every 2 minutes in front and
    20 in the background, never without a network or just after hearing the
    laptop on Wi-Fi; stops listening for beacons (and releases the multicast
    lock) while linked on the same Wi-Fi. The "Linked" notification tells the
    real state, and Android no longer revives it without the app.
  - **Fonts are built in** (first frame shows them), and **accessibility**:
    buttons, chips, toggles, the pager and the tabs are at least 48 dp, large
    display type stops growing at 1.4×, and muted text meets 4.5:1 contrast.

- **Fixed: the phone app ran out of memory and showed a gray screen, and the
  connection kept dropping.**
  - **One session, one link:** when Android rebuilt the app's screen (coming
    back from another app), unlocking again opened a second session with a
    second link from the same phone; the two kept replacing each other at the
    laptop (362 times in a few hours) and memory grew until the app crashed.
    There is now one session and one link per app, whatever the screens do.
  - **No more cover flood:** the song's cover went whole (a base64 image of up
    to 340 KB) with every media poll, every 2 seconds. Each player now carries
    a short `artId`; the phone fetches the cover once per song (`media.art`)
    and keeps the last few.
  - **Dead connections are found quickly, on both sides:** while the app is in
    front the laptop must answer every 15 seconds or the phone reconnects; the
    laptop checks every phone every 10 seconds and drops one silent for 30
    (out of range, Wi-Fi gone), freeing its socket at once. Retries come every
    few seconds in front and gently in the background; coming back to the app
    or joining a network reconnects at once.
  - **Calm screens:** polling pauses in the background, never stacks requests,
    gives up on ones that don't answer and keeps the last values; a drop that
    heals within 2.5 seconds doesn't flash "Connecting…".
  - **Never a blank screen:** if a screen fails, the app says so and offers
    "Try again"; while fonts load it shows the app's background, never gray.
  - **The laptop's window** reconnects to the ekatva service by itself when the
    service restarts ("Reconnecting to ekatva…" instead of an error), and
    closing or reloading it no longer leaves a socket open.
- **A smaller app:** release builds shrink the code and resources (R8), keep
  native libraries compressed in the APK, and no longer ship the
  `@expo/vector-icons` fonts (fifteen icon fonts, ~4.5 MB, for two screens
  that now use ekatva's own icons).

- **Fixed: the phone kept flashing "replaced by a new connection"** and
  reconnecting every second. Two copies of the phone's link were running (a
  second unlock, or a double tap on the fingerprint, opened a second session
  without stopping the first), and each new connection pushed the other one
  out. The app now keeps one session and one unlock at a time; a link that is
  replaced by another from the same phone waits half a minute instead of
  fighting back every second; and the laptop says "unpaired" when that's why
  it closed a connection (it said "replaced").

- **Light and dark, on both devices** (`appearance`, `phone.appearance`). The
  laptop's mode is varna's on Vayu (switched with `theme-toggle.sh`, so the bar,
  GTK and apps all follow) or GTK's color-scheme elsewhere; switching it is
  undoable from the action log. From the laptop: the window's Caffeine tab has a
  Light and dark section for this laptop and the phone (`Space l l` / `Space l p`
  flip them), and the CLI has `ekatva appearance [light|dark|toggle]` and
  `ekatva phone appearance [light|dark]`.
  - **On the phone, a lamp**: a new Appearance tile on Home, above Trackpad and
    Terminal. Tap it to switch the laptop and this phone between light and
    dark: the lamp lights the tile for light and goes out for dark. Two chips
    choose which follow a tap and show each one's mode, so they can differ;
    the choice is remembered. The laptop can switch the phone too
    (`phone.appearance`, off until you allow it in the phone's Settings).
  - Android keeps its dark mode from apps: switching it needs a permission
    granted once over USB (`adb shell pm grant
    io.github.theyashsawarkar.ekatva android.permission.WRITE_SECURE_SETTINGS`);
    without it the tile says so. It survives updates, not a reinstall.
  - When the laptop hasn't allowed the phone to switch it (`appearance` is off
    until granted), the lamp says so in amber, with a lock on the laptop's
    chip, instead of "…"; it shows the phone's mode meanwhile.

- **The song tile is a record**: the title, a vinyl peeking in from the
  corner with the cover as its label, turning while it plays, its rim the
  progress. **Hold the record, then turn it, to seek** (one turn is 30 seconds):
  a hold of a third of a second grabs it with a buzz, the record lifts, and the
  time shows as "+0:12 · 1:34" while you turn, ticking every 5 seconds. The
  song pauses while you hold it (the time and the rim show where you'll land)
  and plays on from there when you let go; the record keeps the angle you left
  it at instead of snapping back. A plain
  slide over the record changes the song like anywhere on the tile. With a
  screen reader: the title adjusts to the next or previous song, the record by
  10 seconds. **Swipe the tile** for the next song (left) or the previous
  one (right): the whole tile follows your finger with the song you're going to
  already sliding in beside it, and settles on a spring; past either end of the
  queue it only stretches. The laptop learns the songs either side from MPD,
  which nāda plays through (`Player.prev` / `next`, `services/mpd.ts`).
- **Volume and brightness are liquid gauges**: tinted glass filled to the level,
  its surface a slow wave with a glowing brass line, instead of a flat white fill.
- **The caffeine tile, polished** (the same tile and swipe): light from above
  and a vignette, the level's colour glowing behind a watermark cup whose
  stroke fades downward and whose steam rises (a moon and faint, twinkling
  stars for Off), a fine edge brighter where the light falls, the icon in a
  small chip, and a pill pager that follows your finger.
- **Strong caffeine is the same cup as On**, only in ember, on the phone, in the
  laptop's window and on Vayu's waybar: the colour says the level.
- **One mark everywhere: a laptop with a phone in front of it**, in brass and
  steel. The app's own screens (lock, setup, the battery tile) showed two rings,
  the README and the website's logo too; now they match the app icon and
  favicon. The phone cuts a clean gap out of the laptop instead of being
  painted over it. The app icon, splash and favicon take the lacquer colours.
- **Fixed: caffeine On's blue wash stopped short of the tile's right edge**
  (it was measured inside the panel's padding).
- **Taller control tiles** (188): the volume and brightness capsules read as
  capsules, not ovals.
- **Home, refined.** Volume and brightness are capsules; brightness stops at
  10% (at 0 the laptop refused it with an error). What's playing has
  play/pause inside a ring that fills as the track plays, skipping 10 seconds
  back or forward with the buttons beside it. Trackpad and Terminal are wide tiles on the
  control grid, Clipboard, Send, Lock and Sleep square ones.
- **Errors read as one sentence**, on every screen: no more zod's JSON, stacks
  or "TRPCClientError:" (`errorText` on the phone; the laptop's API now says
  "percent must be at least 1" itself). A link that drops says the laptop
  didn't answer.
- **Caffeine's colours match everywhere**: On blue, Strong ember, on the phone,
  in the laptop's window (its top bar says Off / On / Strong) and on Vayu's
  waybar capsule, which now tells Strong apart: the daemon writes the level
  into Vayu's caffeine state file.

- **The phone app, redesigned: lacquer and brass.** A warm near-black with
  brass for where you are, and one meaning per colour (sage working, amber an
  agent asks, rose root, steel the connection, blue caffeine On, ember
  Strong). Its own type (Bricolage Grotesque, Onest, Tiro Devanagari
  Sanskrit, JetBrains Mono; bundled, OFL) and its own line icons. Four tabs in
  a floating bar, icons only: Home, Agents, Files, Settings.
  - **Home is a control centre**: the laptop's battery, CPU and temperature;
    what's playing; caffeine as a tile you swipe between Off, On and Strong;
    volume and brightness as tall sliders you drag; Trackpad, Terminal,
    Clipboard, Send, Lock and Sleep. A root request or an agent's question
    sits on top and opens exactly that.
  - **Agents** groups sessions as Asks you (answer right in the list),
    Working, Finished and Idle; a session reads as a conversation.
  - Clipboard, Send, root requests and their history open as sheets over
    the screen you were on; the lock and the ring screens are new too.
- **The terminal opens your own tmux** (`terminal.sessions`,
  `terminal.newSession`, `terminal.action`): it attaches to the laptop's
  tmux server, on the session you used last, instead of a separate `ekatva`
  session; switch sessions and windows, start new ones. The phone never
  resizes your windows (the text shrinks to fit, then scrolls sideways);
  `terminal.resize` is gone. The keys are one dock: esc, tab, ctrl, alt,
  ^C, the arrows and a tray with symbols, more keys and tmux's prefix,
  split and scroll; Return sits in the field.
- **Fixed: the daemon could crash at start** (`ENOENT … devices.json.tmp`)
  when two device updates were saved at once. Saves now go one at a time.

- **Agents: the right status, and a session you can read on a phone.**
  - **Fixed: a working agent showed as idle** (or done). Today's Claude Code
    no longer prints "esc to interrupt"; ekatva now reads its spinner line
    (`✶ Transfiguring… (16s · …)`), and an agent waiting for its
    background agents counts as working too. Those background agents show
    under it (`security-reviewer · Reading the tests`).
  - **A session reads as a conversation** (`agents.transcript`): your
    messages as bubbles, its answers as text with the terminal's line wraps
    undone and its lists kept, each tool a row you tap to see its output,
    and what it's doing now at the bottom. The input box and footer are
    left out. **Terminal** still shows the real screen, unwrapped (scroll
    sideways).
  - The list: a card per session with its state in colour (teal working,
    gold asking, violet your turn), what it's doing on one line, and its
    background agents. Reply and stop sit together under the conversation;
    the view follows new output unless you've scrolled up to read.

- **No more app password: your fingerprint opens ekatva** (or, when the
  fingerprint won't do, your phone's own screen lock, in Android's prompt).
  The phone's keys are sealed by a new keystore key (`VaultKey.kt`) that
  never leaves the phone's secure hardware and opens only right after that
  check. Adding a fingerprint no longer locks ekatva out. A vault made with
  an app password asks for it one last time, then moves to the new key. It
  used to ask for the fingerprint, the password and the fingerprint again.
  If the keys are ever lost (the screen lock removed, the phone wiped), the
  unlock screen says so: start over and pair again.
- **Risky actions on the phone need the fingerprint itself** (no screen
  lock instead). **Root on the laptop needs the laptop's password**, typed
  on the phone and checked by sudo there; the phone's fingerprint is no
  longer asked for it.
- **Root requests reach the phone**: when dvarapala or pramana asks for
  root, every phone allowed to answer gets a notification (it opens
  ekatva), gone once the request is answered or expires. The laptop's
  window and the phone ask at once; the first answer counts.
- **A new unlock and set-up screen**: the logo, a big fingerprint button
  that asks at once, and the Īśa Upaniṣad verse below.
- **The Trackpad's text box grows** with what you type (up to about six
  lines, then it scrolls), so you see all of it, not just its end.

- **Fixed: the keyboard covered what you type on the phone** (the
  Trackpad's text box, Send, replies). Android draws apps edge to edge now
  and no longer shrinks them for the keyboard; every screen lifts its
  content above it instead.

- **KDE Connect's features, with buttons that work both ways** (Guides →
  Replacing KDE Connect).
  - **Find my phone rings until you stop it**: full volume, through silent
    and vibrate, and through Do Not Disturb once you allow it (Settings →
    Phone features). Stop it from the notification's button, the big
    Stop button over the app (no unlock needed), or the laptop
    (`Space p r` again, or the button). The volume and Do Not Disturb go
    back to what they were. It used to ring for 20 seconds at whatever
    volume the phone had.
  - **Calls and messages from the laptop's window** (Phone tab): dial,
    answer, hang up; read conversations and send texts. A ringing call
    shows on the laptop with Answer and Reject, a new message with Reply.
  - **Notifications both ways.** The phone's show on the laptop with their
    buttons (a Reply button asks for the text on the laptop); dismissing one
    on the laptop dismisses it on the phone, and one gone on the phone goes
    from the laptop. The laptop's own notifications show on the phone
    (capability `notifications`); swipe one away there and it's gone here.
    Works with any notification server (mako, dunst, swaync…).
  - **The phone as trackpad and keyboard** (Home → Trackpad; capability
    `input`): one finger moves, tap clicks, two fingers scroll or right
    click; text and keys (Esc, Tab, arrows, Super, shortcuts) through
    ydotool and wtype. Typed text is logged only as its length.
    Scrolling goes the way the laptop's own touchpad does (natural or not,
    read from sway). A two-finger tap gets a little more time and room than
    a one-finger tap, since two fingers land and lift a moment apart. A
    clean two-finger tap (fingers that never move) right-clicks: fingers
    are counted as they land, not only when they move.
  - **Send files and links**, new capabilities `share` and `phone.share`:
    *Share → ekatva* from any phone app or Home → Send to laptop; Send a
    file / Open there in the laptop's window. Files land in Downloads (or
    the phone's Download/ekatva) under a safe, new name, never overwriting
    or leaving that folder; links open in the browser; other text goes on
    the clipboard.
  - New keys in the window: `Space p a` / `Space p h` answer / hang up,
    `c` and `Space p c` call, `m` and `Space a m` text, `Space a f` send a
    file, `Space o l` open a link on the phone, `M` / `F` messages / files.

- **Fixed: the phone's permission switches never turned on** (Settings →
  Phone features), even after Android granted calls, messages or
  notification access. The React Compiler kept the first reading of what
  Android allows, so the screen never saw a change. The same bug kept the
  "what the laptop may do" switches and the laptop's name on Home and Log
  from updating; they now follow the paired laptop live (`useLaptop`).
- **Start over** from the unlock screen, when the phone's keys can't be
  opened any more: it wipes the phone's ekatva (its key, paired laptops,
  action log, undo store) after you confirm, and you set it up and pair
  again. Nothing on the laptop is lost.

- **On the same network, the phone finds the laptop by itself, with no
  internet** (Start → Pairing → On the same network).
  - The laptop broadcasts an encrypted **beacon** (UDP 47101, 38 bytes, one
    per paired phone) every 3 s while a phone isn't connected directly. Only
    that phone can open it; it names nothing, and a fresh nonce makes every
    one look different. The phone connects to wherever it came from. This
    works on the phone's own hotspot, where the laptop's address changes
    every time and the phone used to need mobile data to find it.
  - Connected through the tunnel, the phone moves to the direct link as soon
    as it hears the beacon.
  - **Removed:** the mDNS announcement, which told everyone on the network the
    laptop's name and part of its key. `advertise` now turns the beacon on
    and off.
  - The phone is no longer offered container and VPN addresses (`docker0`,
    `br-…`), each of which cost it a timeout.
  - **The firewall is checked.** When ufw or firewalld blocks port 47100, the
    journal, `ekatva status` and the window say so, with the command that
    lets local networks (only) in.
  - **Fixed:** a client on the network could send a `CF-Connecting-IP` header
    to pose as a tunnel connection and dodge the limit on failed handshakes.
    Those headers are now believed only from this laptop (the tunnel).
  - `ekatva status` and the window's header say how each phone is connected:
    direct or away, encrypted either way.

- **The desktop window's keys are vim-like, with `Space` as the leader**,
  grouped like every Vayu tool (Reference → The window's keys).
  - Normal and Insert mode, shown in a pill at the top. A text field is
    Insert mode, and `Esc` leaves it. A checkbox no longer leaves every key
    dead after you click it.
    On the pairing screen, `Enter` pairs even while the "It may do"
    drop-down has focus (its arrows still pick an option).
  - After `Space` (or `g`) a strip shows what can follow (which-key).
    `Space Space` opens a palette of every key, and `?` shows the tab's keys.
  - Counts work (`5j`). `gg` / `G` jump to the top / bottom (a single `g`
    used to). `H` / `L` switch tabs (`1`-`4` still do).
  - **Moved:** `p` pair → `Space a p`; `o` / `i` / `h` caffeine →
    `Space c o` / `c i` / `c h`; `r` ring the phone → `Space p r`. These
    worked from every tab, so a stray `r` rang the phone. `r` reloads now.
  - New keys for what was mouse-only:
    - Phones: `h` / `l` move between the list and its permissions, `Enter`
      or `Space m g` toggles one, `Space d d` unpairs.
    - Phone: `Space p l` locks it, `Space p k` keeps its screen on, `i`
      types clipboard text and `Space y c` sends it, and `j` / `k`, `l` and
      `h` browse its files.
    - Caffeine: `j` / `k` and `Enter` pick a level.
  - Unpairing and undoing ask with `y` only (any other key says no), in the
    window instead of a browser dialog.
  - The key engine (`keymap.ts`) has tests, including that every key is
    annotated for Vayu's keybinding search.
  - A moved key (`p`, `o`, `i`, `h` where nothing else binds it) says where
    it went (`p moved: pairing a phone is Space a p now`) for this release.
  - Fix (before release): `j` or `G` on an empty Log or file list left no row
    selectable until `k`; clicking a caffeine level now also selects it, so
    `Enter` sets the level you clicked.

- Every corner is rounded: the desktop window's rows and entries.
- A logo and a shloka at the top of the README and the website: every Vayu tool has them now.
- Fix: the phone's native module (`apps/mobile/modules/ekatva-phone/android`:
  the Kotlin code, its manifest, build.gradle, the device-admin policy) was
  never in the repository: a root `.gitignore` rule `android/` matched it.
  Only the generated `apps/mobile/android/` and the module's `build/` are
  ignored now, so a fresh clone can build the app.

- Fix: "Lock from the laptop" could never be turned on. The phone opened
  Android's device-admin page as a new task, which Android refuses (it
  closed at once). System pages now open on top of the app's screen.

- Fix: the phone's Settings showed its features (calls, messages,
  notifications, lock, all files) as off after you allowed them on
  Android's own pages. The switches now read the state again when the app
  comes back and every 2 s while on screen; "Stay linked in the background"
  shows whether notifications are really allowed (it always said on).
- The phone logs its link's state changes and rendezvous attempts to
  logcat (`[ekatva link]`), never keys or tokens.

- Fix: finding each other from elsewhere could stop for good. An ntfy
  request that never answered froze the laptop's mailbox check (and the
  phone's "where are you?"); every request now gives up after 15 s, and the
  daemon logs when the rendezvous is unreachable and when it's back.

- `ekatva mcp`: an MCP server for AI agents (Claude Code and any MCP
  client). Status, ring, lock, SMS, calls, the phone's clipboard and files,
  caffeine, the log. `sms_send` and `call_dial` ask you in an Allow/Decline
  dialog first; what other people wrote comes back in `<untrusted>` blocks.
  The log names the agent (`yash via claude`, from `EKATVA_AGENT`).

- The desktop window is the place to pair: its QR code goes through the
  tunnel (any network) and shows the tunnel URL; clicking the "wants to
  pair" notification opens the window on the request (`ekatva window pair`,
  which also works when the window is already open). A launcher entry
  (`apps/desktop/ekatva.desktop`). Opening the window from the daemon can no
  longer stop the daemon when the window isn't built.

- Pairing: `ekatva pair` waits 20 s past the code's expiry, so a phone that
  got in at the last moment can still be confirmed (it used to quit and leave
  the phone waiting with nowhere to answer). With `--window` a Pair/Refuse
  dialog (zenity) shows the emoji as soon as the phone asks; the terminal
  prompt works too, and the first answer wins. The pairing notification says
  where to answer.

- `ekatva pair` now always goes through a tunnel (cloudflared by default),
  so the phone pairs from mobile data or another Wi-Fi; `--lan` keeps it to
  the local network. `--away` is gone (it is the default).

- Pairing screen on the phone: the camera fills the screen with a square
  viewfinder in the middle; "Connecting…" while it pairs. A failed attempt
  now stops and says why with a "Scan again" button, instead of rescanning
  the same code and flashing an error. When the laptop can't be reached
  the error says so (and asks whether the phone is on the same Wi-Fi).

- `ekatva pair --window` shows the QR as a sharp image in a window
  (`qrencode` + `swayimg`) for terminals whose fonts blur the block QR.
  The image is 0600 in the runtime dir and is removed when pairing ends.

- Fix: the QR scanner did nothing in release builds. R8 stripped ML Kit's
  barcode classes (`Failed to initialize BarcodeAnalyzer`); keep rules
  for ML Kit now go in through `expo-build-properties`.

- Media from the phone: what the laptop is playing (any MPRIS player:
  nāda, drishya, browsers), with its cover and position; play, pause,
  skip, seek; the volume and mute (PipeWire) and the screen's brightness.
  A card on the phone's home screen. Each change is logged; pause/play,
  seek, volume and brightness undo to what they were. Brightness never
  goes below 1%. Needs the `media` capability.

- The phone's native side (`apps/mobile/modules/ekatva-phone`, Kotlin, an
  Expo module): lock the phone from the laptop (device admin, force-lock
  only), place, answer and end calls, see incoming ones with the contact's
  name, read and send SMS and see new ones, mirror notifications (a
  notification listener), ring as an alarm (sounds on silent), all-files
  access, and a foreground service that keeps the link up in the
  background. Each asks for its permission once, from Settings → Phone
  features; the phone's calls, messages and notifications go to the laptop
  only if the laptop may receive them.

- From anywhere: when the phone can't reach the laptop where it last was,
  it asks the pair's private mailbox on ntfy ("where are you?"); the
  laptop starts a tunnel (cloudflared quick tunnel by default, ngrok, or
  Tailscale's address) and answers with its URL and addresses; the phone
  saves them and connects. The topic and the key come from the two
  devices' static keys, so the server sees a random topic and ciphertext;
  messages older than 10 minutes are refused. The tunnel stops after 10
  idle minutes. `ekatva pair --away` puts a tunnel URL in the QR code.
  `[tunnel] kind / server / idle_minutes` in config.toml.

- Root approvals from the phone. anumati (from v1.3.0) hands its request
  to the daemon over `ekatva-root.sock` (0600, in your runtime directory);
  phones with the "root" capability (off by default) see it live, exactly
  as the window shows it, choose which commands to run, confirm with the
  fingerprint and type the sudo password, which goes end to end into
  anumati's window: the same sudo check and runner as typing it there. A
  wrong password comes back to the phone; answering on either side clears
  it on both. ekatva never runs anything as root, and the password is
  redacted from both logs.

- `@ekatva/desktop`, the laptop's window (Electron 44, React), a client of
  the daemon: the main process relays a MessagePort to the daemon's local
  socket, so the renderer stays sandboxed (no Node, a strict CSP) and
  speaks tRPC with full types.
  - Phones: paired phones, live; what each may do on the laptop, per
    capability with its risk, presets; unpair.
  - Pairing: the QR code with its countdown; a phone's request with its
    four emoji, confirmed with Enter or refused with x.
  - Log: this laptop's and each phone's (the copy kept here), the chain's
    state, undo.
  - Caffeine: off / on / high, for a while or until turned off.
  - Phone: its battery and network, ring, lock, keep its screen on, send
    to its clipboard, browse its files.
  - Keys everywhere (1–4, j/k, g/G, p, Enter, x, u, o/i/h, r, ?), annotated
    for Vayu's keybinding search.
  - `ekatva window [TAB]` opens it, without a GTK 4 preload inherited from
    the session (it crashes Electron's GTK 3 at start).
  - Electron 44.9.3, not 45.0.0.
- Errors sent to the other device no longer include stack traces.
- The daemon says why it closed a connection (stopped, unpaired, replaced).

- The phone app's screens (Expo Router, rose-pine), bundled for Android:
  - first run sets the app password (with a strength meter) and binds the
    vault to the fingerprint; the password opens it once per start, the
    fingerprint after 5 minutes in the background; risky actions (delete,
    undo, sleep, granting a high-risk capability, forgetting the laptop)
    ask for the fingerprint again.
  - Home: what needs you first (agents' questions, with their options),
    the laptop's battery, CPU and waiting agents, caffeine off / on /
    high, lock and sleep.
  - Agents: every session with its state; a session's live output, its
    question, a reply box, interrupt; start a new session in a project
    with a first prompt.
  - Files: browse the laptop, preview text and images, download to the
    phone, upload from it (in chunks), new folders, rename, delete.
  - Log: the laptop's (from the copy kept on the phone, so it reads
    offline) and the phone's, with the chain's state and undo.
  - Settings: what the laptop may do on the phone, pairing, forgetting,
    all-files access, lock, changing the password.
  - Pairing: the camera reads the QR code, then the four emoji.
  - The icon; Android backups off, so the vault and logs never leave the phone.

- `@ekatva/mobile`, the phone's core (the UI comes next), tested end to end
  against a real daemon:
  - the vault: this phone's identity and log key, encrypted with a key
    derived from the app password (scrypt) and kept in Android's keystore
    behind the fingerprint, so opening the app needs both; weak and
    common passwords refused.
  - the link: pairing from the QR code (LAN addresses, then the tunnel),
    the four emoji, reconnecting with backoff, and stopping (with a clear
    message) when the laptop has unpaired the phone.
  - the phone's API for the laptop, under the phone's own grants: status,
    ring, keep awake, clipboard, files (inside the shared folders, every
    change undoable); calls, SMS and locking say they need the native
    modules until those exist.
  - the phone's action log, and its verified copy of the laptop's,
    encrypted at rest line by line.
- The mirror of the other device's log now takes entries that arrive
  together in order (it refused all but the first).
- A socket over the link no longer throws when the link drops mid-send.

- The website and documentation (Astro Starlight, GitHub Pages): what it
  is, install, pairing, every feature, the security model, cryptography and
  threats, adding a capability, development, replacing KDE Connect, the CLI,
  configuration and the protocol.
- CI: lint, build, typecheck and tests on every push, and a secret scan
  (gitleaks); Dependabot.
- The monorepo: Turborepo, pnpm workspaces, TypeScript, Biome.
- `@ekatva/link`: Noise_XX_25519_ChaChaPoly_BLAKE2b on the audited
  pure-JS @noble libraries (the same code in Node, Electron and React
  Native), tested byte for byte against an independent implementation;
  the encrypted channel (the phone checks the laptop's key, the laptop
  decides who gets in), ports with fragmentation up to 16 MB, keepalive,
  and closing for good on any frame that fails to decrypt; the QR payload
  with one-time pairing tokens (single use, 2 minutes); the four emoji
  from the handshake hash.
- `@ekatva/protocol`: the capabilities (off until granted, presets); one
  procedure builder that checks the caller's grants and records the call;
  tRPC both ways over the channel (a portable server speaking tRPC v11's
  WebSocket protocol, so the phone can serve too, tested with tRPC's own
  client); the laptop's API (status, agents, caffeine off/on/high, power,
  clipboard, files, the action log, root approvals, the phone's events)
  and the phone's (status, lock, ring, keep awake, calls, SMS, clipboard,
  files, the action log).
- The action log: a hash chain per device, mirrored on the other (a
  rewrite or a stranger's entry is refused), secrets and file contents
  redacted, and undo: entries carry how to reverse them, an undo is itself
  logged and undoable, and undoing needs the capability the action did.
- `@ekatva/daemon`, the laptop side, and the `ekatva` command:
  - the link: phones connect over WebSocket (frames capped at the Noise
    limit), are let in by key or by a one-time pairing code you confirm on
    the laptop after comparing emoji; repeated failed handshakes from an
    address shut it out for 10 minutes; grants are read on every call, so
    revoking one, or unpairing, takes effect at once.
  - files: inside the shared folders only (symlinks resolved), private
    places (~/.ssh, keyrings, cloud credentials…) only with their own
    grant, ekatva's own state never; every delete, overwrite, move or copy
    over something keeps what it replaced in the undo store (30 days /
    5 GB) and is undoable, and undoable again.
  - caffeine off / on / high: a logind inhibitor, plus Vayu's swayidle and
    toggle state; "high" also holds the lid switch, locks when the lid
    closes, and drops to "on" when the battery runs low.
  - agents: Claude Code (and Codex, Aider, Gemini) sessions in tmux, read
    from their screens: working, waiting with the exact question and
    options, done; answers only land on the question they answered;
    replies by bracketed paste; new sessions in your projects.
  - the action log on disk (append-only, synced, 0600), checked at start;
    each phone's log mirrored and verified as it grows, with an alert on
    any mismatch.
  - the local socket (0600) for the desktop window and the CLI: pairing,
    devices, grants, the logs, asking the phone; `ekatva pair` shows the
    QR in the terminal; `status --waybar`; a systemd user unit.
- The repository: README with the design (pairing by QR with a one-time
  token and emoji check, Noise end-to-end encryption, LAN and tunnel,
  capabilities), the security model and the roadmap.
