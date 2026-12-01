# Security

ekatva can type on your laptop, read your screen and, when you allow it,
run root commands. Please treat any weakness as serious.

## Reporting

Report vulnerabilities privately through GitHub's
[security advisories](https://github.com/Theyashsawarkar/ekatva/security/advisories/new),
not in public issues. You'll get an answer within a week.

## The rules the code keeps

- Nothing reaches a capability without a completed Noise handshake from a
  paired key; the laptop checks the phone's grants on every call.
- Pairing tokens are single-use and expire after two minutes; pairing needs
  the emoji confirmed on the laptop.
- Private keys stay in the Android keystore and the desktop keyring.
- A password typed on the phone for a root prompt goes only to that prompt;
  it is never logged, stored or kept in memory longer than the request.
- Root commands still go through dvarapala or polkit, which show exactly what
  will run.
- Agent answers are sent only after the daemon checks the pane still shows
  the question that was answered.
- On the phone, what acts as you asks for the fingerprint first (the screen
  lock when no fingerprint is enrolled): approving an agent's commands (as
  root or as you), a merge, comment or review, Lock, Sleep, Restart, Power
  off, and forgetting the laptop. A phone with no screen lock at all has
  nothing to ask with, so these go ahead there: keep a screen lock on the
  phone you pair.
- The laptop's audit log writes every read of what can change (the
  clipboard, messages, calls, files). Only reads a screen repeats while it's
  open (the root requests' history, an agent's chat) are written once per 10
  minutes per device and agent.
- The link limits each address: 10 failed attempts in 10 minutes shut it
  out, as do 60 connections that give up mid-handshake; at most 64
  handshakes are in flight at once (8 per address), each with 20 seconds to
  finish.
- The laptop's password typed on the phone goes only to a real approval
  window: dvarapala's or pramana's root-owned script, started by your
  systemd (not by whatever asked), with the kernel's ptrace protection on
  (`windowPeer.ts`). An agent that sends a request itself never gets it.
- Pairing asks on the phone too, after the laptop: its name, its key's
  fingerprint, and what it may do. A new laptop starts with the low-risk
  things only; messages, calls, files, notifications, the clipboard and
  installing apps are yours to switch on.
- What the action log shows a phone: private file names only to one allowed
  private files; the clipboard's text before a change never (kept apart, in
  memory). Undoing an entry checks what the phone may do now.
- `agents` and `agents.start` are as strong as a terminal (an agent runs as
  you), and rated critical. Their fingerprint checks are on the phone: a
  phone stolen while unlocked, or a modified app, isn't asked. Grant them
  only to the phone you keep locked; the laptop checking a fingerprint
  signature itself is planned.
- Programs running as you on the laptop (an agent among them) reach the
  daemon's sockets as you, with every grant: they're you. What they do is in
  the action log; sending a message or placing a call still asks on the
  laptop, and root still goes through dvarapala.
- A development build of the phone app (`build-apk.sh --dev`) is a separate
  app, signed with the debug key: it can't replace or pose as the paired
  release app. Don't keep one on the phone you use.

## Why the phone app allows cleartext traffic

`apps/mobile/app.json` sets `usesCleartextTraffic: true`. Android needs it for
`ws://` to the laptop on the same network: the laptop's LAN address changes
from network to network, and a network security config can't allow "any
private address". The traffic itself is not in the clear: every byte over that
WebSocket is a Noise XX channel (ChaCha20-Poly1305), authenticated by both
keys pinned at pairing. Nothing else the app loads may use plain HTTP: the
rendezvous is HTTPS, and covers come from the laptop as `data:` images, never
as a URL the phone would fetch itself (the phone drops any other kind).
