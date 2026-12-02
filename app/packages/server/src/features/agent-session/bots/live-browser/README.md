# song-live-browser

Host side of the Chords live browser view (ADR-0103, `docs/implementation/chords-live-browser-20261102.md`).

- `control.ts` holder/request state machine. Audit goes through `song-run-audit` before a take-over changes state.
- `gate.ts` wraps the browser facade handed to the Bot computer host: bot actions are refused while a person holds control; input is refused until a fresh snapshot after hand-back. An action that was already running when control changed hands is discarded, captures included: the epoch is read at admission and compared before the result is returned, stored or counted as a fresh snapshot, so a frame taken while a person typed a credential never reaches the model.
- `LiveBrowserControl.release(botId, principalId, expectedEpoch?)` ignores a release whose view is stale (the hold it saw has ended and another begun) and returns the real state. Nothing on the wire carries `expectedEpoch` yet; the public state still omits the epoch. Exposing it needs an additive optional field with a capability flag and a downgrade (ADR-0164 decision 2), which is a separate change.
- `session.ts` Owner-checked screenshots; one stream per bot for the holder only when the channel is interactive.
- `host.ts` dispatcher for `song.live-browser.request`; `help.ts` the agent "I need you" wait; `frames.ts` stored frames. A new waiting request raises the existing Activity "Needs your input" and one Owner push through `raiseAttention`/`clearAttention`; the host notice is fixed and never includes the request reason or page content.
- `wiring.ts` composes them for `bootstrap.ts` and builds the passive Electron-tab channel (screenshots through the browser broker, no input).
- `terminal-gate.ts` refuses a Bot's `send_terminal_keys` / `kill_terminal` while a person holds (one hold covers the browser and the terminal); composed in `bootstrap.ts` through the existing tool-dispatch option. Remote-model terminal tools are not covered (`docs/implementation/bots-terminal-20261121.md`).
- `../teach-recorder` (ADR-0182): in-memory, Owner-held Teach-by-recording through the broker `evaluate` command. `host.ts` routes `record_start` and `record_stop`; a hand-back takes a last read first; a closed connection, revoke or interrupt ends it. No agent tool reaches it.
