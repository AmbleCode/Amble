# Native Git tools

## Pending reads (2026-10-16)

The model shares an unfinished snapshot or same-file/same-side diff across
overlapping refresh/retry requests. Completed or failed requests can be read
again. Pausing, changing authority or changing file/side retires the delivery
token, so a newer request never joins an old source's pending read. Drafts,
mutation guards and the host-owned Git queue retain their owners.
See the [loading diagnosis](../../../../../../docs/implementation/git-loading-20261016.md).

## GitHub file diff loading (2026-10-13)

Main Changes now renders its selected working/staged file with the same
`DiffDocument` used by Explorer Changes, composed through `GitImmutableDiff`.
`reviewDiffFile` adapts the existing host patch and hunk headers for display only;
staging and discard still submit the original host IDs and diff token. Hunk
actions remain above the document, and Select lines retains the existing
host-addressed line review. The document owns scrolling; an outer review scroll
keeps controls reachable in very short panes. Diff layout and typography retain
their existing preference owners.

The model submits a selected diff before the full repository snapshot and no
longer requests it again when that snapshot arrives. Pausing an unfinished diff
ends its loading state and rejects late delivery. Failed reads show the existing
sanitized diagnostic and a diff-only Retry, without a full snapshot refresh.
An unfetched paused diff is not presented as an empty diff. Scope, authority,
hidden reads, drafts, host mutations and older-host fallback keep their owners.
See the [fix and validation record](../../../../../../docs/implementation/github-diff-loading-20261013.md).

## Main Changes and advanced tools (2026-10-13)

The GitHub page composes this feature through one existing repository model.
`GitToolsWorkbench` accepts `presentation="changes"` for the main Changes
destination and `presentation="tools"` for Branches, Stashes and More. Its default
`all` presentation remains available to existing callers. The main destination
keeps working/staged file review, staging and the index-only manual commit without
advanced subnavigation. Shared selection, operation, draft and authority owners
are unchanged; moving between destinations does not create another Git model.

The screenshot-directed main view additionally passes `desktopChanges`, a saved
`changesQuery`, its real Changes/History header and the repository empty state.
`desktop-files.tsx` presents each changed path once, with exact file-stage/unstage
checkboxes (including mixed state), current/renamed-path filtering and existing
bulk/read/conflict controls. Rows truncate the directory and any rename source
before the file name; the accessible label carries the full current/renamed path.
Rows reserve their selection border, so selecting never shifts content. The desktop
composer stays at the bottom of the 320-point rail with a visible description, a
Commit options disclosure for guarded Amend and the staged-only commit as the
surface's accent action. Native diff/line actions keep their owners in the
full-width detail area, under one pane-chrome row for path, side and file staging. Compact
file/review return and staged-only commit behavior are unchanged. Every new label
in the native copy registry has intact resources in all nine locales.

The repository composition passes `showRefresh={false}` to both workbenches. Its
single toolbar Refresh refreshes the native snapshot and retains checkout/branch
cache invalidation. Diff review activity follows main Changes; other destinations
pause review reads while retaining the model's existing snapshot/draft lifecycle.
Older hosts without `gitTools` retain an explicit Open Changes in Explorer fallback.
Newer negotiated capabilities and default-OFF host qualifications are unchanged.
See the [layout and retention record](../../../../../../docs/implementation/github-desktop-layout-20261013.md)
for the initial checkpoint; current reference receipts/captures and the integration
record are under `output/github-desktop-reference-20261013`. Installed/device
acceptance remains separate.

## Git read recovery (2026-10-12)

History and the other native read surfaces use the existing scoped pager and
diagnostic owner. `GIT_TOOLS_METADATA_LIMIT` now explains that Git metadata
is too large to scan safely and names `git maintenance run` on the selected
computer (superseded 2026-10-27), followed by an explicit retry. All nine locales carry this guidance.
The notice exposes no repository paths or raw error text. Showing it or choosing
Retry does not run maintenance; loaded data, authored drafts, paging and source
retirement retain their existing owners.

