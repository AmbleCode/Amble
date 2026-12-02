# Codex app-server transport

## Conversation images when switching accounts

`account-handoff.ts`, through `index.ts`, retains embedded images from the exact
project-bound rollout admitted by the continuation resolver. The adapter appends
them to the selected account's new native context with `thread/inject_items`.
This writes model-visible history without starting a turn or repeating tool calls.
Historical text and tool results keep the existing handoff owner; image bytes stay
out of developer-instruction text. Host-private persistence retains images through
pending reopen and later switches. New prompt images retain their existing review,
validation, staging and dispatch owners.

Unavailable embedded pixels and unsupported native injection fail with the existing
history diagnostic and retain original-account recovery. No remote URL is fetched,
historical tool argument executed or arbitrary image path read. Native CLI 0.159.2
has credential-free persistence/reopen coverage; live two-account vision and an
installed build remain separate checks. See the
[implementation record](../../../../../../../../docs/implementation/codex-account-image-handoff-20261017.md).

## Goal workflow policy

`goals.ts`, exported by `index.ts`, retains Amble workflow configuration beside the
native goal. Objective, accounting, lifecycle and automatic continuation keep
their native owners. Confirmed updates are serialized with goal controls and
recheck access and thread/goal identity. Plan pauses parent automation; a real
acknowledged user turn applies selected native settings before automatic execution
resumes. No synthetic turn, polling dispatcher or worker lifecycle is added.
Ordinary task Plan uses the native preset while preserving explicit native feature
choices. See the [current record](../../../../../../../../docs/implementation/goal-workflow-switching-20261012.md).

## Provider-child execution-model reporting

The existing notification owner accepts `model/rerouted.toModel` only for a known
child's active thread/turn. The upstream event derives from the inference server's
model response and emits only on a configured/server mismatch. `Thread.model`,
spawn-tool model fields and config snapshots are configuration, not per-turn
execution telemetry; normal child turns therefore remain unavailable. Duplicate
starts preserve a report, a new turn clears it, stale or unowned reports are
ignored, and completion retains the finished report while closing live admission.
One latest turn identity and open/closed bit is retained per owned child, so a
duplicate start of that completed turn cannot clear the report or reopen admission.
Identityless legacy completion closes the known latest turn conservatively. No
historical turn collection is retained; history reset and session close clear this state.
No provider RPC, private transcript accessor or polling is added. Existing bounded
child-event buffering and replay remain the owners. See the pinned upstream
inventory and validation in the [v0.1.8 record](../../../../../../../../docs/implementation/provider-subagent-model-reporting-20261011.md).

## Idle runtime safety

The session's host-only `getIdleRuntimeReleaseSafety()` uses `idle-runtime.ts`
to inspect an already connected app-server process without starting or resuming
a thread. Ordinary idle qualifies only after all loaded native threads and known
children, goals and background terminals are accounted for. Pending local work,
approvals, async questions and compaction keep the process alive. Requests and
notifications invalidate an inspection if activity arrives while it is running.

Read RPCs are bounded to two seconds each and ten seconds overall, with bounded
thread counts and cursor pagination. Unsupported or malformed provider responses
return `unknown`, which must keep the process alive. This includes older Codex
versions without the experimental background-terminal list API. Named account
sessions use the same session implementation and safety contract.

The manager owns the 24-hour timer, prompt admission and closure lock. It must
retain ownership when cleanup fails. Command discovery uses cached or filesystem
metadata when disconnected or reading history; it never starts an interactive
runtime. Existing connected interactive sessions can refresh skill metadata.
See [implementation and checks](../../../../../../../../docs/releases/history/2026-10-07-idle-runtime-codex.md).

## Separate sign-in accounts and continuation

Named CLI profiles own separate host-managed `CODEX_HOME` directories and native
file credentials. Snapshot metadata exposes only an opaque home hash for grouping.
Explicit API credentials/custom URLs remain API routes. The shared switching helper
keeps accounts and API keys in separate pools and deduplicates identical homes.
An explicitly saved combined list can include compatible Codex API keys on hosts
advertising `providerConnectionSwitching`; old lists retain separate pools. Moving
a creator-owned subscription thread to an API route uses the existing bounded
history handoff and a fresh native thread, without account-usage probes or replay.

