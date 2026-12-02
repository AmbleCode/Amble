# Interactive terminal

`index.ts` is the public entry for terminal chat, resume and root home composition.
`cli.ts` injects the existing connection, run and send handlers and command help.
No provider, workspace, daemon bootstrap or permission policy is constructed here.

`session.ts` owns one connection and one selected timeline subscription. It reads
host snapshots for project/session/model pickers and the home view. Resuming uses
the host's agent snapshot, including its workspace. New work goes through the
existing run handler; follow-ups go through send with its task-mode validation.
Only an explicit task creates an agent. Exit and selection changes release local
subscriptions and the connection while leaving host tasks alive.

History is read after subscribing. Events arriving during that read are buffered,
then deduplicated against the host epoch/sequence. Reconnection and replacement
refresh bounded projected history. Selection generations and history revisions
reject late responses. A live subscription denial remains visible; actions still
cross the existing host authorization boundary. The home and conversation keep
separate presentation state. Session browsing does not acknowledge attention.

`terminal.ts` owns raw input, bracketed paste, prompt history, searchable keyboard
pickers, resize handling, scrolling and alternate-screen restoration. It preserves
draft/cursor state during live redraws. `presentation.ts` strips terminal control
sequences from host/provider text, wraps graphemes, and projects timeline items.
It caches wrapped conversation lines between input edits. Canonical history stays
on the host; this terminal keeps a bounded presentation only.

`layout.ts` composes the existing bold/cyan/muted terminal styles, clear text
selection markers and a bordered composer. It respects `NO_COLOR` and the CLI's
color option. Slash suggestions appear while typing; browsing has no host effect.
Enter submits a chosen action, Tab fills it, and Escape dismisses suggestions
without discarding the draft. The explicit searchable action picker remains.
Project paths move into selected picker details and `/status`; the header keeps
project/computer scope concise. Paging permission details preserves Deny as the
default and advances by the visible detail height so no lines are skipped.

Permission browsing has no side effect. A decision names a single pending ID,
shows description/input/detail, defaults to Deny and rechecks the pending request
before sending. It never sends an all-requests approval or updated permission
rules. Structured question input keeps its existing app/permit destination.

The adjacent tests cover real key/paste parsing, input/lifecycle cleanup,
compact/wide text, scoped selection, host denial, history races, reconnection,
permissions, cancellation and duplicate-create recovery. Full CLI and real
terminal acceptance evidence is recorded in
`docs/implementation/interactive-cli-20261005.md`.
