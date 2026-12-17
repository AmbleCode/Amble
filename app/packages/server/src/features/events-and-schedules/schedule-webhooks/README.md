# Saved-task webhooks

Public entry: `index.ts`. Bootstrap composes one `ScheduleWebhookService` with the
existing `ScheduleService`, private-file owner and host home. This feature adds
external delivery admission; the existing scheduler, agent creation, provider
permissions, managed-AI consent, run history and shutdown own execution.

## Owner workflow

The owner API lives at `/api/schedule-webhooks` on the existing local IPC listener.
Every TCP caller, including loopback and paired devices, is denied. Bootstrap gates
the prefix before the shared JSON parser; the feature repeats the owner gate.

1. Create the task with the existing Schedules UI or CLI. Its prompt, target,
   provider and cadence remain with that owner.
2. `GET /review/:scheduleId` returns the current definition's review hash.
3. `POST /` with `{scheduleId, reviewHash, expiresAt}` creates a disabled binding.
   Expiry must be within the next 31 days. Save the returned bearer `token` or
   Standard Webhooks `signingSecret`; these are shown only at creation/rotation.
4. `POST /:id/enabled` with `{enabled:true, reviewHash}` explicitly enables it.
   Changed execution settings require a new reviewed binding. Rotation disables
   admission and requires explicit enable again.
5. `GET /` lists metadata. `GET /:id` adds delivery receipts. Neither returns
   credentials. `POST /:id/rotate` replaces both credentials. `DELETE /:id`
   removes that binding and denies its queued admissions.

The IPC API stays Owner-local. The renderer editor does not use it: it goes through the
Owner-only `event.triggers.manage` request (ADR-0184, `features/events-and-schedules/event-triggers`), which
composes this service with the schedule service. Do not weaken the IPC guard to make a
browser or TCP command work. The editor manages only tasks named `Event trigger: ...`;
the Schedules UI remains the configuration surface for other saved tasks.

## External delivery

`POST /api/schedule-webhooks/receive/:id` accepts JSON up to 64 KiB, with either:

- `Authorization: Bearer <token>` plus a stable `Idempotency-Key`; or
- the Standard Webhooks `webhook-id`, `webhook-timestamp` and `webhook-signature`
  headers, signed with the binding's returned `signingSecret`.

The MIT-declared npm dependency `standardwebhooks@1.0.0`, already present in the
workspace dependency graph, owns signature and timestamp verification. Raw bytes
are preserved until verification; JSON is parsed only after successful signature
verification. Bearer authentication occurs before raw body consumption. Encoded
bodies are refused. The dependency declaration and lock retain its exact version;
package notices remain with the existing dependency/release notice owner.
Uploads have a 15-second absolute body deadline and a host-wide limit of 16
in-flight ingress requests. Timed-out connections close and release their slot.

The service durably records delivery identity before requesting a run. Concurrent
and restarted duplicates do not dispatch twice; a changed body for the same ID
is a conflict. Unknown execution or storage outcomes are never automatically
replayed. One task has at most one admitted webhook dispatch in flight, across
bindings. Host limits are 64 bindings, 16 pending dispatches and 2,000 receipts;
capacity refuses new admission instead of evicting replay protection.

The webhook payload cannot change the task or inject a new prompt. This first
slice uses it only for delivery identity checking; it is not attached to the
agent conversation. Existing task cadence remains active. This is a webhook
trigger for existing tasks, not complete provider-event/filter or event-only
schedule parity. An operator-provided network route is still needed for external
services to reach the host; this feature opens no port, tunnel or cloud account.

## Lifecycle and authority

Admission rechecks enablement, expiry, token generation and the reviewed task
definition after asynchronous reads and at scheduler dispatch. Pause, completion,
expiry and run-count limits remain scheduler policy. Configuration hashes include
task mode and all target/provider configuration. Existing-conversation targets
retain that conversation's normal current-provider semantics.

