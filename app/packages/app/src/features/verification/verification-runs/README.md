# Saved test runs

Open **Workspace More → Prepare a review → Project tests → Saved test runs**.
The existing Tests action starts the same authorized host terminal. A separate
device-local journal retains bounded historical metadata; it does not run tests,
capture a browser, invoke a provider or create an invitation.

The latest project-tests record remains in memory and retains its current-content
observation/recheck owner. Selecting a saved run feeds the existing outcome,
selected-failure draft and review export. It never replaces that latest record.
Saved outcomes preserve their actual receipt start/finish times. Saved time is
separate. Restored content freshness is always unknown; historical process success
does not verify current source, an app, browser behavior or external dependencies.
Identity-only content checks are not indexed as test runs.

## Ownership and authority

- `index.ts` exposes history UI/state. `recording/index.ts` exposes receipt-start
  recording without mounting account or artifact UI. `testing/index.ts` contains
  pure integration fixtures.
- `model.ts` whitelists receipt metadata using the existing bounded parser and
  canonical artifact references. It strips inline bytes, attachment metadata,
  credentials, transcripts and current-content fields. Scope includes computer,
  project, workspace, directory and run ID.
- `persistence.ts` receives storage through injection, serializes writes, and
  acknowledges persistence before completed-receipt cleanup. It retains at most
  100 runs per scope, 500 overall, eight references per run, and 4,194,304
  serialized characters including bounded Forget tombstones. Old metadata is
  evicted; source files, conversations and running processes are untouched.
  Receipt-only and reference-only writes merge their fields inside that serialized
  mutation, preserving newer explicit links and newer outcomes respectively.
  Failed or malformed hydration is unavailable, never an empty journal: reads
  return a fixed diagnostic and Save/Forget cannot write or delete. Prior bytes
  remain intact and the next explicit operation retries hydration.
- `controller.ts` uses existing workspace-directory, checkout, conversation and
  project-filesystem calls. Stored names or pairing are never authority. Current
  exact project/workspace/directory membership and a development read are required
  before history is shown. Reference labels also require a current exact
  conversation read. Denial immediately hides the affected scope without changing
  its durable history or Forget tombstones. Restoring access requires fresh
  authorization before that history appears again. An unavailable connection
  shows recovery without exposing unvalidated saved references.
- `use-history.ts` fences hide, scope, client, workspace-authority and account
  retirement. It collects only known pending run IDs (up to the existing 32-receipt
  limit), on opening or explicit Refresh history. The existing review hook owns
  visible latest-run polling. No second runner or filesystem/history crawl exists.
  Refresh, capture and reference refresh share publication ordering; superseded
  UI reads cannot cancel durable receipt writes. The public `authority/index.ts`
  adapter includes live permissions, connection epoch and client/workspace scope.
  Permissions-only loss or same-client reconnect retires callbacks immediately
  and requires fresh scope/conversation authorization before restoring entries.
  Old-peer permission omission remains supported through those host reads.
- `history.tsx` reuses themed controls, confirmation and conversation navigation.
  Preview composes `LibraryArtifactPreview`: its existing canonical resolver and
  authorized file/upload viewer retain byte reads, retry, download and idle close.

Link current conversation is explicit. Link selected screenshots accepts only
exact canonical references supplied by the current workspace/conversation owner.
Unsent drafts and missing/unloaded references are not fabricated into anchors.
Missing or revoked sources show an unavailable-reference state. Selection never
acknowledges conversation attention; explicit Open conversation keeps the existing
acknowledgement owner.

Receipt storage or device persistence failure does not prevent Tests. Completed
receipts are retained when the outcome cannot be saved; reopening/Refresh history
can retry known receipts. Missing or unfinished receipts remain not reported.
The historical journal never records the synthesized end time used by the latest
review UI when a terminal vanishes. Metadata-only Forget uses existing confirmation
and does not reimport that saved run on reopening. It never deletes source media
or stops a terminal. Receipt cleanup remains confined to the generated exact path.

## Retention map and validation

| Existing behavior                                        | Retained owner / new entry                                  | Verification source                                            |
| -------------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------- |
| Declared Tests, output and stop                          | Same Tests terminal and terminal cache                      | Existing Tests action tests extended for history failure       |
| Latest result, dirty observation, explicit content check | Existing project-tests store and review hook                | Existing receipt tests; history selection helper test          |
| Historical outcome and capture times                     | Saved test runs inside Prepare a review                     | Journal/controller/hook tests                                  |
| Selected failures in an unsent draft                     | Existing repairDraft / workspace draft insertion            | Review unit/browser additions                                  |
| Review capture, notes, screenshots and ZIP               | Existing review sheet/archive                               | Existing suites plus historical-selection browser cases        |
| Artifact preview/download                                | Existing artifact canonical resolver and viewer             | Canonical-reference model tests; actual-app acceptance pending |
| Project/app-only authority and revocation                | Existing host boundaries, current scope/conversation checks | Controller denial and hook retirement tests                    |

Source and test cases are authored; **none of these new checks has run**. Root owns
validation admission and the shared ledger. Pending checks include feature and
affected-owner unit suites, real modal/themed browser suites, App/Desktop types,
architecture, and actual isolated-app acceptance at desktop/compact/enlarged text.
Actual-app reload, current authorized conversation/artifact opening, stop/missing
receipt recovery and live grant revocation still require their own evidence.
No installed-device, mixed-release, provider, release-artifact or readiness claim
is made. No external fork source or dependency was imported.

The public historicalVerificationChecklist helper validates and bounds project-review receipts for Review archives and always sets freshness to unknown. Persisted/exported command metadata cannot restore current-source authority. This leaves the existing saved structured test journal and its explicit restore/forget/canonical-reference controls unchanged.