The host snapshot hashes the complete staged inventory privately within the
existing Git runner's finite resource ceiling. This internal metadata is not
returned through the public read-output limit. History remains in its current
destination with the same capability and access gates. The
[recovery record](../../../../../../docs/implementation/git-tools-read-recovery-20261012.md)
separates repository probes, source checks and installed-app acceptance.

## Opt-in merged remote branch cleanup (2026-10-10)

More > Remotes reuses the reviewed deletion form for one candidate and an
explicit base on the same remote. Inspection pins both full refs/OIDs, the exact
remote destination and its known unprotected candidate policy revision. It
requires locally available commit objects proving the candidate is an ancestor
of the selected base; it never fetches automatically. Missing/unknown/protected,
unmerged and same-branch observations explain why review is unavailable. The
existing destructive sheet includes the exact candidate, base and policy.

The independent `gitToolsRemoteBranchCleanup` negotiation and trusted host
qualification default OFF. Three authored fields survive disclosure and temporary
withdrawal; review authority does not. Current editor buffers, one-use review,
source/Owner/capability/connection/expiry checks and UNKNOWN recovery share the
existing deletion owners. All nine locales include eligibility and recovery copy.

Retained Push already publishes the current branch and establishes first-push
upstream through its existing owner. A new arbitrary-ref publication action,
remote tag deletion and bulk cleanup remain unavailable. This bounded cleanup is
a qualified opt-in source candidate, pending separate owner release
acceptance and packaged/paired previous-peer acceptance. See the
[dated record](../../../../../../docs/implementation/git-remote-cleanup-20261010.md).

## Reviewed remote deletion candidate (2026-10-10)

More > Remotes composes an independent remote branch deletion form through the
existing native Git model and SDK. It first inspects the exact named destination
and full ref, then reviews the branch OID and that destination's unprotected policy
revision in the existing destructive sheet. Unknown/protected policy or an absent
branch grants no effect. Policy editing remains a separate explicit workflow.

The `gitToolsRemoteBranchDeletion` flag and host qualification default OFF. The
form reads current editor buffers, keeps drafts across disclosures and capability
changes, and retires review across source, project, base/family capability, Owner,
connection, activity and expiry changes. Restoring eligibility needs fresh
inspection. A submitted review is consumed; uncertain results never retry.
All nine locales contain the exact deletion review. Local branches, files and
manual commit drafts keep their existing owners.

This is an opt-in source candidate requiring separate release acceptance and
packaged/paired-client verification. Bulk cleanup and a new arbitrary-ref publication action remain
unavailable; retained Push still publishes the current branch. See [the current check record](../../../../../../docs/implementation/git-remote-deletion-20261009.md).

## Remote protection candidate (2026-10-09)

More > Remotes composes explicit Owner inspection and protection decisions for
the exact remote name, canonical destination identity and full branch ref. The
observed decision can be unknown; local unprotected decisions grant no remote
authority. Saving requires an exact, fresh review and leaves the remote branch
intact. This flag grants no deletion or cleanup; the independent deletion candidate
requires separate negotiation and a fresh deletion-purpose review.

The separate `gitToolsRemoteProtection` capability defaults OFF. It requires
live Owner authority, actual registered source/lifecycle owners and host admission.
Project/workspace withdrawal, restoration, authority/capability changes and stale
guards retire the review. Editors and status drafts survive disclosures and
capability changes; admitted saves consume review before dispatch. Unknown results
require fresh inspection. All nine locales contain the exact destination/ref/OID
review. Existing local policy and v0.1.6 workflows keep their contracts.

This is a separately qualified source candidate, pending release acceptance and
packaged/paired-client verification. See the [implementation record](../../../../../../docs/implementation/git-remote-protection-20261009.md).

## Tag publication candidate (2026-10-09)

