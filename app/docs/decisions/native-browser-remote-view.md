# Remote view of desktop browser tabs

Status: deferred. Not scheduled for a release; this records the shape so the work starts from a
decision, not from scratch.

## Context

An ordinary desktop browser tab renders only a "browser unavailable" placeholder on web and phone
clients. Bots already have a live browser view with an owner grant, an audited hand-off and a
"needs your input" request; project previews have their own rendered viewer. Nothing shows an
agent's desktop tab to the person who is away from that computer.

## Proposed direction

- View only, low rate, JPEG frames of the active desktop tab. No input: interactive control stays
  on the Bots live browser, which has the hand-off and audit rules.
- Frames come from the secret-safe live-frame path, so password fields and filled credentials are
  redacted before pixels leave the computer. A path that bypasses it is out of scope.
- Capture is demand driven: it starts when a viewer asks, stops a few seconds after the last
  viewer leaves, and keeps the last good frame visible during reloads. A frame that does not
  refresh within a bounded time falls back instead of freezing.
- Frames are bounded in size, with quality stepping down to stay under the cap.
- Additive protocol message and a host capability flag. A client that predates it keeps the
  placeholder, and a host that predates it never advertises the flag.
- Owner and grant checks are enforced at the broker, never only in the client.

## Open questions

- Which clients get it first (web and Android decode paths differ).
- Whether the frame budget should be shared with the Bots live view.
- How a person is told that a tab is being viewed.

## Why deferred

Pixels of arbitrary pages cross to another device, so it needs its own review of redaction, rate
and size limits, and viewer-gone behaviour before any code. It ships as its own release.
