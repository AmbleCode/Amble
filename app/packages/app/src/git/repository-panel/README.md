# GitHub panel

The public entry, `index.ts`, registers the singleton `repository` panel and exposes
`RepositoryExplorerPanel` for compact Explorer. Desktop Explorer defaults to
Files · Changes · GitHub. The version 3 layout upgrade appends GitHub once to an
existing Explorer, preserving order, focus, width, hidden state and drafts. An
already placed GitHub tab stays in its pane. A closed tab stays closed until the
user restores it from Explorer's configuration menu or the shared launcher.
Main-pane movement and Guided's developer disclosure remain available.

`panel.tsx` adapts pane context to the plain-props `RepositoryView`. `explorer.tsx`
adapts compact Explorer to the same persisted workspace tab state, without a fake
pane context or a second repository state owner. `state.ts` validates section,
searches, history scope and selected commit. Changes is the initial destination;
saved History, Worktrees, PR/MR and advanced-tool destinations remain selected.
A saved Branches destination resolves to History. An old Git tools > Changes
destination resolves to main Changes while preserving file, side and review-open
selection. History/branch queries, scope and selected SHA survive both migrations.
Files and Explorer Changes retain their sibling tabs and independent owners.

The reference-layout toolbar groups Current repository, Current branch, Current
worktree, Fetch and the existing Git actions in one desktop row. Current repository
routes to existing registered local checkouts on the selected computer. It marks
the current project, including from a linked worktree, and leaves it inert so the
picker never moves away from the selected worktree. The existing guarded
BranchSwitcher retains checkout/stash/restore. Current worktree routes to registered
workspaces on the same computer and project. Current is first; archived, archiving
and other-project rows are excluded and rechecked on selection. Both pickers close
while disconnected or hidden. This control discovers no external worktrees and adds
no project registration or authority.

Identity cells share one icon/caption/value anatomy on existing surface/border
tokens. The repository cell matches the 320-point rail; branch and worktree cells
grow to at most 280 points and truncate long names, which stay in accessible labels.
The Git actions menu retains generated commit and sync. Fetch is its own cell that
names the actual remote and opens the existing reviewed network form only when the
snapshot grants network management; opening it does not fetch. One Refresh control
refreshes the shared native snapshot,
calls the existing checkout action store and invalidates the top selector's exact
server/workspace branchSuggestions cache.
The host clears only that checkout's cached branch
suggestions, including query/limit variants, and waits for a fresh snapshot if an
older forced read is still running. Other checkouts and ordinary cached reads
retain their fast path. Integrated Changes and Git tools omit their duplicate
Refresh button. Refresh does not claim to run git fetch. The dirty action selects
main Changes; Explorer Changes remains available through its existing tab.
Sync status occupies its own row only when the host supplies tracking data or
there is an actionable/connection state to show. Missing status is loading, not
evidence of a detached HEAD. The Changes tab shows the native snapshot's count of
unique changed paths. Where that tab is visible it is the dirty action; the status
row keeps Uncommitted changes only for the narrow destination picker or older hosts.
Git/forge policy, host capabilities, pending state and destructive guards remain
in their existing owners. Archive stays in workspace menus.

Repository/branch/worktree identity, Git actions, Refresh and the separate Git
tools action share the desktop toolbar. Compact widths use one identity chip row
(repository, branch, worktree) and one action row (status chip plus icon-only
actions), retaining the shared 44-point field target. Wide sections without a rail
keep the Changes/History tabs at the rail's 320-point position; older hosts render
that tab strip once. Repository views holds Worktrees, PR/MR and Help; Changes and
History are tabs above the file/commit rail. The wide context row stays underneath
when there is status to show; compact widths put that status chip in the action
row.
Help is a lazy feature-local module at
`help/index.ts`, reached through Repository views > Help. It uses native Amble
controls and a searchable topic rail/detail reader, with an All topics return
on compact widths. Guides currently use original English prose and official Git
manual links. Terminal examples are selectable documentation and never execute.

Help covers everyday Git, merge/rebase and their differences, interactive rebase,
conflicts, stash, cherry-pick, revert/reset, reflog recovery, tags, forge review
and worktrees. Each guide states the built-in page's actual entry points and
which operations require a terminal. It adds no engine, transport or permission.
`RepositoryView` retains the native work view under inactive activity while help
is open, preserving section/search/SHA/drafts; returning resumes that same view.
Help state is scoped to the selected host/workspace and stays local to the view.

The feature composes these owners:

