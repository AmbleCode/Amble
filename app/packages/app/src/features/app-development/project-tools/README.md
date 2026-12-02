# Project applications

Public entry: `index.ts` exports `ProjectToolsEntry` and `QuickAccessProjectTools`;
`settings/index.ts` exports the saved launch-profile fields and validation model.
Remote Desktop Quick Access composes the project chooser beside saved apps and
injects its existing specific-app viewer opener. Mobile Workspace tools retains
app preview's public `WorkspaceProjectTools` entry independently of development
scripts and the preview-picker lifetime. The desktop workspace toolbar entry is
removed.

Updated 2026-10-16 for the **Open an application** dialog. Its current presentation
uses the existing sheet's sticky footer: **More options** retains **Make preferred**
and **Manage applications**, with **Cancel**, installed-app **Add only**, and
**Add and open** or saved-app **Open application**. Compact layouts use two footer
rows. The application selector uses the real app icon and identifies **Installed
on …** with the computer name or **Saved application**. Controlled review context
omits duplicate project/worktree names. Short guidance retains launch-target consequences,
project Quick Access scope, independent app lifetime and document inspection.
The [approved generated concept](../../../../../../docs/design/ui-comparisons/attachments/project-tools-dialog-concept-20261016.png)
records design direction. Final dialog validation passes 40 project-tools browser
cases, with 62 passing surrounding cases reused from the preceding attempt.
App production/config and Desktop type checks, architecture, scoped lint and
format checks pass. `live05` passes the real-source 1440/390/320px light/dark matrix
with loaded Source Sans 3 fonts, no horizontal overflow and no page errors,
including menu Escape, preference without registration/launch, retained search,
explicit Add only, long names, empty results and discovery error/retry. Current
[desktop](../../../../../../docs/design/ui-comparisons/attachments/project-tools-dialog-desktop-20261016.png)
and [compact](../../../../../../docs/design/ui-comparisons/attachments/project-tools-dialog-compact-20261016.png)
captures use browser-local host fixtures; they do not qualify native application
use. Receipts are in `output/project-tools-dialog-20261016/`. Full style retains
20 unrelated lint and 21 format failures; provenance retains eight unrelated
adaptation mismatches. No aggregate gate pass is claimed.

The preceding Quick Access search/project-selection checkpoint passed focused
browser, unit, App/config and Desktop type checks. The whole-source provenance audit
retains three unrelated mismatches; its visual evidence and limits are in the
implementation record. The earlier [independent selection review](../../../../../../plans/project-tools/reviews/implementation-selection.md)
and receipts retain their recorded input scope.

That checkpoint's real-source visual matrix passes at 1440, 390 and 320px in light
and dark themes, including retained search/review, long names, empty results, discovery
failure/retry with saved apps available, and explicit add without launch. All
fonts were loaded and settled captures were inspected. The earlier search reset
was validation timing around theme initialization; waiting for the actual review
state also resolves its reopen race. No product source changed for these fixes.
Browser-local host fixtures do not qualify installed application use.

Quick Access search filters saved apps and, for a connected Owner with
`hostApps`, `projectToolDiscovery` and `streamAppDocumentLaunch` support, searches
the selected computer's installed catalog by application name. Search remains
available when no saved apps exist. Choosing an installed result first asks for
the project or worktree, then preselects the application in the existing review.
**Open a project in an application…** keeps the saved/manual chooser reachable
from Quick Access through the same explicit project selection. Neither search nor
selection registers or launches an app; **Add only** remains explicit
and launches nothing. Saved Start/View, Edit apps, profiles, preferences and host
authority retain their existing owners.

The controlled review keeps its controller outside the sheet, preserving document
drafts when closed or when returning to project selection. Visited worktrees retain
independent controllers; only the visible selection may load or launch. Hidden
retained panels, disconnect and revoked access pause discovery and cancel pending
actions without silently retrying them.