More > Tags composes an explicit remote inspection, then a review of the full tag
ref, exact local object and remote name through the existing confirmation sheet.
It reads live editor buffers at each action; partial edits cannot submit an older
valid value. Source, repository, authority, connection and expiration changes
invalidate review. Drafts survive capability withdrawal. A mutation consumes its
observation; failures and uncertain effects need a fresh inspection. Existing
remote tags are preserved and no deletion or overwrite control is offered.

The optional `gitToolsTagPublication` capability defaults off at the host. Nine
locales share the existing native-tools copy owner. Local tag creation/deletion,
paged refs, retained parent drafts and other repository actions keep their entry
points. This source candidate requires separate release acceptance; unavailable
code is not delivered functionality. The [dated record](../../../../../../docs/implementation/git-tag-publication-20261009.md)
records current checks and the separate packaged/paired-device requirements.

`index.ts` is the feature entry point. The repository panel composes
`GitToolsWorkbench`, `useNativeGitModel`, the operation-sheet adapter and History
commit actions. It keeps the existing BranchSwitcher, Git actions, PR/MR and
Worktrees owners.

The injected `GitToolsPort` provides snapshot, diff and execute calls. The runtime
adapter uses the existing workspace SDK methods; every mutation sends the reviewed
HEAD and state token. Hunk actions send only host-issued IDs and diff tokens.
No client patch construction, terminal RPC or alternative Git engine exists here.

Main Changes exposes independent working/staged file and hunk staging plus a manual
index-only commit. Git tools > Branches provides creation, rename, guarded deletion and
merge/rebase sheets. Stashes provides save/apply/pop/drop. More contains local tags,
reflog recovery into a new branch and remote management. History adds cherry-pick,
revert, reset, branch creation and tag creation. Merge-commit replay requires an
explicit valid mainline. Conflicts use the existing editor; staging marks resolution,
then Continue uses the host sequencer. Destructive operations require review sheets;
hard reset, forced branch deletion and aborting rebase require acknowledgement.

Supporting computers also expose Select lines, with only host-issued changed-line
IDs selectable. Context stays read-only; changing the diff token or authority
retires selections. Stage/Unstage selected lines preserves other index work.
Working discard requires review: selected changes leave unselected text intact;
tracked-file discard restores the current index, while untracked-file deletion
requires explicit acknowledgement. These independent capabilities are omitted on
older hosts. A clean tracked working side disables discard.

Only `snapshot.canManageNetwork === true` enables these new fetch and remote
mutations. Missing authority disables them with an Owner explanation. Existing
Pull/Push retain their original owner. Older hosts show an update requirement
inside Git tools and offer the existing Explorer Changes from main Changes,
retaining the other repository destinations.

Section/review state uses the existing workspace tab store. Authored commit drafts
use the session-local `gitCommitDrafts` store keyed by computer/workspace; they
survive retained tabs, Help and desktop/compact adapter remounts, but are not disk
storage. Successful commits clear only the exact submitted unchanged draft.
Sheets validate live editor values, including edits not yet delivered as React
state. Failed operations preserve values. Hidden activity pauses owned reads;
leaving Changes pauses diff reads. Scope and authority epochs reject late reads
and mutations. Whole-repository denial purges loaded source while preserving
authored drafts; path denial clears only that file's diff.
Review-open intent is persisted separately from path/side: compact adapter remounts
retain the review, and All files keeps it closed without dropping selection.
The complete review scrolls within its available height above the pinned composer.

Pure tests cover validation, host-addressed hunks, request lifetimes, authority
retirement, actual SDK error codes and draft bridges. Browser tests use shared
React Native web controls, real Amble palettes and production translation resources.
Parent-owned receipts under `output/git-native-tools-20261008/ui` bind checks to
input hashes, duration and raw logs. Browser rendering is separate from real-host
execution, installed desktop and physical-phone acceptance.
The parent-owned `ui-native-lines-e2e-03` receipt passed with stable inputs in
145.544 seconds, exercising real GUI partial stage/unstage/restage, compact
review/draft retention, review-before-discard, exact index/working bytes and
untouched other staged/working files. This is real-host browser acceptance for
those recorded inputs, not installed or physical-device acceptance.

