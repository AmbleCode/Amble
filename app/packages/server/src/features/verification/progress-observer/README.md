# Progress observer

Public entry: `index.ts`. AgentManager calls `begin` with its actual current run
identity, `observe` for actual completed tool/evidence/wait/lifecycle events, and
`updateSource` when the current source or policy changes. `snapshot` is host data;
the Session/run-evidence owner must authorize incoming reads and outgoing data.
An injected `current` check fences cancellation, replacement and revocation races.

For an authoritative ongoing goal/task, the coordinator uses that generation as
`scope.runId` across continuations and prefixes event IDs with actual foreground
tokens. A new user intent/goal uses a new identity; ordinary foreground settlement
does not settle an ongoing goal's observation. Without that authority use a
per-foreground run. No unrelated histories are merged.

`createProgressToolAdapter` maps existing completed/failed provider timeline rows
to session-local HMAC identities under a 64 KiB/512-node bound. It retains no raw
commands, paths, outputs or credentials and ignores running/canceled/poll tools.
Successful reads remain useful work; no-new-evidence classification requires
explicit owning evidence. Adapter `native.test.ts` exercises actual row→observer
composition; it is a fixture, not installed-provider acceptance.

The observer keeps at most 64 events per run by default (configurable 3–256),
128 runs and 20 advisories per run. Three identical known failures or explicitly
classified read results with no new evidence can produce one advisory episode.
Only opaque operation/result/evidence keys and safe tool names/codes enter it.
Unknown results, unknown source identity, ordinary successful reads, intentional
polling, long-running tool waits and permission waits do not establish a stall.
Changed output/evidence breaks an episode; replayed event IDs do not count twice.

| Existing behavior                          | Retained owner                             | Verification                              |
| ------------------------------------------ | ------------------------------------------ | ----------------------------------------- |
| Foreground run and continuations           | AgentManager/native goal lifecycle         | `observer.test.ts` race cases             |
| Task timers, usage limits and cancellation | Task budget/native lifecycle               | no cancellation port exists               |
| Tool output and argument classification    | Existing provider timeline adapter         | bounded opaque observation tests          |
| Advisory display                           | Activity/Review result/Manager composition | app panel tests + coordinator integration |
| Current source, grant and scope            | Injected owning host boundary              | stale-source/current-run tests            |

No timer, file-change count, elapsed duration or tool count alone establishes a
stall. No automatic pause or provider call exists here. Full integration remains
with the coordinator; fixtures do not prove installed-provider behavior.