- Changes: the existing native workbench's working/staged files, parsed diff,
  file/hunk staging and manual index-only commit, with supported line/discard and
  file-read actions. It shares the existing model, file/side/review selection and
  computer/workspace draft bridge with Git tools. Main Changes omits advanced
  subnavigation. `native-tools/desktop-files.tsx` shows each changed path once,
  with working/staged/mixed checkboxes, a saved path filter and existing bulk/file
  operations. Conflict rows retain Open to resolve, Mark resolved and file reads.
  The 320-point desktop rail pins summary, persistent description, optional Amend
  controls and the staged-only commit at its bottom; the detail fills the rest.
  The clean state offers real History/PR, Files, available local editor/file-manager
  targets and a sanitized GitHub link when the observed remote is GitHub. Older
  hosts without `gitTools` show an explicit Open Changes in
  Explorer action and an update explanation; the original Explorer owner remains.
- History: `useCheckoutCommitsQuery`, with message/author/SHA filtering over returned
  commits. Rows separate the full subject from author/date metadata and label
  unpushed commits. The complete SHA remains in the selected summary. Selection expands
  the host's file summary in narrow panes; at 760 points it shows a commit rail
  beside `git/commit-diff/CommitDiffBody`, extracted from the existing commit panel.
  Search and scope stay with that rail. The detail area keeps its width when no
  commit is selected and explains how to begin.
  Open commit uses the existing diff preference. Compact opens close Explorer.
- Branch switching: the top Current branch selector is the single entry point,
  using existing searchable bounded local/remote suggestions and
  `useBranchSwitcher` switch/stash/restore guards. The host supports remote-only
  branch resolution through `checkoutResolvedBranch`. The duplicate Branches
  destination is removed; its legacy query remains saved. The former standalone
  list's local/remote/divergence badges and current-first ordering are not part of
  the existing selector; this authorized consolidation does not add them.
  Known detached Git checkouts retain this selector with a Detached HEAD label
  and the actual null current branch passed to the existing hook. Unknown/loading
  status does not offer a detached selector; other shared callers retain their
  default null behavior.
- Worktrees: registered workspaces on the selected computer and project. Current
  workspace is first; archived/archiving and other projects are excluded. Rows
  show branch, dirty/diff/PR data and route through the existing workspace owner.
  Hydrated rows remain visible while disconnected; mutations stay unavailable.
  New workspace uses the existing creation route. External worktrees are not listed.
- PR/MR: existing `PullRequestContent` and `usePullRequestData`, including timeline,
  checks, actions and negotiated setup states. Timeline fetching stays section-active.

Sections mount lazily through `useMountedTabSet`, then remain in `RetainedPanel`.
Nested activity inherits the containing pane or Explorer. The main pane pauses
under the compact overlay; search and commit selection remain shared. Hidden
branch pickers close and queries pause. Dates in this feature are static, so it
owns no clock, polling loop, transport, filesystem gateway or Git executor.

At widths of at least 300 points, Changes and History share the rail's tab strip;
Worktrees, PR/MR and Help remain in Repository views. A separate Git tools action
opens Branches, Stashes and More. Below that width the destination SelectField also
includes Git tools. Desktop uses the existing compact toolbar size; phone touch
targets retain the larger size. Names truncate inside their cells and compact rows
wrap. Both native Recent and legacy Ahead/older-host History use the same 320-point
rail and retain paging, scope/search, commit/file/parent selection, blame return
and the existing diff preference. Inactive retained history scopes omit the tab
header without losing their read state.
Pull request / Merge request uses the full forge-aware label.
Controls use Amble's existing theme and form components. Plain folders explain the
Git requirement without mounting Git sections. Offline/error/loading
states remain distinct from empty results.

The host returns ahead-of-base commits plus ten recent base commits, not a complete
paginated log. Branch suggestions are limited to 200 and old hosts may omit detail
metadata. Existing host permissions and GitLab support are retained.

Main Changes and advanced Git tools compose `git/native-tools` through its public
entry, using `GitToolsWorkbench` presentations `changes` and `tools`. The native
model enables diff review reads only for main Changes; hidden/retired scopes keep
their existing read and authority fences. Advanced navigation state is preserved
while reviewing Changes, and manual drafts keep the existing shared owner.
Newer optional host flags and their default-OFF qualification are unchanged.