Paged Recent stays in the existing History destination. Native history, blame,
comparison and immutable commit details each require their own negotiated flag;
older hosts retain the legacy list, and legacy Ahead remains available when native
classification is unknown. Search covers loaded pages only. The retained window
holds at most 1,000 entries, with explicit continuation instead of silent eviction.
File history uses a scoped path and optional rename following. Blame identifies the
historical path/OID, preserves its line range and returns through the original
commit, selected file and merge parent. The bounded list has a named, focusable
scroll owner; browser tests exercise real wheel and Tab/End input.

Commit details use host-provided root/parent metadata and the existing parsed
DiffDocument and layout preference. Null counts remain unknown; denied reads are
distinct from empty comparisons. Branch comparison lives inside Branches, reads
the actual merge base and offers no mutation. Its per-path diff does not claim a
combined rename patch. Scope, query, client and full authority identity fence
source before passive effects; reads require the existing workspace write authority.

`ui-native-reads-e2e-01` exited successfully in 188.62 seconds. Its disposable real
repository proves GUI paging/search to a root beyond the legacy/first-page limit,
parsed root detail, explicit merge-parent comparison, file-history rename following,
blame/commit return, read-only three-dot comparison, compact selected context and
manual-draft retention. HEAD, staged blob bytes and tracked working-file bytes remain
unchanged. Binary/null-count behavior is covered by renderer/host tests, not that GUI
fixture. The receipt records one unrelated broad-scope drift in
`features/file-previews/reader-chrome/copy.ts`; qualification remains with the parent evidence owner.
This is browser execution against the real host, not installed desktop, physical
scrolling or full platform/parity acceptance. Blame appearance retains an open review
item: a final partially visible row in the intentionally bounded scroll viewport.

Structured replay planning, reviewed execution and conflict-version controls are implemented;
Continue, Edit, completion, restart and abort still need full workflow acceptance.
Real-host stash detail/recovery UI acceptance, submodules, LFS and new push/pull controls remain pending. This feature
is not full GitDesktop parity. See the parent-owned
[implementation inventory](../../../../../../docs/implementation/git-native-tools-20261008.md)
and [design record](../../../../../../docs/design/git-native-tools-20261008.md).

## Completion and model lifecycle (October 8, 2026)

Review-only navigation pauses or resumes diff work while keeping the loaded repository snapshot and authored draft. Actual hidden, disconnected, denied, replaced and unmounted scopes retain their existing retirement behavior.

A confirmed action delivers its authoritative snapshot and optional replay state through the model's current source/operation epoch. Acknowledged success settles before optional refresh completes; that refresh retains its read-lifetime, error and denial handling. The operations owner closes only the originating confirmation, so an obsolete callback cannot clear a replacement review.

Focused model and actual operations-owner browser checks qualify this source change. Full replay Continue/Edit/completion/restart/abort and packaged Electron acceptance remain pending. The recorded Node GUI attempts and earlier failures are retained in the release ledger; this guide does not declare full repository parity.

## Immutable stash details and reference recovery (4A)

Stashes keeps the existing save/apply/pop/drop owners. Independently advertised detail support adds Review stash in the row menu; candidate support adds Find lost stashes. Recovery itself requires its separate effect capability. Missing flags add no controls or inferred permission. Immutable OID, component, path and return intent are persisted per repository workspace; no mutable stash index is guessed for absent or ambiguous membership.

Details show the host's actual base-to-index, index-to-working and untracked third-parent/root provenance, explicit absent components, nullable metadata and existing read-only DiffDocument/preferences. Bounded recovery pages retain their own opaque host token and show incomplete coverage, actual inspected count and expiry. Recover stash reference is an explicit guarded confirmation; it does not apply files, restore the index or delete the source object. Its authoritative result is delivered behind the existing source/operation epoch.

