# Cloud review

Import through `index.ts`. `createCloudReviewService` lets an authenticated account
review files created or changed on its own Cloud computer while the source PC is
offline. It is read-only: no apply, no write to the source or the cloud project,
and no start, stop or provisioning call exists on any port. Applying results to the
source PC stays with the conflict-aware return in `cloud-workspace-checkpoints`,
which needs the source host.

## Composition (all injected, nothing constructed here)

- `authority.resolve(scope)`: the control plane's account/instance-ownership check
  (the same record `cloud-control` uses for `cloudComputerView`). Return `null` for
  an unknown computer. Foreign account, another project and unknown computer are
  all `CLOUD_REVIEW_DENIED`. `revoked`/`closed` -> `CLOUD_REVIEW_CLOSED`. `stopped`,
  `pending`, an unreadable record or an unreachable runtime -> `CLOUD_REVIEW_UNAVAILABLE`
  with `reason` `stopped|pending|state_unknown|unreachable|no_baseline`. A stopped
  computer is never started. Ownership is rechecked after runtime I/O, so a
  revocation during a read delivers nothing.
- `baseline.get/read`: the departure checkpoint (the control plane's source head
  for the computer). `get` returns `{revision, files:{path:sha256}}`; `read`
  returns base bytes for diffs.
- `runtime.list/read`: read-only tree access on the Cloud computer through the
  runtime/broker. Implementations must stay inside the project root, report links
  as `symlink` and not follow them, and never start the computer.
- `scanner` (optional): advisory only. A finding annotates the result
  (`advisory.status` `flagged|clear|unavailable`); it never blocks or edits text.

## Operations

`listChanges(scope)` -> `{baseRevision, changes[{path,status,size,sha256,baseSha256}], truncated, omitted}`.
Status is `created|modified|deleted`, `withheld` (secret path: path and would-be
change only, no hash or content) or `unsafe` (symlink/non-regular).

`readChanges(scope,{paths,mode:"diff"|"content"})` -> per path `state`
`ok|withheld|unsafe|binary|too_large|not_changed|changed_since_list`. Only paths in
the current change set can be read. Credential-looking content is withheld.

Limits (override via `options`): 1,000 changes, 50 paths per read, 256 KiB per file,
1 MiB total response, 4,000 diff lines per side. Binary and oversized files return
metadata only.

## Seams for the route and UI (not built here)

The HTTP route (in `cloud-control`, owned by another worker) should authenticate the
bearer first, then derive `scope.accountId` from the verified principal and
`projectId` from the computer record, never from the body, e.g.
`GET /v1/cloud-workspaces/:id/review` and `POST .../review/files`. Map
`CloudReviewError.code` to 403 (DENIED), 410 (CLOSED), 409/503 (UNAVAILABLE, with
`reason`), 400 (INVALID, TOO_MANY). Do not add a start-on-review path. The app UI
should present `withheld`/`unsafe` markers and direct apply to the existing return
flow on the source host.

Source fixtures only; no live provider, broker or runtime adapter was exercised.
`runtime`/`baseline` adapters over the checkpoint broker are not implemented here.