| Existing behavior                               | Current destination                                                         | Verification                                                              |
| ----------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Working/staged files, staging and manual commit | Main Changes, existing native model/diff/commit owners                      | Current reference receipts under output/github-desktop-reference-20261013 |
| History/search/selected commit/diff preferences | History, unchanged query/diff owners; additive Commit actions               | Retained state migration and History browser checks                       |
| Branch switch/stash/switch guards               | Top Current branch selector                                                 | Existing BranchSwitcher retained; integrated acceptance parent-owned      |
| Generated commit and Pull/Push                  | Existing Git actions toolbar; Commit tooltip explains stage-all behavior    | Original action owner retained; manual commit browser sends no stage-all  |
| Explorer files and dirty Changes                | Existing Explorer tabs/file opener; GitHub Uncommitted selects main Changes | Older-host fallback and existing owner checks                             |
| PR/MR and workspaces                            | Existing PR/MR and Worktrees; Current worktree quick picker                 | Panel and real-browser routing/filter checks                              |
| Help, shortcuts and saved layout                | Existing Help and repository launcher                                       | Panel/help units; saved-state migration tests                             |
| Drafts across desktop and compact adapters      | Computer/workspace session draft bridge                                     | Draft bridge units and browser retention; integrated E2E pending          |

Native Git tools adds selective file/hunk staging, staged-only manual commits,
guarded amend, branch management, stashes, local tags, reflog recovery and sequencer
continue/abort. History commit actions open guarded replay/reset/create sheets.
New fetch/remote mutations require explicit authenticated Owner projection; old
hosts show unavailable guidance without removing the other destinations.
See [the feature guide](../native-tools/README.md) for APIs, retention, denial
behavior and remaining repository-workflow scope. Fresh parent-owned validation
receipts distinguish browser rendering from real-host and installed acceptance.

The independently negotiated line/discard capabilities add changed-line selection
and reviewed working-tree discard. Tracked discard preserves the current index;
untracked deletion requires acknowledgement. Review-open intent now shares the
existing scoped repository state, preserving compact return and explicit All files
choices. The real-host line E2E passed with exact index/working-byte, other-file,
draft and compact-context assertions; its input-bound receipt is
`output/git-native-tools-20261008/ui/ui-native-lines-e2e-03.json` (145.544 seconds).

Focused checks, exact source hashes, runtime evidence and release limitations are
recorded in [the implementation record](../../../../../../docs/implementation/github-control-panel-20261001.md).
The [2026-10-13 desktop layout record](../../../../../../docs/implementation/github-desktop-layout-20261013.md)
owns current layout validation, the complete retention map and remaining installed acceptance.
The [2026-10-02 readability redesign](../../../../../../docs/implementation/github-panel-readability-20261002.md)
records its concept, behavior retention and current browser evidence.
The [v0.1.6 native help/redesign record](../../../../../../docs/implementation/github-native-v016-20261005.md)
tracks the latest source and validation; the archived Rust extension is not used.

Owner clarification (2026-10-26, latest): phones show the GitHub page with the compact
layout below. It replaces the earlier same-day attempt to omit the tab on phones; the
screenshot-directed request was to make the existing page usable, not to hide it. The
compact Explorer keeps Changes, Files, GitHub and Agents in that order. A saved GitHub
selection still resolves to Files only when there is no workspace, and a non-Git
workspace keeps its existing Files fallback. Saved repository state and desktop
placement are untouched.

## Compact and phone layout (2026-10-26)

Below 760 points, `panel.tsx` renders one compact header instead of the reference grid:
the repository, branch and worktree values share one chip row (each opens its existing
picker), and one trailing row holds the sync status chip plus icon-only Repository
views, Git tools, Fetch, Git actions and Refresh controls. The Changes/History tabs are
one sticky segmented control. The changed-file list or the per-file diff owns the
remaining height and its own scroll. A selected file uses a fixed two-row action bar
(back/path, then Working/Staged and Stage file) above a full-height diff.

The commit form is a pinned bottom bar: summary plus `Commit to <branch>`, with
Description and Commit options behind the accessible `Commit options` disclosure. It
sits after the scrolling area in the flex column, so expanding it shrinks the list
rather than covering it; the compact Explorer's existing keyboard padding keeps the bar
above the keyboard. Wide/desktop layout (760 points and up) is unchanged. Controls keep
44-point touch targets when `useIsCompactFormFactor()` is true, long names ellipsize,
and the header rows wrap instead of clipping under enlarged text or a wrapped action
row. See `docs/implementation/github-mobile-layout-20261026.md` for the retention map
and validation evidence.

GitHub is reachable with Ctrl+Shift+H (Command on macOS), configurable in Settings keyboard shortcuts. The shortcut reveals the existing Explorer view and preserves its saved state.

## Native repository reads (2026-10-08)