`continuation.ts` resolves rollouts only in known configured homes or retained
managed-account directories. It validates the native thread UUID, canonical root
containment, session metadata and exact canonical conversation cwd. Cross-home
resume uses native experimental `thread/resume.path` with subscription provider
`openai`. Persistence keeps the original opaque home across switches and uses the
current home for forks. History-only reads, child-history fallback and archiving
use the original home. Archived interactive resume unarchives there, re-resolves
the moved rollout and retries with the selected account. Unsupported resume fails
closed, retaining the original persisted record for reopening, without replay.

Live Codex 0.159.1 account verification on 2026-10-01 found that real rollouts
carry `creator_account_id` and cannot be resumed or forked by a different backend
account, even with the checked path. For distinct creator accounts, Amble retains
the same application conversation and prepares a new native thread with the full
visible message/tool timeline as explicit historical context. Native ownership is
unchanged. `account-handoff.ts` owns the bounded transfer and image/read denials;
the existing adapter owns authentication, source-history loading and disposal.
History is retained in the host-owned persistence handle, included in later
turn/developer instructions, and restored without sending a turn. A pending
context survives closing before the next message, including history-only reads.
New conversations have independent context. Existing same-account/native-path and
API-key continuation keep their existing owners.

The transfer rejects image-containing rollouts; it does not silently remove context.
Rollout inspection streams complete records without a total-file byte cap, and
retained visible context has no Amble-imposed byte cap.
Rewind into a native thread from before a context handoff is unavailable. See
[live verification](../../../../../../../../docs/implementation/codex-account-live-verification-20261001.md)
for exact evidence and the distinction between source and installed acceptance.

Codex 0.159.2 passes a credential-free native fixture using a synthetic rollout and
real native UUID. It covers retained history, restart/read, source archive,
history-purpose reads and production cross-home unarchive/retry. It sends no model
turn. This historical fixture does not cover creator-bound live rollouts. Live
two-account source acceptance is now recorded separately; installed peer acceptance remains separate;
see the [implementation record](../../../../../../../../docs/implementation/codex-account-switching-20260930.md).

## Startup and saved-key resume

For Amble's internal run-scoped MCP connection, connect reads retained native history
before caller registration without loading the interactive thread. The manager's
required post-registration activation then resumes that same native thread using the fresh
runtime configuration. Ordinary turn/reconnect admission retains the existing thread
and auth boundaries. Persistence excludes the internal MCP endpoint and old handles
are sanitized before current launch overrides; external MCP choices remain intact.
Stored-handle projection also removes only the internal run endpoint from incoming
metadata, including empty-history resumes, while retaining native handle identity.
This avoids initializing a legitimate caller while it is still unknown to the MCP
endpoint. Source tests and installed catalog/tool acceptance are separate gates.

The provider client lists draft features through a small app-server probe rather
than creating a full agent session. Only initialization and collaboration-mode
discovery run. Successful capability results expire after 30 seconds and concurrent
lookups share one probe per configured client. Draft model/value choices remain
uncached; failed reads are retried on the next lookup. Provider replacement gets
its own client. The manager reuses its existing availability cache for draft
command and feature discovery.

Actual sessions await configuration, collaboration modes and skills concurrently
after initialization. All three retain their existing compatibility fallbacks and
complete before readiness. Initialize, config/read, collaborationMode/list,
skills/list, model/list and thread/loaded/list default to a 30-second RPC deadline;
explicit caller deadlines override it. Thread resume uses the existing 90-second
turn-start budget. Approval waits, running turns and unrelated RPCs retain their
existing deadlines. A timed-out resume disposes its process without sending or
replaying a turn.

Custom saved-key profiles pass the selected provider as top-level `modelProvider`
on native thread resume, as well as retaining their existing configuration. This
preserves the native thread while selecting the replacement key. Ordinary CLI
sign-in sessions do not receive this override. Debug-level `provider.codex.rpc_timing`
records method, elapsed time, outcome and existing trace IDs, without request or
response payloads. See [implementation and evidence](../../../../../../../../docs/implementation/codex-startup-latency-20260930.md).

## Earned usage resets

