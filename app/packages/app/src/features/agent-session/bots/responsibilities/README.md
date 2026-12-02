# Song responsibilities UI

Public entry: `index.ts`. No runtime, provider, listener, timer or credential owner
is constructed here. Root owns the Song sheet, transport and feature negotiation.

`BotsResponsibilitiesPanel` takes `target`, `labels`, `ports`, `online`, `supported`,
`sourcesSupported`, `active?` and `onClose`. Target is exactly
`{dotId,serverId,workspaceId,agentId,provider,model}`. Model may be null for the
provider default. Resolve it from the current canonical agent, not the specialist's
saved model choice. Labels identify computer/conversation without granting authority.
Inherited retained-panel activity also gates all reads and actions.

## Composition

Inject `ResponsibilityPorts`:

- `execute(request)` returns typed `SongResponsibilitiesResult` through the current
  authenticated, capability-gated client method. No new RPC goes to an older peer.
- `connections(request)` uses the existing exact-conversation Connections owner.
  `sourcesSupported` requires the negotiated source-v1 feature and client method.
- `drafts`: share one `createResponsibilityDraftStore(deviceStorage)` across mounted
  panels. It serializes writes, checks the expected saved value and uses Web Locks
  when available. Construction/import performs no device reads or writes.
- `isCurrent()` checks current owner authority, exact IDs, provider/model, transport
  and connection. `authorityKey()` changes on revoke/regrant/context replacement
  even with unchanged IDs. Mount/visibility epochs provide an additional fence.
- `confirm(input)` uses the existing confirmation owner. Its result is checked
  again before durable preparation and dispatch.
- Optional `exactStop(selection,record)` opens existing canonical cancellation. It
  must validate saved schedule/run and current authority before and after its own
  review. The panel reports inspection guidance, never claimed cancellation success.
- Optional `openConversation`, `openConnections` and `openSchedules` retain the
  existing workspace/approval/advanced schedule owners. Async navigation must
  revalidate its own exact target before changing shared route/composer state.

Connections and Workflows both expose optional
`onResponsibilities({dotId,draftId})`, passing their actual in-panel selection.
Root validates the exact saved canonical link before opening the sheet. Missing
selection disables the action with guidance. No parent-chat fallback or new footer
item is introduced.

## Persistence, authority and uncertainty

`model.ts` owns form/review/host actions. `draft.ts` owns bounded raw values and
SHA-256 over the protocol's canonical request bytes. `storage.ts` owns device
persistence. `use-model.ts` adapts model lifetime; `panel.tsx` and `form.tsx` use
shared themed form controls with compact sizing.

Raw partial fields, source JSON and distinct new/edit drafts survive selection and
remount after persistence succeeds. Mounted identity includes provider/model;
persistent identity uses canonical IDs only so replacing a model cannot hide an
earlier uncertain request. The pending full intent still freezes the originally
reviewed provider/model and source scope. Invalid bytes/conflicts fail closed and
preserve data rather than resetting or overwriting another writer.

The full parsed request, host-issued numeric request ID and canonical digest are
persisted BEFORE host mutation. Failed persistence starts no host write. Lost
responses retain the exact original intent across reopen. Opening reads the minimal
owner-only `control_snapshot`, separate `snapshot(recordId)` responses and exact
`recover`; it never creates/resumes/replays effects. Committed
receipts confirm the original record. Only explicit review after `not_found` or
`prepared` can retry the SAME request. `retired` remains blocked for manual original
conversation inspection; no replacement identity is generated.

Use `ResponsibilityNotAdmittedError` only when an authenticated host proves no write
was admitted. Arbitrary transport/authorization exceptions may follow persistence
and therefore stay uncertain. Renderer fences do not replace host checks around
every awaited admission/effect/outgoing delivery.

The control directory contains only ID, exact target, revision, status, desired
state and a private-unavailable diagnostic. Expired or revoked original/source
authority hides private details for that record without starving other records.
Each valid record is privately fetched on its own. A current admin denial clears
all presented rows; it is never treated as a per-record restriction.

