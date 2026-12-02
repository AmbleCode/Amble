# The computer's Bot look

One host-owned value, `pet` or `orb`, at `<paseoHome>/song/bots/look.json`. It is the global look
for every Bot drawn for this computer, so every device paired with the computer shows the same one.
The per-Bot choice stays in the Bots document (`Dot.mascot`); this service never reads or writes
that document.

`look.json` is `{version: 1, look}`. Writes are serialized, use a temporary file, fsync and rename,
and check current Owner authority before the rename. A missing, unreadable, corrupt or oversized
file reads as "no look chosen": the device cache still draws and an explicit choice replaces it.
There is nothing to repair and no error is shown for a bad file.

## Wire

The look rides the existing `song.bots.request` / `song.bots.response` pair (ADR-0175, rewritten
2026-11-25):

- `{action: "look"}` → `{type: "look", look}` (`null` when this computer has none).
- `{action: "set_look", look}` → `{type: "look", look}` with the accepted value.

The existing `list`/`get`/`save` requests and `document`/`conflict` results are unchanged. The host
advertises `features.songBotLook`; an app asks only when it is true and otherwise keeps its device
cache. `server/features/agent-session/bots/session` dispatches the two actions here and leaves every other action
to the Bots document service.

## Authority

Owner only: Bots frame admission, session dispatch, and this service each check before parsing,
after the disk read, and before the atomic publish. A Viewer or agent gets `SONG_BOTS_DENIED`.
Only `pet` and `orb` are offered by the app; an unknown string stored by a later build is returned
unchanged and drawn as the default, never rewritten here.

A look already chosen on a device seeds a computer that holds none, once, through a normal
`set_look`. The seed is a client rule; this service never invents a value.
