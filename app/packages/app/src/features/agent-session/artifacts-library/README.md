# Artifacts library

Open artifact previews, including loading and denied-read recovery sheets, close
after five minutes without interaction. Their existing preview owner retains
reading, retry, download and dismissal. Browsing the catalog does not reset an open
preview's clock. See [retention and checks](../../../../../../docs/implementation/preview-idle-close-20261005.md).

The Artifacts sidebar destination at `/artifacts` displays a responsive grid of saved
conversation artifacts across connected
computers, projects and workspaces, including archived conversations. Initially it renders
up to 25 discovered saved references in the selected **Time frame**, ordered by latest
saved reference. The always-visible
selector offers **Last 30 days** (default), **Last 60 days**, **Last 90 days** and
**All time**, based on the latest saved-reference timestamp. One **Find more** resumes
saved-history discovery from its held position, finds the remaining references in
the selected range and reveals all known results in the list view. Search, filters,
favorites and order survive. Sparse histories can produce fewer than 25 initial
results; Find more still searches their full remainder. Choose All time to include
references older than 90 days.
The initial 25 use real thumbnails. After Find more, every result uses a compact
row with a file-type icon, name, project, workspace, computer, artifact
category and saved-reference timestamp. The source conversation title is omitted;
its action still opens the exact saved conversation reference. Workspace names
truncate with an ellipsis to use the remaining width. Compact rows wrap metadata
within the available width without horizontal scrolling. The expanded list makes
no thumbnail token requests, file reads or document decoding. The icon and actions
stay visible at narrow widths.
Their explicit Preview and conversation actions remain available. Search combines
words from file, project, workspace, computer and conversation names. Computer, project,
workspace and artifact-category selectors can be combined with Favorites. Sort by latest
saved reference (the default), oldest reference or filename. These dates are not file
modification dates. Compact layouts keep the selectors behind a Filters and order
disclosure, preserving selected values while collapsed.

The grid displays actual image content, a fitted first PDF page, first-sheet spreadsheet
cells, document text and cached native video posters on supported updated hosts.
Only viewable cards mount thumbnail readers. Images read up to
8 MiB; documents up to 2 MiB. Unsupported, denied, encrypted, oversized or invalid files
keep their original open/download flow and display an honest fallback. The PDF owner
supplies a decorative, noninteractive rendering mode with no text layer, focus or password
prompt and a 250,000-pixel canvas budget. Spreadsheet thumbnails use the existing decoder;
formulas, macros, links and cell HTML are never executed. Thumbnail bytes bypass the shared
preview cache and are released when their card unmounts.

Video cards request only a bounded PNG through the existing authorized session,
including on relay, and never start playback or transfer the video. The host owns
revision-aware persistent caching and one background native extraction at a time.
Only one poster RPC per client connection is active; hiding a queued card cancels
its unsent work. Expanded rows continue to mount no thumbnail readers. Unsupported
formats, Linux, older hosts and unavailable extraction keep the existing fallback.
See [implementation and checks](../../../../../../docs/implementation/video-thumbnails-20261008.md).

## Published items

There is one list. Items agents publish with `publish_artifact` appear in it beside saved
references, each with a **Published** label, its type, current version and computer. There
is no Discovered/Published switch. Opening one shows the item sheet with its versions,
content, Archive, Restore and Delete (with confirmation); those actions are owned by
`../artifacts/detail.tsx` and are unchanged from the old Published view.

- A published HTML item is a live page. The sheet runs it (`../artifacts/page/`) with
  scripts in an opaque sandbox: no network, no app access, no way to send a prompt. Its only
  message to the app asks for its own saved data, which the computer keeps and bounds
  (`window.amble.storage`). Older versions and archived pages are read-only. Reload reads the
  newest version and saved data again. An older computer runs the page without storage.
- `published.ts` reads each computer's own store (`artifacts.request` `list`, archived
  included) through `../artifacts/client.ts`. Every computer loads and fails on its own: an
  older computer without `features.artifacts` contributes nothing, and a refusal, damaged
  store or lost reply shows a per-computer notice with Retry while the rest of the list
  stays. Revoked access or a connection that stops advertising the store withdraws that
  computer's items. An offline computer keeps what it already listed and reads again on
  reconnection. The host still requires `workspace.write` for every `artifacts.request`
  (`server/authorization/operation-permissions.ts`); the client adds no access.
- The store records no project, workspace or conversation, so a published item never
  matches a chosen project or workspace and has no conversation action. The page counts
  the items such a choice hides instead of dropping them silently.
