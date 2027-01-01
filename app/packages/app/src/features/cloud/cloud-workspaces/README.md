# Cloud computers client

`index.ts` is the public entry. The dedicated Settings > Account > Amble Cloud
page composes `CloudComputersSettings`; this module owns instance management,
usage, spending limits and explicit workspace checkpoint transfer. Subscription
sales, payment, provisioned infrastructure and service activation have separate
owners. An unconfigured installation reports unavailable and preserves local use.

The first control is **Run Amble in the Cloud**, a switch over one primary cloud
computer. Turning it on with no computer creates the reviewed default from
`defaults.ts` (first region, cheapest priced size at or above 4 GiB, 10 GiB
storage clamped to the provider range, project identifier `amble-cloud`), then
starts it when provisioning reports `stopped`. It never reuses or overwrites the
explicit setup draft, and it never guesses a price. The default creates an empty
project; files move only through the existing Transfer work review, never
implicitly. Turning it on with a stopped computer starts it; turning it off runs
the same active/unknown-work review as the row's Stop control. The explicit create
form was removed by owner decision on 2026-11-07: users cannot add their own cloud
computers; the switch provisions one Amble-provided computer. Checkpoint transfer, recovery and delete actions stay reachable under the
Cloud computer section, and usage and spending stay under a collapsed row.

This panel is local-first and creates no invitation or access by itself. The
separate [`features/cloud/cloud-failover`](../cloud-failover/README.md) watcher owns
phone-side continuity: when the selected main computer is unreachable it starts
or reuses the account's cloud computer, pairs through the existing admission
owner and opens its work. The Cloud switch and explicit Start/Stop actions write
the shared `fallbackEnabled` preference, so turning the computer off also stops
the phone from starting it again. Files still move only through Transfer work.

## Deleted computers and refused changes

The control service keeps a record of every deleted computer and keeps its
configured size after the disk is purged. `deleted-storage.ts` therefore reads
the account's retained bytes, which count only disks that exist: a deleted
computer larger than what the computers certainly holding a disk leave over has no
disk and is hidden. Those are running computers and stopped ones that have run; a
stopped computer that never ran may have none. Uncertain ones stay listed with
**Delete retained storage**. A storage delete that takes a computer from live to
deleted, or a refusal of a storage delete at the current revision, also removes
it and says so. For a computer that was already deleted, a "deleted" reply proves
nothing, because a rejected delete reads the same: the totals or a refused second
delete decide. The service decides every delete; the app only chooses what to
list.

A request refused as changed (`CLOUD_CONFLICT`) rereads the list before anything
else is shown, background checks included. A refused replay of an unknown
operation on a computer ends that unknown state, because an admitted operation
would have returned its result.

## Composition and authority

- Desktop uses the existing account bridge's `cloudWorkspaces` method. Main owns
  the account bearer and fixed control-service origin. Main checks this
  computer's current local-owner Web Access permission before control dispatch
  and before returning replies; off or unreadable is `WEB_ACCESS_UNAVAILABLE`.
  An older desktop bridge without this method stays unavailable instead of
  bypassing the local gate through direct HTTPS.
- Browser/native use `EXPO_PUBLIC_LYRE_CLOUD_CONTROL_URL`, an explicit HTTPS
  origin, with the public account-session token API and shared
  `@getpaseo/client/cloud-workspaces` transport. No selected-host URL is used.
  Clients without a local daemon do not inherit an arbitrary selected
  development computer's Web Access toggle as an account-wide restriction.
- Every response passes the shared protocol schemas. Account generation changes,
  client replacement and unmount retire pending responses and downstream actions.
- Only an explicit Connect requests a connection offer. Account-bound offers use
  `pairAccountHostOffer`; host-issued owner invitations open the existing
  `PairLinkModal`. Neither list nor refresh creates an invitation or grants access.
- Transfer work selects a source from the existing host/workspace directory.
  Checkpoint binding is requested only by Authorize checkpoint transfer. Its
  private token is immediately consumed by the selected authenticated
  `DaemonClient.cloudCheckpoint` port; it is never displayed or persisted.
- The source RPC validates its local workspace/target/action envelope. Bind pins
  the separate control-issued transfer scope. The source host resolves the local
  project, checks authority and its own live Web Access permission, and owns all
  filesystem gateway operations.

`WEB_ACCESS_UNAVAILABLE` hides management and checkpoint controls behind
translated Web Access recovery. The controls remain mounted with drafts intact;
their hidden descendants receive the panel visibility state. Refresh and Check
Web Access retry reads only and never enable the permission or replay a denied
mutation automatically. An already dispatched mutation whose reply is blocked
retains its request and idempotency key as unknown for explicit recovery after
re-enable and refresh. The existing Computer Permissions surface retains the
explicit toggle.
Turning it off affects this computer's operations; it does not stop/delete Cloud
computers, terminate their tasks, or alter account access on other devices.

## Source inventory