An open recovery review rechecks its live scan/source/candidate/capability at submit and disables at expiry with an explanation. A submitted unknown result requires inspection before another attempt; cancel and a fresh review remain available. Subsequent refresh and source retirement keep their existing owners. These components use the same React Native source on Android and iOS; Git execution stays on the selected desktop host.

Focused actual renderer evidence qualifies desktop/compact controls, canonical parsed diff, denial and retirement, independent gates, exact guarded submission, live expiry and unknown-result handling. Twelve light/dark captures at 1100/390 widths are recorded under output/git-native-tools-20261008/ui. This is injected-port renderer/source evidence, not full-app effect GUI, installed Electron or either physical/native mobile client's acceptance. The parent owns current artifact/host qualification and broader remaining scope.

## Paged refs and local tracking (4B source)

Branches composes independently negotiated reference pages, retaining the top BranchSwitcher as the checkout owner and the existing comparison/rewrite actions. More keeps Tags and Recovery in their existing disclosures. Paged metadata identifies full refs, actual ref objects, nullable peeled commits, configured/missing upstreams, observed divergence and path-free worktree occupancy. Unknown protection remains unknown and grants no cleanup or network authority. Reflog entries use the host's immutable OID and opaque entry/page identities; reference queries validate the actual editor text.

A tracking review retains its branch and selected upstream across pages from the same observation, pins both object IDs and refsToken, and submits the reviewed HEAD/state guard through the existing model. A changed read source or observation blocks the review; hidden sheets preserve authored selection without remaining visible. Unknown or failed attempts keep the review and require inspection before another submission. The operation notice appears inside the sheet. Missing independent flags retain legacy lists and add no tracking controls. Fetch, Pull/Push, account authority, History, Worktrees and manual commit drafts keep their owners.

Focused selection/form units, formatter/lint and strict public-type checks are recorded under the task output. Targeted renderer receipts cover actual refs/tracking controls, source and token guards, unknown-result handling and the corrected unborn/Unicode-ref cases. The compact web counterpart exercises normal wheel scrolling, the real upstream picker and keyboard-focused submission; nine light/dark captures have exact dimensions and hashes. Earlier failed attempts remain recorded. Full-client tracking effects and Android/iOS installed/device acceptance are still open.

The first full-app stash acceptance reached immutable listed detail and its painted canvas, then failed an inappropriate DOM-text assertion before recovery. The corrected GUI03 reached both exact correlated canonical diffs and inspected canvases, then acknowledged one recovery of the selected stash reference. Exact HEAD/index/tracked and untracked bytes, the absence of the dropped third-parent file, source object and compact authored draft were preserved. The overall attempt still failed: its final source-retirement setup sought an obsolete lost-candidate row after recovery. Runtime inputs all matched; broad source drift was limited to two uncomposed submodule files. The effect and separate project-retirement scenarios now preserve these assertions independently; neither a rerun nor full acceptance follows from this fixture split.

## Registered worktrees and locks (4C)

The existing Worktrees destination and workspace navigation/New workspace owner compose independently advertised registered metadata. Only host-admitted registered rows are shown; omitted external worktrees, missing targets and nullable dirty status remain explicit. Older hosts retain the existing list. Archive/restore remain in their existing workspace lifecycle owners; no prune, filesystem discovery or path authority is added.

Lock and reviewed unlock require their separate capability, exact opaque target and worktrees token, and the existing outer HEAD/state guards. An open review checks current source/page/target registration and authority; source replacement retires it. Failed or unknown attempts require a fresh inspection without retry. Hidden reviews preserve their state, and successful acknowledgements settle through the existing originating-confirmation fence before optional refresh.

Five selection units, three diagnostic units and scoped types/lint qualify the current source. The initial ten actual-control cases retain their input-specific evidence; seven focused cases additionally cover registered unmanaged targets, ambiguous registrations, unavailable commits and four themed compact-scroll captures. All eight current images have verified dimensions and hashes. Current public-type and architecture checks pass against beta131 and the final nine-locale worktree copy. The host's emitted Node lock/unlock proof is distinct from full-client GUI, installed/native desktop and Android/iOS device acceptance, which remain open.

