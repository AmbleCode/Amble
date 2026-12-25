# Recorded app checks

`index.ts` exposes `useRecordedChecks({ serverId, workspaceId, url, active,
privatePreview? })`, returning `available`, `disabledReason`, `open` and `sheet`.
Compose the sheet outside the Browser tools dropdown lifetime. Opening is inert.
Existing host/local-daemon, workspace/script and write-permission owners determine
eligibility: active same-computer Electron, one registered running ordinary loopback
web service. Remote, private/per-client, app-only and native targets are unavailable.
Local URL classification grants no access.

Start creates an authorized terminal running a fixed Node adapter around installed
Apache-2.0 Playwright codegen. It uses Playwright's separate Chromium/Inspector and
generator. No install, global-module fallback, cookie/profile transfer or new engine.
First-slice setup requires project-local `@playwright/test`, its Chromium, and `test`
exactly `playwright test`. Terminal acceptance does not prove tools launched.

Codegen writes into a fresh private OS temporary directory. Bounded bytes publish
through an already-open exclusive project staging inode under
`.amble/recorded-checks/<32-hex-id>/`. Existing IDs are never overwritten. Known
temporary files are removed after CLI exit. Forced termination can leave temporary
or staging files; native process-tree cleanup needs acceptance. At most 32 staging
directories are admitted. Existing Files/terminal controls retain inspection and
removal. No background cleanup deletes work.

Review reads bounded UTF-8 source after completion/Stop; missing final status is
unconfirmed. The editor reset revision tracks explicit re-reads, so visible review
matches saved bytes. Save uses Files `importFile(expectedRevision: null)` to create
a new relative spec in an existing folder. Existing tests are not overwritten.
Changing reviewed source/filename invalidates its saved-run target. No provider or
invitation starts. Saved tests remain ordinary project source.

Run uses the same project-tests hook as Tests. It requires the plain Playwright
declaration, selects one file with an anchored escaped absolute filter, disables
dependent test projects and rechecks reviewed source SHA before dispatch. Project
configuration/setup can still execute. No whole-suite fallback. Results use the
same bounded receipt/latest store and authorized Saved test runs journal. Review
retains current/stale/unknown content semantics.

Unsent source drafts stay in session memory by host/workspace/directory/URL.
Closing/navigation retains reviewed edits; the 32-scope cap does not evict drafts.
There is no restart guarantee. Scope/client/connection changes fence responses
and stop only the owned recorder, including a late-created terminal. Modal close
stops active recording. App/Agent, unrelated terminals, drafts and Activity retain
their independent owners.

Stock codegen can navigate and issue network requests. Only its admitted starting
URL is restricted; no network isolation or authentication transfer is claimed.
Actions affect the app and source can contain entered values: use test data.
Recording/saving/missing output/zero tests never certify passing checks.

Validation is pending. Model/wrapper and real-themed modal browser regression
definitions are authored; no tests, formatter, compiler, browser or service ran
during source implementation. See the repository-root
`docs/implementation/app-recorded-checks-20261017.md`.