| Files                                                                    | Responsibility                                                                                       |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `config.ts`, `client.ts`, `errors.ts`                                    | Fixed service configuration, shared transport adapter and bounded diagnostics                        |
| `draft.ts`, `defaults.ts`, `model.ts`, `use-model.ts`                    | Plain form/state owner, reviewed one-switch default, lifecycle and request serialization             |
| `settings.tsx`, `pairing.ts`                                             | Themed responsive controls, explicit reviews and existing pairing composition                        |
| `transfer-chooser.tsx`                                                   | Existing directory selection and transient source-host binding                                       |
| `checkpoint-client.ts`, `checkpoint-model.ts`, `checkpoint-controls.tsx` | Scoped response validation, selected-file reviews, upload/continuous state and conflict-aware return |
| `*.test.ts`, `*.browser.test.tsx`, `testing/fixtures.ts`                 | Synthetic denial, stale-response, draft, confirmation, transport and responsive UI checks            |

## Behavior retention map

| Capability                                          | Reachable owner                                                                             | Verification                                                                                                        |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Local use without account/cloud                     | Existing Projects and account owners; unavailable cloud is isolated                         | Client unconfigured/no-network tests                                                                                |
| One-switch create, start and stop                   | Settings > Account > Amble Cloud primary switch; advanced actions stay under the row        | Default selection, explicit price review, create-then-start ordering, stop review and disabled-state browser checks |
| Phone use of the cloud copy                         | Existing account directory and device pairing; the panel explains the step                  | Copy plus existing account pairing tests; physical-device acceptance remains separate                               |
| Per-computer Web Access                             | Main account bridge and existing Computer Permissions owner; Cloud panel read-only recovery | Bridge/client denial, hidden-control/draft retention and retry checks passed in the scoped October 22 retry         |
| Create empty/import Git project                     | Removed by owner decision on 2026-11-07; the switch creates one Amble-provided computer     | Browser tests assert no add-computer control exists; default create tests remain                                    |
| Start, stop, reconcile                              | Computer row, including Stop recovery on running/unknown/failed computers                   | Revision/active-task request tests and browser confirmation checks                                                  |
| Start and connect (wake)                            | Stopped computer row; one start request, then polling and the existing Connect step         | Start-once, poll-to-ready, failure, allowance, denial and double-press model/browser checks                         |
| Stop when task status is unavailable                | Stop > separate Force stop computer review                                                  | Both explicit recovery flags required; cancellation, denial, stale review and ordinary-stop regressions authored    |
| Delete while retaining data; purge retained storage | Stopped/failed row; deleted record cleanup action                                           | Explicit `deleteStorage` request assertions; backend retains cleanup authority                                      |
| Pair/reconnect                                      | Connect > existing account or invitation owner                                              | No-auto-offer/admission tests; pairing format round trip                                                            |
| Usage and spending limits                           | Usage and limits > Usage and spending                                                       | Unavailable values remain unavailable; partial-number and draft tests                                               |
| Selected-file checkpoint                            | Transfer work > authorize > review > create and send                                        | Scope, bind, review invalidation and commit/upload ordering checks                                                  |
| Continuous checkpointing                            | Checkpoints and return > enable/stop                                                        | Source host owns timer and reviewed file set; UI does not claim sync while source is offline                        |
| Conflict-aware return                               | Departure/return revision > review > apply safe changes                                     | No writes before review; partial/conflict results remain visible                                                    |
| Draft and hidden-panel lifecycle                    | Retained create/transfer disclosures and model adapters                                     | Refresh/close/hide retention, late-account/source and unmount tests                                                 |

## Validation boundary

### Account notification lifetime proposal

`account-lifetime.ts` owns one subscription per mounted Cloud surface through
`use-account-model.ts`. The account owner's `initial-discovery` fact retains the
current mounted drafts and reviews and retries reads only. This preserves inputs,
source selection and existing transfer reviews without replaying a mutation.
Every `retirement` notification synchronously retires the prior model and changes
the local revision used to remount the panel, even when the numeric account
generation is unchanged. A missed generation before subscription is treated as
retirement because its discovery reason is unknown. Client/source replacement
keeps its separate lifetime, and hidden panels keep their existing polling gates.

The account-lifetime unit and settings/transfer browser regressions cover startup
restore, unchanged-generation sign-in commit, draft survival, delayed inventory,
connection and checkpoint replies, old stop approval and listener cleanup. These
proposed regressions are **NEEDS VALIDATION**; authoring them is not an execution
result or independent UI approval. This local proposal changes no account,
pairing, Desktop admission, billing, provider or source-host authority.

The October 22 Web Access retry passed 137 affected tests (including 30 across
three browser suites) and server type checking with stable scoped inputs. See
`output/cloud-web-access-20261022/retry2/` and the release ledger. Scoped lint
remains failed; the full architecture command passed its scans but failed at
the root protocol build because `tsc` was unavailable. Shared desktop/app type
gates and the private restore-authority join retain their integration owners.
Browser fixtures use synthetic projects, provider prices and account
responses. They are not a deployed service, real provider acceptance, installed
desktop evidence or physical phone verification. Captured component fixtures
must be inspected and registered in the root UI scrapbook with that evidence
type and scope.