The active Owner workspace reads bounded file names through the existing Explorer
client. Matching uses saved file extensions, Unity directory markers and explicit
preferences. It evaluates no project code and launches nothing during discovery,
selection, preference changes or dismissal. A file failure leaves manual app
selection available. Confirming Open or Add automatically remembers the chosen
application in the existing persisted `amble-project-tools-v1` store. Preferences
belong to this device and host/project identity; they confer no launch/view/control
authority. **More options > Make preferred** remains available without registering
or launching; **Manage applications** opens the existing host settings owner.
Explicitly preferred browsed apps are restored from the current host catalog even
without filename matches; an explicitly chosen installed version takes precedence
over automatic saved-tool deduplication. Missing or invalid catalog targets are
never recreated from a preference.

`discovery.ts` combines saved sources with suitable unsaved installed apps from
the existing `host-apps` public hook. The shared protocol classifier supplies
supported profiles; UI matching never infers command arguments from project files.
Installed enumeration is independent of saved-source loading, so its failure
retains saved choices with Retry. Unavailable discovery differs from an empty
catalog. Multiple matching app versions remain selectable.

Browse applications composes the existing `HostAppPickerSheet` from the same public
host-apps entry. Explicit browsing can select a supported profile without a matching
project filename. Other catalog entries with valid absolute Windows `.exe` or
macOS `.app` targets become application-only choices with no guessed arguments or
document profile. Unsupported targets retain Manage applications and manual custom
profiles. Browsing or selecting alone never registers, remembers or launches.

Explicit **Add only** and **Add and open** send the chosen catalog handle
and project ID to Owner registration; application-only choices add optional
`applicationOnly: true`. Add does not require a selected document and starts neither
an application nor a viewer. Add and open waits for the exact saved source before
using the original native launch/view path; document profiles still require a
document before opening. Registration completion after cancellation,
host/project/client changes or revoked authority cannot trigger a launch.

Successful registration replaces the temporary installed-choice preference with
the real saved source ID, includes the confirmed source in the current snapshot
before refreshing, and transfers its document draft. Add leaves the chooser open
with a saved notice and the ordinary **Open application** action.

An explicit Open sends the opaque saved source ID and, for a configured profile,
registered project/workspace identity plus the selected relative file. An absent
file selects the project folder. SDK/engine feature negotiation protects older
peers. The host resolves through its registered scope and filesystem gateway;
only the privileged Desktop bridge receives canonical paths.

After accepted launch, bounded polling checks the same saved app source before
calling the injected viewer opener. Host/client/project changes, hidden retained
panels, disconnect, loss of management permission and close cancel or fence owned
requests. The existing viewer retains consent, device grants, Apple LAN rules,
revocation, rendering, control policy and independent application lifetime. Source
matching is app-window identity, not proof of document acceptance.

Native launch profiles support project-folder and document arguments. Named
profiles are conveniences, not installed-tool or version qualification. Custom
profiles retain explicit arguments and extension filters; invalid partial edits
cannot submit an older valid profile. Applications are separately installed and
managed by the host owner. Existing read-only MCP views remain unchanged in V1.

Tests: `model.test.ts`, `view.browser.test.tsx`, the existing Remote Desktop
settings browser suite, SDK contextual/legacy launch tests, protocol profiles,
host project resolution/registration, `discovery.test.ts`, and Desktop stream-relay
launcher tests. Follow-up cases cover persistence across remounts, direct browsing,
application-only add without launching, and known-profile add without a document.
The earlier selection checkpoint passed 30 chooser browser cases and 13
model/discovery cases, with 24 unchanged picker/settings cases reused from their
passing receipt. Those receipts and its type, architecture, style and source
checks remain bound to their recorded inputs in the
[test ledger](../../../../../../docs/releases/release-test-ledger.md).
Quick Access relocation, installed search, project selection and empty saved-list
checks passed at the preceding checkpoint; its final status is recorded in
`output/quick-access-apps-20261016/final-status.json` and the implementation record.
Those receipts precede the dialog presentation changes above. The earlier isolated
Library render had no page errors but remained unconnected.
Installed application/document/video, physical-device and mixed-release acceptance
remain unverified; receipts and limits are in the
[implementation record](../../../../../../docs/implementation/project-tools-20261015.md).
