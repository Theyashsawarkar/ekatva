---
title: "Agents"
description: "Your Claude Code sessions, from the phone: see them, answer them, start them."
---

ekatva finds AI agent sessions in tmux (Claude Code, Codex, Aider, Gemini) and
reads each one's state from its screen:

| State | What you see |
|---|---|
| **working** | It's running (its status line says "esc to interrupt"), with what it's doing. |
| **waiting** | It's asking: the question and its options, exactly as on screen (numbered ones, and menus without numbers like "do you trust this folder?", answered by moving the cursor). |
| **done** | It finished its turn and is waiting for you (Claude's Stop hook marked it). |
| **idle** | Nothing happening. |

From the phone you can **answer** an option, **reply** with text (typed or
dictated), **interrupt** it (Esc), read its recent **output**, and **start a
new session** in any of your projects with a first prompt.

## The whole conversation

A Claude Code session shows its real history, from Claude's own transcript:
everything since it started, live, with older messages as you scroll up. Runs
of tools fold into one line; open one to see what it ran and all of its
output. Other agents are read from their screen.

- **Names** are Claude's own. Tap the name to rename the session (Claude's
  `/rename`: it changes on the laptop too).
- **While it works**, a message waits its turn in Claude's queue, shown above
  the message box. **Send now** has Claude take it at once (its ctrl+x ctrl+s);
  holding Send does both.
- A message isn't typed over a question, or over words left unsent in Claude's
  box on the laptop: the phone says so instead.

## Answers land where you meant

Each question has a hash. An answer carries the hash of the question you saw;
the daemon re-reads the screen and sends the key only if the same question is
still there. A late tap can't answer the next question by accident.

## Projects

New sessions start only in your projects: those Claude knows (`~/.claude.json`),
those open in tmux, and git repositories in `~/personal`, `~/codes`, `~/work`,
`~/projects`, `~/src` (configurable). Each runs in its own tmux session, with
a shell underneath so it stays when the agent exits.

The first prompt is typed only once the agent's input box is there. If it
asks something first (Claude asks whether to trust a folder it hasn't seen),
the session opens on the phone with that question; answer it there and the
prompt goes in after. If you say no, nothing is typed into the shell it
leaves.

```sh
ekatva agents
```

## Merging a pull request

When an agent asks [sangam](https://github.com/Theyashsawarkar/sangam) to
merge a pull request, the request opens on your phone as a sheet from the
bottom, as well as sangam's popup on the laptop; the first answer wins. It
shows only what decides it: the PR, which branch goes into which, the latest
commit, every check with its state (a failed one opens its log), the review
and conflicts. Answer with **Deny**, **Merge** (as the agent asked) or
**Squash merge** instead; every yes (a merge, a comment, a review) asks for
your fingerprint, and the sheet goes at once. The first answer, here or on the
laptop, is the one that counts: a later one is told it came too late, and past
its 10 minutes the request expires on both. When the PR isn't ready (a check failed, a review is missing), the
merge buttons rest and say why. It needs the `agents` permission.

## How it stays live

While a phone (or the laptop's window) watches the list, tmux says when it
changes instead of being asked every 1.5 s: ekatva keeps a tmux control
client in a small session of its own, **`ekatva-watch`**, and subscribes
to the panes that run an agent (their title, folder, window, Claude's
waiting mark, and when their window last printed something). tmux checks
that once a second and writes only when it changed; Claude's own records
(its sessions and transcripts) are watched as files. Changes are looked at
together, at most once a second; nothing runs while nothing changes.

`ekatva-watch` runs only `sleep`, is left out of every list ekatva shows,
and tmux removes it as soon as nobody watches (it may show for that time
in tmux's own session list). It never starts a tmux server: with none
running it waits for one to appear. Nothing in your tmux config changes.
With a tmux too old for control-mode subscriptions (before 3.2), the list
is looked at every 1.5 s, as before.
