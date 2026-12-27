---
title: "Terminal"
description: "The laptop's tmux on the phone: every session and window, and its whole history."
---

The phone's terminal is the laptop's own tmux. It opens on the session you
used last, after your fingerprint (it's a shell on your laptop). Change the
session from the chip at the top, and the window from the chips under it.
Hold a window's chip to close it. The keys a phone keyboard lacks are in the
dock under the screen: esc, tab, ctrl, alt, ^C, arrows, tmux's own prefix,
split and scroll (tmux's copy mode).

## Reading back

The screen arrives with the 300 lines above it, and scrolling up reads
further back: each time you near the top, the phone asks for the 1,000 lines
before what it has, all the way to the first line tmux kept (your
`history-limit`). "Reading back…" shows while a page is on its way, and "The
start of this window's history" when there's nothing older.

What you're reading stays put while new output comes in below it, and while
older pages arrive above it. Scroll back to the bottom and the screen follows
the window again, with only its 300 lines.

The lines read back stay on the phone only while you're reading them; nothing
of the terminal is kept.