- Time frame and Latest/Oldest use the store's `updatedAt` (latest version, archive or
  restore). The page counts published items outside the time frame. Name order uses the
  title. Search matches title and computer. Type offers **All published** and one choice
  per published type. Favorites work as for any row.
- Archived published items stay hidden until **Show archived published**, which appears
  only when there are archived items.

## Kept files

`kept-section.tsx` lists each computer's kept files (name, note, computer) above the list, with
Open, Note and Delete. Only the search box filters them. A file is kept from the picture viewer or
from a sent attachment's preview (`../artifacts/keep.tsx`).

## Ownership

- `screen.tsx` composes existing host connections, route focus and preview/conversation
  navigation. A registry-session metadata cache survives route navigation; a bounded
  device-local metadata cache also survives renderer reloads and app restarts. The
  saved computer registry must finish loading before the catalog mounts. Connection
  status changes update the existing catalog rather than remounting and rescanning it.
  Any connection change closes the selected preview.
- `catalog.ts` receives clients through injection. It pages the history directory and
  canonical timelines, including older saved pages, with at most two hosts and one timeline
  request per host in flight, advancing eligible hosts in round-robin order.
  Resumable async generators retain the directory page,
  conversation and canonical timeline cursor at the initial pause. Initial discovery pauses before
  another generator advance once the reference budget is reached, or after 25 advances
  in sparse history. Already in-flight pages can return additional metadata;
  the rendering budget still starts at 25. A paused scan is deliberately unfinished,
  with `hasMore` exposing Find more; its `partial` host status is not itself a read
  failure. Ordinary `load` calls do not resume held scans, including when a newly
  connected computer becomes eligible. A new computer waits for Find more if the
  current reference budget is already exhausted.
  `findMore` removes both initial budgets and resumes held scans until the remaining
  selected-range history is checked, retaining bounded individual requests and two-host
  concurrency. Refresh and a time-frame change retire the old pass and restart at 25.
  Leaving cancels subsequent work and ignores late replies.
  Bounded ranges skip timeline reads for conversations last updated before the
  cutoff. The history directory remains paged through the existing API; unknown
  update dates still get searched. References are filtered by their own timestamp.
  Recent conversations retain canonical pagination through explicit Find more because
  cursor order does not guarantee timestamp order. Changing the range retires the old pass, ignores
  late replies and checks the newly selected range once. A narrower successful
  pass preserves older cached metadata for later widening; denials still withdraw
  all affected host metadata. Refresh uses the selected range.
  With no cached references for a computer, each real timeline page publishes its
  discoveries immediately; All artifacts grows as references arrive. Leaving or losing
  the transport retains authorized discoveries as explicitly partial session metadata.
  They are checked again on reopening and never represented as a completed scan. With cached references,
  progress keeps that computer's visible entries stable while discovery is active;
  the initial pause merges discoveries into retained metadata without claiming removal
  reconciliation for unread history.
  Each completed computer reconciles immediately, independently of slower computers.
  Status-only progress preserves the entry array and artifact identities. Opening
  the page shows cached references immediately and starts a bounded check after
  the connected handshake; computers beyond the budget wait for Find more.
  A completed check replaces that
  computer's references, adding new ones and removing references no longer found in
  saved history. An unavailable saved account, missing persisted history, a changed
  cursor, request timeout or invalid response marks the affected scan partial and
  continues other conversations. Cached references from an unreadable conversation
  survive; successful conversations reconcile their own references. Interrupted
  directory reads retain discoveries. Attempts and paused cursors belong to the visible page, so reopening checks the cache
  again; status changes within that visit never repeat the attempt. Further retries
  use explicit Refresh; deliberate pauses continue through Find more. Both opening
  and Refresh retain cached metadata while searching, with the current rendering budget.
  A newly connected computer is searched when the reference budget permits,
  without resuming paused scans or rescanning completed computers.
  There is no provider invocation, acknowledgement, filesystem crawl or background
  polling. Session metadata remains immediately available on navigation. After a new
  session, `persistent-cache.ts` restores references only after current host history
  authorizes their conversation, project and workspace. History requests begin while
  storage is loading. Successful scans reconcile removals, partial scans/navigation
  retain authorized discoveries, and denials/removal/replacement retire durable
  metadata. Device storage retains at most 5,000 newest references within a 4 MiB
  character budget. It stores no file bytes, inline images, attachment metadata,
  credentials or transcript content. Corrupt/unavailable storage falls back to the
  live scan. Offline computers in a fresh app session await current authorization;
  those already authorized in this session retain their existing offline behavior.