The current owner acceptance schedule prioritizes Windows and actual Android. Mac and iPhone physical testing is deferred to the completed-app follow-up; it is not a current pass or hardware blocker. Shared iOS source and existing permission/peer guards remain required.

## Repository-local settings (isolated expansion)

In the isolated v0.1.8 expansion, More adds a retained Repository settings disclosure only with
the host's optional settings-read capability. The five canonical keys show repository-local
and applicable worktree observations separately. Unset, duplicate, invalid and unavailable
facts remain distinct; global and included values have not been read.

The independent write capability permits an editor, then a separate confirmation. It pins
the exact authored value or explicit removal, settings token, page/source, expiry and current
HEAD/state guards. Writes affect repository-local configuration only. Worktree overrides,
included/global configuration and unrelated manual commit drafts retain their existing owners.
Hidden disclosures preserve authored text and pause reads. Metadata denial purges only the
originating settings page/review; unknown results require a fresh inspection before another
send. Late completions cannot close a newer source's confirmation.

The evening continuation prepared this worktree and ran the inherited focused
model/pager/diagnostic/selection checks, nine-locale checks, actual settings/tag
renderer cases, scoped style and dependent types. The dated tag record and release
ledger retain exact inputs and failed attempts. Host settings admission remains
denied; renderer/source evidence does not qualify a settings effect or installed
runtime. The source scaffold is preserved alongside the tag slice.

### Repository settings continuation — October 10, 2026

The retained settings editor now preserves origin-bound authored values across
capability/connection retirement, including unpublished IME text. Reviews retire
with authority; successful editor cleanup cannot restore its submitted draft.
Live values, expiry, current page/source/HEAD, unknown-result inspection and late
acknowledgements retain the existing confirmation/model owners. All nine locale
resources are reused. Twenty-one actual renderer cases include full-workbench
compact wheel access to the final setting/editor; ten settled themed captures
have frozen hashes. Host settings source qualification is separately recorded in
docs/implementation/git-repository-settings-20261010.md. Ordinary composition stays
default OFF; Main, installed, paired and release acceptance remain separate.

## Parent-recorded submodules (source composition)

More adds a retained Submodules disclosure only when the selected host advertises the independent details capability. The scoped pager shows the host's recorded, index and checked-out commit identities, initialization and dirty/conflict facts, actual observation count and opaque paging. Missing or denied metadata remains distinct from an empty page. Hidden disclosure reads pause; parent commit drafts keep the existing owner.

Local checkout needs its separate effect capability. Recorded-commit and index-commit reviews pin the exact module identity, modules token, eligible target OID, read source/page and existing parent HEAD/state guard. The review explains the child's detached checkout and parent preservation. Dirty, conflicted, absent or unavailable targets remain disabled with a reason. Source/capability changes block old reviews; failed or unknown submissions require fresh inspection and are not resent automatically. An acknowledged current operation closes its own review before optional scoped refresh.

Current source review accepts scoped unknown-result guidance in the main repository notice and retirement of the originating page after an execute-time metadata denial. The denial leaves unrelated parent diff and draft state intact; late responses cannot restore the retired page. Twenty-eight affected model, pager and diagnostic cases, strict beta132 consumer types, lint and architecture pass. Sixteen actual-control renderer cases have separate input-bound receipts, including the main-notice/cancel and execute-denial regressions; this is not a single all-suite result.

Eight light/dark desktop and compact images have verified dimensions and hashes. Two targeted cases now prove normal scrolling to the compact review's final line, with fresh light/dark captures; the earlier failed fixture attempts remain retained. This is shared React Native presentation for Android and iOS, not actual host checkout, Windows/Android full-client or installed acceptance. Initialization, adding/removing modules, URL/branch edits, remote-tip updates and recursive/network operations are not provided by this local-checkout family. LFS qualification remains separate from this local-checkout family.

## Local branch protection (isolated continuation)