`index.ts` exposes the host-owned reset adapter in `usage-resets.ts`. It creates no
agent or conversation. `launch.ts` shares the existing PATH/Microsoft Store and
configured command resolution with agent sessions. Each bounded account operation
opens and disposes the existing app-server transport, with the exact host-known
Codex home supplied by the Usage registry. Token-only reports are unavailable for
redemption rather than falling back to another signed-in account.

The adapter checks `account/read` for ChatGPT auth and compares the backend
`account/rateLimits/read.accountId` with the registry's freshly identified account.
Missing identity, changed accounts, API-key auth and absent reset metadata fail
closed. Immediately before `account/rateLimitResetCredit/consume`, the host rechecks
the session's management permission and report binding. Request errors never carry
provider diagnostics or credentials to the renderer. Confirmed outcomes survive a
cleanup failure; unknown mutation results require the same idempotency key.

The read/consume shapes were verified using the installed Codex 0.156.0 command
`codex app-server generate-json-schema`. Credential-free evidence is retained in
`output/usage-resets/codex-schema/`. The generated `GetAccountRateLimitsResponse.json`
has SHA-256 `76bc91758269a89f57cd16c618b91c1fba76aca3e9d2b6186205e6f107d6b28c`.
Its `availableCount` is authoritative even when `credits` is null or an empty list.
The generic host port/error lives in `server/usage-resets/index.ts`, and bootstrap
injects this adapter only into the bundled Codex usage source.

Tests use provider doubles for account binding, missing metadata, expiry, denial,
idempotent retry, precise outcomes and process disposal. No live credit is consumed.

`app-server-transport.ts` owns the provider's JSON-RPC pipes, pending requests and
process cleanup. `stdout-decoder.ts` accepts complete stdout records without a
fixed response-size cap. It retains pipe chunks and assembles a completed record
once, preserving split UTF-8 without repeatedly copying a growing byte buffer.

An actual allocation or decoding failure closes this transport, clears retained input,
rejects every pending request, notifies the existing session failure handler once,
and starts the existing process-tree termination sequence. Concurrent disposal
shares cleanup; failed termination remains retryable. Other provider connections
remain usable. The diagnostic includes the available agent/session/turn identity
without the output contents. Invalid JSON warnings record only size.

Normal requests, notifications, approval responses, UTF-8 split across pipe reads,
LF/CRLF/CR delimiters and final unterminated records retain their existing owners
and behavior. Responses above 64 MiB are accepted. History is not truncated or rewritten.
Host/client protocol, permissions and saved agent records are unchanged.

The owner removed the former 64 MiB cap on October 17, 2026 after a valid saved
conversation exceeded it. Runtime allocation and JavaScript string limits still
apply. Cross-provider scope and current validation are recorded in
[provider history sizes](../../../../../../../../docs/implementation/provider-history-size-20261017.md).

## Crash report and verification (2026-09-27)

This is historical evidence for the former 64 MiB guard. The October 17 change
retains transport cleanup while removing that fixed guard.

The supplied ChrisPC_Main 0.1.4 diagnostics show `readline` failing with
`Invalid string length`, followed by worker heap exhaustion and supervisor restart.
The imported base has the same unbounded Codex reader. The
report does not identify the exact provider response; this change contains the
matching Codex failure mechanism, rather than proving which conversation triggered
the remote crash. The separately skipped corrupt agent record is not repaired here.

- The original transport fails the synthetic overflow-containment regression.
- Decoder, transport and spawn-error suites pass (24 tests), including a real Node
  subprocess flooding stdout without a newline, process exit, independent-client
  survival, pending-request rejection, exact byte boundaries and payload-free logs.
- The broader `vitest run codex --exclude '**/*.e2e.test.ts'` run has 294 passing
  tests and two unrelated failures in `terminal/agent-hooks/codex/codex.test.ts`:
  old hook-command expectations disagree with the existing Amble aliases and Windows
  command selection. All nine other test files pass.
- Server and desktop type checks, architecture checks and scoped format/lint pass.
- `pnpm verify` passes formatting, then stops at the existing unused `retainDays`
  variable in `apps/marketing/app/account/delete.tsx:75`.
- The foundation source gate reports 122 source/record mismatches across the
  existing worktree. The two transport adaptations have their own verified hashes
  and modification notices; unrelated adaptation records were not refreshed.

No installed package or remote computer was changed. Verification against the
affected computer still requires an updated build and its original data.
