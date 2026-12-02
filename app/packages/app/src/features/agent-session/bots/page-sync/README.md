# Song visible page reconciliation

Public entry: `index.ts`. The controller owns read-only refresh scheduling for the
currently visible explicitly linked Space. It does not send device drafts to a
computer. Existing repository autosave, guarded Share/Load/Delete, page export and
host authorization retain their owners.

`useSongPageSync` receives the actual selected `{spaceId,serverId,hostSpaceId}`,
route/app visibility, connected capability availability and injected
`reconcileSpace`. Hidden/offline views own no polling timer. Selection changes
invalidate late responses and each read has an exact current-target callback.
The state retains last-known same-target conflict, missing and pending IDs when
temporarily offline; a different target resets that information.

`createPageActions.reconcileSpace` reads host metadata and only fetches full
content for unknown/newer revisions. Unchanged known pages cause no device write
or revision bump. Dirty device drafts and unknown write/delete snapshots remain
intact. Missing shared pages become explicit deletion knowledge without deleting
local text or changing parent links. A denial or network error is never deletion
knowledge. The full computer/Space/workspace association and newer read token are
rechecked after awaits.

`flushSongPageBeforeLeaving` waits for the repository then reads its actual status.
A resolved flush that retains error/conflict does not authorize leaving. The UI
owner must consume this boolean before navigation and retain its existing draft
export/retry/review actions.

Selected tests and limitations are recorded in
`docs/implementation/song-parity-page-sync-20261019.md`.