More > Local branch protection composes the existing typed SDK, repository model,
policy runtime and confirmation owner only with `gitToolsProjectGitPolicy`.
An Owner explicitly inspects one authored full local branch ref, reviews its
project and protected/unprotected/unknown decision, then saves one revision-bound
CAS while retaining every other decision. Unknown removes that explicit record.
The scope covers local deletion and renaming, including the destination name;
remote policy and all other mutation owners remain independent.

Authored ref/status survive disclosures and connection retirement in the owning
repository model. Reviews do not: source/capability/authority replacement,
unpublished edits, expiry and late responses retire them. An uncertain result
requires inspection and is never resent automatically. All nine locale resources
include the workflow. Chromium tests and settled compact/desktop light/dark
captures qualify renderer source separately from installed or paired-device
acceptance; current results live in the local implementation record and ledger.

## Requested-file LFS details (source composition)

The existing Changes file menu adds LFS file details only with the independent read capability. It requests that exact selected path through the existing scoped read owner. Closing the sheet returns to the retained file selection, side and manual commit draft. Parent activity, source/client/query replacement and authority retirement retain their existing read fences; this inspection never executes a Git mutation.

Index and working facts are shown separately: reported repository-local filter attributes, immutable index object and mode, pointer validation and extension facts, exact decimal sizes, and complete versus bounded working-content hashes. The host's content classification is preserved. Missing, conflicted and nonregular states do not become successful empty content. The page states that no network was contacted and tool availability remains unprobed; it offers no hydration, installation, filter execution or network action.

Current production source passes focused formatting, lint, strict beta133 typing and independent source review. Thirteen LFS actual-control cases have input-specific passing receipts, including exact requested paths, hidden retention, denied and retired reads, distinct index/working facts, bounded hash wording and no mutation. Two fixture cases initially failed on absent-element and ambiguous-Close locators; their narrow corrections now pass, and all failed attempts remain recorded. Eight current LFS images have verified dimensions, hashes and creation times, with appearance and full compact control reachability assessed separately. Published DTO/SDK and host source qualification do not establish composed full-client, installed Windows or Android acceptance. Broader LFS effects remain with their existing host/network owners.

## Archived workspace recovery entry - October 10, 2026

Worktrees > Archived workspaces uses the existing scoped read/pager owner behind
the independent default-OFF gitToolsWorktreeArchiveManagement flag. Registered
same-project metadata omits paths. Review recovery opens the existing workspace
route without restoring or deleting. Actual fresh managed/unlocked linked rows
compose useWorkspaceArchive's dirty-safe confirmation and fingerprint owner.
Retained panels preserve pending archive and selected work through disclosure;
revocation retires confirmation authority. All nine locales and real desktop/
compact light/dark browser checks are recorded in
docs/implementation/git-worktree-archives-20261010.md. Older peers retain active
Worktrees/New workspace. Installed/paired and enablement remain separate.

## Reviewed remote tags - October 11, 2026

Tags extends its existing disclosure with independent remote tag protection and
reviewed remote tag deletion flags. Local tag create/delete and publication keep
their owners; Remotes keeps branch policy/deletion/cleanup. The existing SDK,
parent-scoped draft namespaces, policy/deletion models, editor buffers and native
confirmation sheet own both forms. Static remote-policy-presentation copy selects
the family without introducing another state or workflow owner.

Authored remote/ref/status survive disclosure and temporary withdrawal; review
authority retires across source, Owner, connection, capability, expiry, unpublished
edits and late responses. Deletion requires explicit acknowledgement and pins the
remote destination, full tag ref, unpeeled OID and unprotected policy revision.
UNKNOWN is never resent automatically. All nine locales contain the review and
recovery text. Twenty-three actual themed browser cases and eight desktop/compact
light/dark captures are source evidence; the shared Switch's supported Enter
activation retains acknowledgement. Prior Space activation failure is retained.
Host qualification remains default OFF. See docs/implementation/git-remote-tags-20261011.md
for source evidence, pending review and separate installed/paired acceptance.
