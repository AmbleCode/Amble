# Git status in Files

Files composes this feature through `index.ts`. `useFileGitStatus` requests the
optional `checkoutFileStatus` stream only with explicit `workspace.read`, an
online host and active parent panel. The transport is shared across concurrent
Files panes with the same client, host, workspace, cwd, permission fingerprint
and connection epoch. Pausing releases demand; resuming receives a new snapshot.
No additional poller, filesystem reader or native Git workbench is created.

`projectFileGitStatus` builds exact file and ancestor maps once per snapshot.
Rows render noninteractive text badges beside existing selection checkmarks.
Conflicts take priority in directory hints. Deleted paths count toward their
containing directories and the root summary; no invented filesystem row gains
open, download, rename, delete or selection authority. Existing Changes remains
the deleted-file review owner. File navigation, editor drafts, preview placement,
search, hidden files, sorting and every context action retain existing owners.

Unsupported hosts receive no new request. Missing or denied permissions clear
metadata. Offline/transient failures retain same-scope data as last known;
limited snapshots never claim that absent paths are clean. Scope/authority
changes and subscription replacement fence late callbacks. Diagnostics use
fixed copy and never render raw server errors.
The metadata-free `checkout.file_status.ended` signal clears data immediately
for its exact current subscription, before a broader permissions refresh. An
ended signal for another subscription has no effect.

`feed.test.ts`, `project.test.ts` and `pane.browser.test.tsx` author meaningful
source checks for data, lifetime, denial and actual Files composition. The
browser fixture uses production theme tokens and pane/selection owners with an
injected SDK, so it cannot qualify installed/paired-host behavior. Tests, types,
style, architecture and actual-app validation await the coordinator's finite
admission; no passing or release-readiness claim is made by this source handoff.

Shared owners retain protocol/SDK/session integration, i18n resources, release
ledger and global migration/provenance records. All implementation here is
independently authored through the current interfaces; no fork source was copied.