`native-history.tsx` composes optional paged Recent in the existing History destination.
The old bounded query remains the older-host fallback and the retained legacy
Ahead owner. Unknown native classification creates no badge.
Search filters loaded pages, path history follows renames only on request, and explicit
older-window continuation preserves selected work. Commit detail uses immutable
host root/parent/file metadata with the existing DiffDocument/preferences. Blame
returns through the original SHA, selected file, parent and line range. Working-file
read menus reveal this same destination. Branches comparison stays inside Git tools
and does not change History search/scope; PR/MR, Worktrees, branch switching, the
existing toolbar, manual drafts and line/discard owners remain in place.

The new `git-native-tools-reads.spec.ts` real-host browser flow passed in 188.62 seconds
(`output/git-native-tools-20261008/ui/ui-native-reads-e2e-01.json`). It covers an older
root beyond the legacy/first-page log, loaded-only paging/search, parsed root and
parent detail, file history/following, blame/commit return, three-dot read-only diff,
compact context/draft retention and unchanged HEAD/index-blob/working-file bytes.
The broad receipt lists only unrelated `features/file-previews/reader-chrome/copy.ts` input drift;
the parent owns its relevance assessment. Separate renderer checks cover binary,
null counts, denial and actual wheel/Tab-End scrolling. Neither browser/capture
evidence nor this README qualifies physical scrolling, installed desktop or full
GitDesktop parity. The bounded blame viewport's partially visible final row remains
an appearance evidence item, without a failing functional scroll gate.

### 4A stash selection retention

Git tools → Stashes now composes immutable details and bounded lost-object recovery behind their actual independent host flags. The repository state stores stash OID/component/path and review/recovery return intent without touching manual commit drafts, History state, existing stash actions or pane preferences. Scoped reads inherit retained-panel activity and retire on host/workspace/authority changes. An expired or unknown recovery review cannot repeat without inspection; the current confirmation closes only after an acknowledged current-source result.

Focused model/state and actual desktop/compact renderer checks are recorded in output/git-native-tools-20261008/ui; full-app stash effect acceptance is still separate. Both Android and iOS share these source paths, with their installed/device/previous-peer gates open. Existing full replay and packaged runtime acceptance remain unqualified.

### Registered worktree composition

Worktrees preserves the existing registered workspace row navigation, current selection, New workspace destination and older-host list. An independently supported metadata page now composes through the native-tools public entry, and separate lock support adds reviewed opaque-target operations. Missing targets cannot be opened; external omission grants no registration or filesystem access. Create/archive/restore remain with the existing workspace lifecycle owners. Scoped read/operation lifetimes and authored commit drafts are retained; actual renderer/host Node proof and full-client/native acceptance are recorded separately.

### Worktrees archive/recovery reachability

The qualified Owner archive disclosure composes the native-tools public entry,
existing useWorkspaceArchive and known archived workspace recovery route. It
retains active/archived view state and pending archive across disclosure, keeps
New workspace/navigation/manual drafts, and requires fresh present managed
unlocked linked metadata for archive. Opening recovery is read/navigation only;
the existing recovery screen owns explicit restoration. Old hosts retain active
Worktrees without dispatch. See docs/implementation/git-worktree-archives-20261010.md.

## Screenshot-directed continuation (2026-10-13)

The owner supplied a GitHub Desktop screenshot after the initial layout checkpoint.
The source now follows its toolbar, Changes/History rail, bottom commit form and
large diff/empty detail arrangement, using Amble tokens and existing operation owners.
The owner-requested Opus cleanup pass refined density, alignment and states without
changing operation owners. Its `opus-*` receipts are in
`output/github-desktop-reference-20261013` and its new captures in `opus-captures`
there. The opus-history01 run replaced 14 earlier images in other capture
directories; the originals are unavailable and their receipts are retained. See
`opus-pending-ledger.md` and `superseded-captures.json` in that directory.
Current checks/captures and the output-only integration record are in
`output/github-desktop-reference-20261013`. The initial layout record and failed
full-app Workspace unavailable attempt remain historical evidence; they do not
qualify the current source or installed app. No packaging or installed acceptance
is part of this next-build source release.

## Dependency alerts

Repository views > Dependency alerts opens the optional Owner-only GitHub
Dependabot workflow through features/dependency-alerts. Opening does not refresh
or sign in. Explicit refresh reads this checkout's github.com origin through the
current host GitHub CLI identity. Alert severity and upstream state are separate
from unassessed project impact. Prepare and Add to conversation each re-read the
source; the latter appends an editable unsent draft through the existing owner.
Older hosts, missing CLI/sign-in and unavailable repository security access have
explicit recovery states. All existing repository destinations and saved state
remain reachable. See the feature README and further-workflow implementation
record for validation and provenance; fixture screenshots are not live GitHub or
installed-device acceptance.
