# song-run-reflection

Public entry: `index.ts`. After a Chords bot run settles, the host may start one
bounded "worth saving?" turn so the bot can call the existing `propose_bot_learning`
with real run evidence. This is **proposal-only**: owner review stays with the
song-learning reviewed publication. The service has no approve, publish, install,
promote or trust operation, and the reflection prompt tells the bot it cannot approve.

- `decision.ts` is pure: config resolution, eligibility, dedupe/rate limits, prompt text.
- `service.ts` is the hook: `createRunReflectionService(ports)` with injected config,
  runtime-pause, Chords-bot, authorization, turn-admission, evidence, delivery and clock
  ports. No import-time effects; no listener or timer (`dispose()` stops further work).
- Default **off** (`enabled: false`). Conservative defaults: 8 tool calls and either 2
  distinct tools or 5 minutes; 2 per bot and 10 total per day; 6 hours between reflections
  per bot, never below the schedule guard's 15-minute floor; prompt at most 2,000 chars.
- Unknown metrics never count toward eligibility and read `unknown` in the prompt.
  Failed, canceled, denied and unknown outcomes are skipped.
- Loop prevention: `initiator: "reflection"` and the run ids the service itself delivered
  never reflect. A bot may only reflect on its own run (evidence must match agent and run).
- Pause, flag, and authority are re-checked after the awaits and before delivery.

Mounted 2026-11-05 (`docs/implementation/chords-reflection-mount-20261105.md`):

- `mount.ts` wires the service to the daemon: it owns the turn subscription, the evidence reader
  (real tool-call and distinct-tool counts and duration from the committed timeline, `unknown`
  when no row carries the run), and delivery as one ordinary turn through the run audit
  (initiator `agent`, source `reflection:<run>`, action `reflection.deliver`) and turn admission.
- `ledger-file.ts` is the durable, atomic, bounded dedupe and rate-limit ledger
  (`<paseoHome>/song/run-reflection/ledger.json`).
- `settings.ts` is the owner-only `song.run-reflection` get/set RPC over `daemon.chordsRunReflection`.
- Default off. `server_info.features.songRunReflection` is true only while this is mounted.
