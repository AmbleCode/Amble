# Community Plugins

`index.tsx` is the public metadata-only directory. It exports `PluginDirectory`,
`PluginDirectoryProps`, `PluginDirectoryEntry` and `pluginDirectoryEntries`.
It also exports the integration owner's `directoryInstallationUnavailable`,
`installedDirectoryIds`, `runDirectoryInstallation` and `useDirectoryInstallation`.
`model.ts` owns search, twelve-entry pagination, compatibility copy and presentation
eligibility. `details.tsx` owns the metadata-only detail presentation;
`DirectoryDetails` is internal to this feature. `catalog.json` is maintained by the
catalog/audit owner.

The Settings owner injects `onInstall(entry)`, `canInstall`, `busy`, an optional
`installUnavailableReason` and optional `installedIds`. Installed IDs are **directory
entry IDs (`owner/slug`)**, resolved by the integration from actual source identity,
not manifest/runtime IDs. Distinct upstream plugins can share a runtime ID.
The owner retains trust confirmation, source acquisition, host SDK/platform and
permission checks, mutation and installed-plugin management. An explicit detail
Install action is the only callback invocation. Browsing does not fetch or execute
plugin code, alter config or enable plugins.

The audit exports all 263 community records for existing source/credit owners. The catalog also holds Amble's own plugins (`amble/<id>`), installed from their public repositories at a pinned commit. Public browsing
uses `directoryVisibleEntries`: error variants are excluded before search, pagination
and detail selection, including SDK conflicts and unclassified static failures.
The current projection has 259 entries: 214 static-only, two Amble plugins not yet tested, three narrow runtime smoke
checks and 40 yellow setup/review holds. Six incompatible entries remain in audit
and legal data. Search counts and final-page sizes use the same public projection.

Search covers original names, IDs, author names/handles and categories; all entered
words must match. Search and page selection survive detail return, and a new search
starts at page one. Only twelve matching rows mount at once. Original authors,
project history, audited source/version, primary licence and required foundation
SDK remain reachable in details. npm source links use the exact pinned package
version; Git links retain the catalog's commit-specific path.

The detail header groups the original name, author and directory ID, description,
generic puzzle icon, **Install** action, selected-computer scope and blocked-action
reason. **Details** shows About this plugin, Compatibility details and Access on this
computer. **Source & licence** shows original attribution, licence limitations and
exact install source/ref. The **Amble compatibility** heading and status pill sit
at the top of the sidebar for either section. The runtime ID, audited version and
licence follow without an Installation heading; categories and resource links
remain. They form a right sidebar at a measured content width of at least 640; below that they stack
after the content, including in a narrow Settings pane inside a wide window.
Sidebar groups share one content inset matching the existing SettingsSection
heading inset. Headings, metadata labels/values, pill edges and resource links
follow that common left rail in both columns and stacked layouts.
This layout uses the bundled description and audit metadata: it does not fetch
plugin READMEs or provide ratings, download counts or project logos.

Licence screening and Amble compatibility are independent. `status.tsx` renders a
small corner icon using the existing Button, icons/tokens and Tooltip: question for
static-only/unverified evidence, warning for yellow holds, check only for recorded
runtime smoke checks. Hover and keyboard focus expose the same explanation as
compact/native press through Tooltip's built-in mobile support. Focus/hover do not
change the trigger geometry. Tooltips contain one brief status sentence; full
explanations, raw findings and timestamps remain in details.

Short summaries say **checked with Amble**. Details retain the checked SDK version,
currently 0.11.2, without claiming it is Amble's product version. Static checks leave runtime
unverified. The three theme smoke checks cover isolated registration, schema
validation and cleanup; rendering, installed-device behavior, CSP and other plugin
workflows remain unverified. Untested details call the SDK a target rather than a
completed check.
Optional `verification.failureKind` distinguishes missing validation dependencies,
an excluded SDK target and an artifact layout that prevented compilation. These
show **Dependency setup needed** and **Source review needed** warning icons with
specific install-block reasons. SDK mismatches and unclassified errors are hidden
from the public directory while their original audit records remain intact.

Focused tests: `model.test.ts`, `directory.browser.test.tsx` (real themed controls,
390/1024 light/dark; hover/focus/press, filtering, long names, installation guards)
and `directory-real.browser.test.tsx` (actual catalog, 390/1440 light/dark). Use the
current foundation `npm run format:files -- <paths>` / `npm run lint -- <paths>`
from `app`, plus focused Vitest unit/browser projects (one browser worker).
See the [status UI validation record](../../../../../../docs/releases/history/2026-10-16-plugin-directory-status-ui.md)
and [earlier directory record](../../../../../../docs/releases/history/2026-10-16-plugin-directory-ui.md).
The [October 18 detail layout record](../../../../../../docs/implementation/plugin-details-vscode-20261018.md)
maps retained behavior and records the current validation status.