Chords/Dots bots can run on a paired Cloud computer like any host. Bots started from a
chat on this computer run here while it is running; the card makes no browsing claim. See
[`docs/implementation/dots-bots-cloud-vm-20261102.md`](../../../../../../docs/implementation/dots-bots-cloud-vm-20261102.md).

The UI reports the operator-managed idle timeout as unavailable because the
current catalog does not report it. Checkpoint selection is an explicit relative
file list, not automatic whole-project migration. Common credential/dependency
paths are excluded by the source owner; arbitrary secrets still require review.
Agent continuation hooks are optional server capabilities and have no fabricated
client migration control here. Cloud agent/history/runtime persistence belongs
to the provisioned daemon and durable-storage owners.

Create validation uses the catalog's `minStorageGiB` and `maxStorageGiB` and shows
that range beside the storage input. Older catalogs without a minimum retain
the one-GiB lower bound. An undersized or partial storage draft is never clamped;
the person must edit it before review. A changed provider minimum invalidates an
already opened create review, including when the person's draft is preserved.

Unknown-workload stop is an explicit recovery intent. Its separate review warns
that tasks can be interrupted and unflushed work lost, that persistent files and
history retain their last saved state, and that storage remains billable. Only
approval of that review sends both `confirmStopActiveTasks` and
`confirmStopUnknownWorkload`. Known idle/active stops keep the latter false.
The host-independent control service still owns current authorization, revision,
operation and provider-ownership checks; the client does not treat an unavailable
task count as idle or automatically force-stop a computer.

<!-- File sync: owned by the cloud checkpoint/failover worker. Keep this block separate. -->

## File sync

Owner decision: project files copy to the cloud computer automatically and return
when the PC is back online. The host, control and protocol contracts live in
[the file sync record](../../../../../../docs/implementation/cloud-file-sync-20261107.md);
policy and shown states are in the
[consent proposal](../../../../../../docs/research/cloud-file-sync-consent-and-defaults-20261107.md).

Client pieces, all gated on the source host's `server_info.features`:

| Piece                  | File                                                  | Gate                        | Status                                                                          |
| ---------------------- | ----------------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------- |
| Switch-on / switch-off | `project-sync.ts` `setCloudProjectSyncForSource`      | `cloudProjectSync`          | Wired in `settings.tsx`; dormant until the host advertises `cloudProjectSync`   |
| Default project choice | `project-sync.ts` `selectCloudProjectSyncWorkspaces`  | —                           | Up to 5 projects, one workspace each, last message (or creation) within 30 days |
| Shown state            | `project-sync-status.ts`, Transfer work row           | `cloudProjectSync`          | Reads `sync.status`; host states only                                           |
| Safe return            | `return.ts`, `checkpoint-model.ts` `syncLatestReturn` | `cloudCheckpointSafeReturn` | One attempt per failover from the failover watcher                              |
| Manual transfer        | Transfer work                                         | `cloudCheckpoints`          | Unchanged reviewed flow                                                         |

Rules the code keeps:

- Enable is per workspace: `checkpoint-binding` from the control service with
  `automaticSync: true` (the durable grant), then `bind`, then `sync.control enable`
  with that workspace's ID. The host re-checks its approved-project registry, so the
  client's selection grants nothing. The binding token is never kept in state,
  results or logs, and only the host ever holds the lasting `lsg_` grant credential.
  A plain ten-minute ticket without an `automaticSync` grant is a failed enable, not
  an enabled state.
- Disable sends `sync.control disable` for each known workspace and needs no binding.
- "Up to date" needs the host's `lastVerifiedSync`. A failed read is shown as
  "Can't check right now", never as the last state. 402 `CLOUD_WORKSPACE_QUOTA`
  reads as "Paused: over limit".

The Cloud switch calls `setCloudProjectSyncForSource` when a created or started computer
reaches running, and on stop and delete. It resolves the source host from the desktop
daemon and shows the consent sentence only when that host advertises `cloudProjectSync`.

```
setCloudProjectSyncForSource({
  enabled: <switch action>,
  sourceServerId: <local desktop daemon id>,
  cloudComputerId: <primary cloud computer id>,
  client: <CloudWorkspacesClient>,
  isCurrent: () => <the panel is still mounted>,
})
```

Open: the host now constructs `CloudProjectSync` when its control origin is configured, but
the control grants are not deployed to the Fly origin and no installed pair has exercised
this path. A phone or browser has no source registry and reports unsupported.

<!-- /File sync -->

## Download files after a plan ended

`export-section.tsx` sits on a stopped computer's card. It renders only when the control service offers
the download (`export-status`), so an active plan, an older service or an older desktop host look as
before. It starts or cancels the export, polls while one is open and the panel is visible, and opens the
one-use address in the browser. ADR-0340.