Restricted rows offer guarded Pause/Complete only. There is no model rebind,
source grant, Resume, edit or fabricated Stop from a summary. Those controls use
the same durable request journal. An explicit `control_receipt` must match the
original pause/complete request ID, digest, record and target before acknowledgement;
its revision cannot precede the reviewed revision. Prepared receipts retain the
journal, including after reload. Committed receipts confirm the original control
decision, while their minimal summary describes current metadata and does not
prove run cleanup or source coverage. Create/edit never accept this fallback.
Recovery shows request metadata without private intent fields. Local edit drafts
are retained but hidden until that record's private read is freshly admitted.

## Retention and limits

| Behavior                                    | Entry / retained owner                                                          | Authored evidence                                                           |
| ------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Exact computer/conversation/model           | Header, immutable review, host expected-model checks                            | Identity, foreign-result and selection tests                                |
| Create/review/edit/pause/resume/complete    | Form and record actions, typed host feature                                     | Mutation/revision and save/reopen tests                                     |
| Next check, expiry, wake budget             | Explicit ISO timestamps/UTC offset, canonical scheduler                         | Validation and exact request tests                                          |
| Source scope                                | Host-sealed exact arguments or URI, current Connections grants                  | Schema/partial JSON/capture tests                                           |
| Enabled/Ask first and resources             | Existing Connections switches plus gated exact-URI enablement                   | Retained switch tests and new resource/revoke case                          |
| Progress/successful coverage                | Host record/report; partial/unknown does not imply success                      | Recovery/compact browser fixtures                                           |
| Stop current work                           | Existing exact-run owner, separate from pause/completion                        | Exact callback tests; cancellation suites remain authoritative              |
| Full workspace/approvals/advanced schedules | Existing injected navigation owners                                             | Browser callback assertions                                                 |
| Drafts/late replies/revocation              | Device journal plus current authority and visibility epochs                     | Storage/model/browser retention and revoke tests                            |
| Expired/revoked private scope               | Minimal owner-only rows, independent valid-record reads, guarded Pause/Complete | Controls unit/browser mixed-record, redacted-receipt and admin-denial cases |

The default exposes one next scheduled check and maximum-wakes/expiry limits.
The isolated O025 proposal additionally offers scheduled source snapshots on a
computer negotiating `song_source_rules_v1`: review a base interval, unchanged
backoff cap and collection deadline together with one to eight distinct exact
source operations. The first complete observation establishes a quiet baseline;
unchanged snapshots stay quiet, and changed snapshots admit the saved reaction.
These are periodic snapshots, not a live event stream. Existing model permissions
and costs apply; there is no monetary spending cap or zero-inference guarantee.
The execution computer must stay online; closing Song differs from powering it off.

Policy fields use the same device journal and immutable review as other edits.
Older drafts default to the existing single-check presentation. An unsupported
host retains a source-rule draft and prevents an edit from silently converting it
to a generic responsibility. Pause/Complete and existing restricted receipt
recovery retain their owners. Actual capability/version and previous-peer
acceptance remain integration-owned; the current isolated source is not received.

Source capability data is host-reported. Exact tool schemas are explicitly reviewed;
the host validates the current submitted JSON. An annotation never authorizes
unattended writes. Capture grants no broader mailbox/device access and invokes no
operation. Resource URI enablement remains explicit in Connections. External action
approval stays with stored-argument review. OAuth, native stdio, SSE, templates,
subscriptions and device events remain unqualified/unavailable.

## Verification boundary

Authored tests: `storage.test.ts`, `model.test.ts`, `controls.test.ts`, `panel.browser.test.tsx` and
adjacent Connections/Workflows browser assertions. Browser fixtures use actual
shared controls and light/dark theme tokens at desktop, 390px and 320px with fake
transports. They establish a component seam, not live-source acceptance.

Executable checks are queued under the coordinator's shared-machine HOLD. Attempts,
commands and unresolved checks live in `output/song-opendots-20261020/ui-validation.md`.
The restricted-lifecycle delta is recorded in `ui-controls-validation.md` beside it.
Coordinator owns the central ledger, protocol producer, semantic app/Desktop types,
architecture, integrated authenticated browser and previous-peer checks. Installed/
native/device acceptance and authorized actual email/app/device reads remain separate.
