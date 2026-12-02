# song-run-audit

Initiator provenance and audit for Chords (Music/Song) bot runs, modeled on a
"who started this" record. Wired in the host: `bootstrap.ts` builds it via `createChordsBotHardening`; the schedule guard
(`schedule-guard/chords-guard.ts`) writes the rows. Audited: schedule, responsibility wake,
manual schedule run (`person`/`agent`/`webhook`), handoff, and prompts sent to a bot from the app
(`person`, or `agent` when the message names a source agent). Connection runs (`connection.tool[.approved]:<server>/<tool>`, written before the external call; no
arguments or results) and page-changing computer actions (`computer.navigate|click|type|key`, written after the
policy allowed them and before they are sent) also write rows through the optional `audit` port of those
features (`BotsRunAuditWriter`); if the row cannot be written the action does not run. Provider-native file and
shell tools are only observed after the fact and are not audited here. Memory-triggered runs do not exist
(memory is never auto-injected), so nothing records `memory`. The Owner-only read RPC
`song.run-audit.request`/`.response` (query with filters and a `beforeSeq` cursor; CSV export capped
at 5000 rows and itself audited) is gated by `rejectSongRunAuditFrame` before parsing, and the host
advertises `server_info.features.songRunAudit`. The module has
no globals and no import-time side effects.

## Asking a question (ADR-0348)

`ask.ts` turns an Owner's plain question into the same filters, on a model the Owner picks and with
no tools. The model is sent the question, the time and the Bots' names, never a row, and the rows the
filters select are the answer. Replies that do not fit are retried once, then refused. One question
at a time; each writes an `audit.ask` row first and keeps none of its words. Advertised as
`server_info.features.botRunAuditAsk`.

## Guarantees

- Each run writes a `started` row **before** the action. If the write fails, `startRun` rejects
  and the caller must not run the action. A failure writes a second `failed` row.
- Initiator kind (`person | schedule | responsibility | handoff | memory`) is supplied by host code
  in `BotsRunBinding`. `failRun(runId, reason)` copies identity from the stored start row, so a bot
  cannot relabel its run. Never build a `BotsRunBinding` from bot/tool arguments.
- `unattended: true` matches schedule, responsibility, handoff and memory.
- Secrets are never stored: only `secretRequested: boolean`. Free text (ids, action, failure
  reason) is control-stripped, credential-masked (Bearer, `sk-`/`ghp_`-style, JWT, `key=value`) and
  truncated to 300 chars.
- Store: `<paseoHome>/song/audit/audit.json`, atomic temp+fsync+rename, 0600, symlink-refusing,
  max 5000 rows / 4 MiB (oldest dropped first). Corrupt files are left untouched and recording
  rejects (`SONG_RUN_AUDIT_UNAVAILABLE`). Writes are serialized; memory changes only after the
  file write succeeds.
- `query` / `exportCsv` call `access.ownerAllowed()` **before** parsing input
  (`SONG_RUN_AUDIT_DENIED`, then `SONG_RUN_AUDIT_INVALID`). CSV cells beginning with `= + - @`
  (after optional whitespace) or tab/CR are prefixed with `'` and quoted.

## Injection points (wired except the read RPC)

```ts
const audit = new BotsRunAuditService(
  new FileBotsRunAuditPersistence(path.join(paseoHome, "song", "audit")),
);
```

1. Where the host starts a bot run (schedule fire, responsibility wake, handoff, memory-triggered
   run, person prompt): wrap with `audit.runAudited({ botId, initiator: { kind, sourceId }, action,
secretRequested }, runId => ...)` or call `startRun` / `failRun` directly. The kind comes from
   the host code path that created the run (schedule runner = `schedule`, etc.).
2. Where a secret/credential is requested for a run: set `secretRequested: true` on the binding.
3. Reads: expose `audit.query(access, request)` and `audit.exportCsv(access, request)` behind an
   Owner-only RPC; use a raw-frame gate like `song-bot-sync/admission.ts` so `ownerAllowed()` runs
   before payload validation. Query fields: `unattended, botId, kind, phase, since, until, limit`
   (strict; limit 1-500; newest first).

## Proposed protocol additions (optional fields only, not made here)

- A `song.runAudit.request` / `.response` pair (dotted RPC namespace) carrying the query above and
  `{ entries }` or `{ csv }`.
- Optional `initiator?: { kind, sourceId? }` on run/agent summaries for display. It must be
  host-set and ignored if present on inbound client messages.
- A `server_info.features.songRunAudit` capability flag.