- `model.ts` composes `agent-artifacts/collection/index.ts`. Discovery eligibility remains
  with the existing artifact collector. Identity separates computers, workspace roots and
  upload/workspace authority. `identity.ts` normalizes separator/dot/root aliases and
  Windows path casing within those existing scopes; POSIX casing and conversation-scoped
  screenshots remain distinct. Repeated references collapse to the newest source
  reference, with the newest canonical sequence breaking equal-time ties in one
  conversation/epoch. Existing favorite aliases migrate without losing favorites.
  Saved read targets and source cursors are not rewritten by identity normalization.
  Each reference retains its exact canonical cursor. Inline screenshot bytes are discarded
  from the catalog and requested again for a visible thumbnail or explicit preview.
- `resolve.ts` reauthorizes the saved reference before opening a preview; actual file reads
  retain the workspace/upload token owner and project filesystem gateway. Denials never
  fall back between authorities. Unrecognized host failures, authentication refusal, removed hosts
  and replacement client authority retire that host's cached results. Replacing an already
  searched client's authority requires explicit Refresh; it never starts an automatic
  retry loop within the current visit; reopening starts a fresh check. A paired
  connection grants no new access.
- `preferences.ts` stores favorite identities on this device. Filters survive navigation
  in memory. No document bytes, tokens or passwords are persisted.
- `library.tsx` owns the grid and controls. Preview and Download compose the existing
  artifact viewers. All artifacts shows the count for the selected time frame, including
  cached or page-discovered references beyond the current rendering budget, published
  items, and results hidden by other filters or Favorites. It is not a total for
  unread history. There is no separate
  count/progress/computer-status text block. Empty/loading/recovery states remain in the
  empty list. Only explicit conversation navigation acknowledges agent attention.
  During loading, existing card identities and result order stay in place; additional
  discoveries append. The initial 25 do not repeatedly replace one another. Search,
  filters, Favorites and order changes still take effect immediately, and a completed
  search applies the discovered saved-reference order. Find more remains visible while
  more cached references or held scans exist and is disabled during the remainder search.
  It disappears when that search finishes. It also remains available when the initial
  sparse search finds no artifacts; that empty state
  offers continued searching rather than claiming that all saved history is empty.

This is a view of saved references, not a backup or an arbitrary file catalog. Shell-created
files need a document link in the assistant reply to be discovered. Deleted or moved files
can become unavailable. Device-local screenshot attachments have the same availability
limits as the chat lightbox. Computers that are offline cannot be searched. First visits
may take time for large saved histories; the empty list shows the initial loading state
until the first saved references arrive, then displays discoveries while searching continues.
All time permits discovery through the full saved history with one Find more action.
Other ranges skip older conversation timelines but still page directory metadata and
eligible canonical timelines through the same initial pause and explicit remainder search.
The existing directory API orders
conversations by their latest update; canonical page order does not guarantee artifact
timestamp order. The first batch therefore contains the latest references among metadata
discovered so far, not a proven global newest 25 across unread conversations and computers.
No host artifact index or new protocol history-fetch limit is introduced, and reduced
discovery work is not a measured production speed improvement. Time-frame
selection survives navigation in this app session. Clear filters returns to Last 30 days
without changing saved favorites.

The [implementation record](../../../../../../docs/implementation/artifacts-library-20261004.md)
tracks behavior retention and validation, including physical-device limitations.
The [latest-25 follow-up](../../../../../../docs/implementation/artifacts-library-latest-25-20261005.md)
records list stability, thumbnail bounds and older-result validation.
The [cache follow-up](../../../../../../docs/implementation/artifacts-cache-20261007.md)
records refresh, navigation, authority and count regressions.

The [live-loading follow-up](../../../../../../docs/implementation/artifacts-live-loading-20261007.md)
records cold-cache publication, effect replay and late-response regressions.

The [stability follow-up](../../../../../../docs/implementation/artifacts-stability-20261007.md)
records live installed-host failures, retained partial discoveries and stable loading.

The [time-frame follow-up](../../../../../../docs/implementation/artifacts-time-frame-20261008.md)
records bounded search, inclusive cutoffs, range changes and themed UI checks.

The [persistent-cache follow-up](../../../../../../docs/implementation/artifacts-persistent-20261008.md)
records durable metadata, authorization, deduplication and reload checks. Thumbnail
bytes still use their existing view-local lifetime and are not persisted.

The [25-reference batch follow-up](../../../../../../docs/implementation/artifacts-batches-20261012.md)
records resumable discovery, Find more, retained behavior and current verification limits.