Disable, rotate, delete and shutdown prevent queued admissions. They do not undo
an already executed task; use the existing schedule/agent cancellation controls
for work already running. `accepted` means a durable webhook receipt (it may still
be waiting for a busy task, see below); `settled` means the scheduler call
returned, not that the agent succeeded. Inspect the canonical schedule history for
the actual outcome.

## Busy conversations

When the saved task's existing conversation is mid-turn (or waiting on a
permission), the scheduler refuses the run with `SCHEDULE_TARGET_BUSY`, or
`SCHEDULE_RUN_IN_PROGRESS` while the same task is already running. That refusal
records no run and moves no cadence. The webhook service treats it as "not
started", keeps the receipt `accepted` and retries with 1s, 2s, 4s ... 30s
backoff for at most 30 minutes. Each attempt re-reads the binding and runs the
scheduler's own authorization first, so disable, rotation, deletion, expiry, an
edited task or a paused task stops the wait (receipt `unknown` with its
`SCHEDULE_WEBHOOK_*` code) and the busy answer is never reached by an
unauthorized caller. A retry of the same delivery ID is a duplicate of the
waiting receipt; a different delivery for the same task is refused with `429
SCHEDULE_WEBHOOK_CAPACITY` until the wait ends (one waiting delivery per task, 16
host-wide). If the window ends the receipt becomes `expired` with
`SCHEDULE_WEBHOOK_BUSY_EXPIRED`; nothing ran, and the sender may resend with a
new delivery ID. The wait is in memory only and nothing from the payload is
stored: after a restart a still-`accepted` receipt is not replayed. Terminal
non-success receipts carry a bounded `code`, never an error message.

The private store is bounded and refuses corrupt data without resetting receipts.
One canonical daemon owns it; it is not a distributed lock. Owner-selected binding
IDs are not accepted, so deleting a binding cannot recycle its URL or identities.
Receipts also save when the host received and settled a delivery (optional, so older
receipts still load). `timeline.ts` turns that metadata into the same received,
routing and outcome stages a delivery view shows, without storing payloads or
replaying a run.

## Verification

Feature tests cover authentication before malformed/oversized body parsing,
signature tampering and stale timestamps, disabled/expired credentials, changed
task/target/mode, concurrent and restarted duplicate delivery, uncertain execution,
rotation and queued revocation, corrupt storage, owner TCP denial and real saved
schedule composition with a fixture runner. No provider inference is required.
Current results and outstanding gates are in
`docs/implementation/v020-superset-parity-20261024.md` and the release ledger.

## Vendor event triggers

A binding may carry an optional `vendor` config (GitHub, Linear, Sentry) that replaces bearer/Standard Webhooks auth with the vendor signature, event filters and a redacted run-prompt summary. See `docs/implementation/bot-event-triggers-20261119.md`.

### Who may start a trigger

A GitHub or Linear binding carries `senders`: `users` (GitHub logins, matched without case, or Linear
user ids; `*` is everyone) and, for GitHub, `associations` (`OWNER`, `MEMBER`, `COLLABORATOR`, ...).
Each rule present narrows the audience. A binding with neither, or with an empty `users` list, admits
nobody: a matching delivery is answered `409 SCHEDULE_WEBHOOK_REVIEW_REQUIRED` and the binding cannot
be enabled. A delivery from someone outside the list is `ignored`. GitHub reports an association only
for the author of the issue, pull request, comment or review in the payload, so `associations` is
refused for bindings that include `push`, `workflow_run` or other events without one, and admits
nobody when someone else acts on that object. Sentry names no person, so its signing secret alone
decides, as for a generic webhook. The list is checked again while a delivery waits for a busy task.

Bindings stored before this existed have no list. They stay enabled but admit nobody until the Owner
chooses (in the event trigger editor, or by creating the binding again with `senders`). An earlier
version of Amble cannot read a binding that has a list and reports the webhook store as unavailable
rather than running it without one.
