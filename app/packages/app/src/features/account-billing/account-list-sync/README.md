# Account list sync

General Settings exposes **Sync chat and workspace lists**, scoped to this device.
It is enabled by default. Chat visibility syncs through the connected host;
pins and list order use the Amble account service when signed in.
The setting is local; turning it off never changes another device's preference.
The General row uses one sentence for ordinary signed-out, checking and up-to-date
states, distinguishing connected-host chat sync from signed-in account pins/order.
Off, syncing, account errors and local-save warnings retain their existing feedback;
the switch and all sync/data owners are unchanged. The setting browser suite checks
the single explanation, accessible description, toggle and warning precedence at
320/390/1280px in both themes.

Updated Hosts also synchronize sidebar expansion, grouping and filters through
`sidebar-sync/index.ts`. The existing sidebar-view, collapsed-section and named
project-group stores remain the UI owners. Their watcher runs while enabled even
offline, persists stamped edits, and forwards accepted stamps unchanged between
connected Hosts. First use seeds an empty Host; an established Host supplies its
saved preferences. Disabling keeps this device's current view and stops capture
and exchange. Re-enabling consumes shared state; edits made while disabled are
not uploaded to established Hosts. An empty Host can still seed existing local
preferences on first use.

`sidebarSync` is optional and requires the updated Host daemon and its existing
Owner authority (`daemon.manage`). Restricted developer/app-only sessions receive
neither the capability nor global presentation data. Old Hosts keep existing
chat/account sync and local sidebar behavior. Once this device has joined shared
sidebar state, absent computers/labels no longer erase saved filters; local-only
devices retain existing catalog cleanup. Cleanup waits for policy hydration.
The phone's computer selector, primary-navigation expansion, drafts, pane layout,
selected work and running tasks remain with their device-local owners.

The bounded protocol is `@getpaseo/protocol/sidebar-sync` at beta.152. Higher
logical clock, then source ID, resolves a field conflict; null retains a deletion.
Named project groups are one atomic field. Local persistence has a separate 4 MiB
budget and retains the previous durable envelope on refusal, with the existing
Settings save warning. Host persistence/authorization belong to the
[server feature](../../../../server/src/features/navigation/sidebar-sync/README.md).
See [scope and verification](../../../../../../docs/implementation/sidebar-sync-20261016.md).

The authorized host directory supplies existing and newly created workspace-root
chats whether list sync is on, off or signed out. A missing account chat entry
means no visibility choice has been made; it never implicitly closes that chat.
The host is the source of truth for shared chat visibility. Explicit opens and
closes go to its authenticated agent metadata RPC, then its directory broadcast
updates participating devices. Account open/hidden entries, including cached
and signed-out backup entries, cannot close or reopen chats.
Closing an ordinary chat's tab archives it(see agent-lifecycle.md), and
archiving applies on every device. Archive finished agents does the same for every
finished chat except Bot chats. Closing a Bot chat's tab only dismisses the view. When sync is off, those dismissals stay on this device
and survive reload; new chats continue to appear. Same-workspace subagents retain their
existing track and manual-open behavior.

## Scope and retention

| Existing capability                                         | Owner and synced presentation                                                               | Verification                                |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Open/close agent tabs                                       | Workspace layout gestures → host metadata persistence → authorized directory broadcasts     | host sync/intent/metadata and browser tests |
| Pinned chats                                                | Existing workspace pin sets, per host/workspace                                             | lists tests                                 |
| Project/workspace lists                                     | Sidebar order store: project order, pinned projects/workspaces, per-project workspace order | schema and list adapter tests               |
| Drafts, panes, terminals, app previews, files, active route | Remain with their existing device-local owners; no content or pane structure is serialized  | draft/terminal retention tests              |
| Archive, Close finished chats, Stop                         | Existing host lifecycle and confirmation owners; still global host operations               | unchanged; see agent-lifecycle.md           |
| Settings search                                             | General row key and explicit reveal anchor                                                  | settings-search-index tests                 |

Disabling sync keeps the currently displayed lists as the device's independent copy.
Signing out or switching accounts restores independent pins and order captured
before that account became active. Pending edits and the last confirmed account
snapshot are persisted separately per account, per the durable storage rules below. They
cannot apply to a different account. Re-enabling consumes the account's current lists;
edits while disabled do not upload. The first connected device seeds a new empty account
record. Host chat matching remains available while signed out or the account
service is unavailable. Older clients retain the legacy account wire fields and
their existing behavior; updated clients consume only pins from those entries.

## Host chat visibility

`host-chat-watch.tsx` composes the hydrated layout/session stores, with no account
requirement. `host-chat-sync.ts` sends only explicit gestures, serializes writes
per host, and suppresses outgoing writes while applying host state. Hydration,
directory reconciliation, tab moves, and a missing chat are never close gestures.
Moving a chat to a new window persists a separate local source exclusion.
A detached window applies shared closes but never opens a chat from the host list, and
runs no account list exchange: both would copy chats shown in other windows into it.
Host refreshes respect that placement; explicit reopen clears the exclusion.
The legacy account projection still reports a moved chat as open, so the source
window cannot close it on older account clients.
New root chats default to visible; subagents without an explicit shared visibility
choice retain their track/manual-open behavior. Archived history keeps its owner.

The host persists `lyre.chat.visibility` as a bounded JSON label containing a
boolean and a change id through the existing `update_agent_request` contract.
The host's agent lifecycle lane orders writes; live and stored-only records both
broadcast only after persistence. No provider is resumed, archived or stopped.
No RPC permission is broadened: the existing host authorization still decides
who may update metadata, and app-only viewers have no agent directory access.

`host-chat-store.ts` persists unsent gestures separately from account snapshots.
An offline retry addresses the exact host/workspace/agent and keeps a newer local
reopen ahead of an older acknowledgement. Responses from a replaced client or
after disposal cannot clear pending work. Acknowledgements that precede their
directory delivery do not briefly reopen a closed tab; the next host visibility
change releases that acknowledgement fence. Disabling sync retains local
dismissals; re-enabling consumes the host state and does not upload gestures made
while disabled. Drafts, focus, pane structure and non-agent tabs stay local.

## Ownership and authority

`index.ts` is the UI entry point. `watch.tsx` owns hydration, account checks,
subscriptions and disposal. `engine.ts` owns one in-flight exchange, debounce,
backoff and per-entry pending edits. `lists.ts` composes existing store actions;
remote pins wait for the exact agent/workspace to appear in an authorized host
session. Incoming state never pairs, navigates, archives, stops or grants access.
Last-known account pins/order replay after authentication and reconnect; unavailable
host entries stay deferred. Chat visibility comes exclusively from the host.

`transport.ts` uses the native/browser account runtime or optional Electron Main
bridge. Main authenticates its trusted main-frame sender before dispatch, binds
the expected user to its current session, and fences the response after account
switch/revocation. The bearer remains in Main. Older preloads without this optional
bridge report unavailable and retain ordinary local use.

The additive protocol contract is `account-list-sync.ts` at `0.9.7-beta.68`.
`supabase/account-list-sync.sql` defines a bounded authenticated RPC; it infers the
account exclusively from `auth.uid()`, locks its row and atomically merges absolute
per-entry patches. Unrelated concurrent edits survive. Conflicts on one entry use
server arrival order, including offline retry. Client bodies contain identifiers,
list ordering and visibility only, including the existing opaque sidebar keys;
there are no messages, drafts, credentials or project files. Bounds are 2,048
entries / 256 KiB per account and 1,024 identifiers per ordered list.

Both sides measure that 256 KiB the same way: canonical **compact** JSON, counted in
UTF-8 bytes. `supabase/account-list-sync.sql` computes it with
`public.jsonb_compact_length`, which recurses on `jsonb_typeof` and reuses the server's
own scalar rendering, rather than counting `jsonb::text`. The old `jsonb::text` measure
added whitespace after `:` and `,`, so it was always larger than what the client sent; a
1,529-entry payload measuring 242,421 client bytes was refused at 262,297 server bytes
even though it was under budget. Capacity went **up** when the measures were aligned. The
entry-count bound is independent and still binds first for short identifiers.

## Local persistence is not the network budget

`storage.ts` owns the envelope. Local write budgets are separate from the network's:

| Bound                               | Limit    | Applies to                                 |
| ----------------------------------- | -------- | ------------------------------------------ |
| `ACCOUNT_LIST_SYNC_MAX_BYTES`       | 262,144  | what may be **exchanged** with the service |
| `ACCOUNT_LIST_SYNC_LOCAL_MAX_BYTES` | 16× that | what this device **retains** on disk       |

Pending edits, the cached account snapshot and `localBackup` are the only presentation
state that survives a restart, so an account that outgrows the network budget is exactly
the account that still needs its local copy. Persistence therefore stops reusing the
wire-bounded schema.

| Bound                                     | Limit  | Applies to                                |
| ----------------------------------------- | ------ | ----------------------------------------- |
| `ACCOUNT_LIST_SYNC_LOCAL_MAX_BYTES`       | 4 MiB  | any single stored map, backup included    |
| `ACCOUNT_LIST_SYNC_LOCAL_MAX_TOTAL_BYTES` | 32 MiB | the whole envelope, all accounts together |

Both are **write-only**. They are evaluated against the _proposed_ state. Writes resume
when ordinary successful exchanges or other state reductions bring the proposal under
all applicable limits; an earlier refusal does not latch storage into a failed state.

The write rule is blunt: a proposal that is not storable — structurally invalid, or past
the practical local budget — leaves the stored envelope **byte-for-byte unchanged** and
leaves the caller's in-memory state alone. No account is isolated out of a write, no valid
snapshot is replaced with empty maps, `removeItem` is never reached to make a write fit,
and there is no `setItem` attempt at all, so the previous bytes stay readable.

**Read does not prune, and that is load-bearing.** Hydration is followed by a normal
write, so anything `getItem` dropped would be persisted over intact bytes — permanently
destroying pending edits because a budget had changed or the device had accumulated more
accounts than some earlier cap allowed. Any structurally valid envelope therefore
hydrates intact regardless of the current budget or account count. New writes check both
the per-map and whole-envelope budgets without pruning. A refusal preserves the last good
bytes and reports a local-save warning; reads never apply the write budgets.

The only read-time isolation is `salvageEnvelope`, which runs solely when the stored
envelope itself cannot be parsed. It then rebuilds per account, so one malformed account
costs only itself and its neighbours keep their recovery data. If nothing is recoverable,
the unparseable bytes are removed — the one case with no alternative.

## A refused write must be visible

A refusal used to be silent while the row promised changes were kept. Each completed write
is now reported through `onWriteResult` as `stored`, `rejected` (`invalid`, `per-map` or
`aggregate`) or `failed` (`backing`). Only the category travels: no account id, byte count or
timestamp, since the row needs to know _that_ it could not save, not the shape of what it did.

The report goes to `storage-status.ts`, a **separate store with no `persist`**. That is not a
style choice: the callback fires from inside `setItem`, which zustand calls during
`persist`, so reporting into the persisted store would re-enter the write and recurse.
Notifications are additionally suppressed while one is in flight, which can only ever
suppress a _notification_ — a concurrent state write is still queued, serialized and stored.

`setting.tsx` shows the warning whenever this device cannot save, whatever the sync state is,
including while sync is off or signed out. It **replaces** the status line rather than
appearing beside it: the `capacity` and `unavailable` copy both say changes are kept, which
would directly contradict a warning that they are not.

## Capacity is a distinct, permanent condition

`ACCOUNT_SYNC_LIMIT` is not a transient fault: it means the account's accumulated
presentation history no longer fits the service's budget, and reconnecting cannot shrink
history. It therefore travels as its own code through the transport, Main and the engine
instead of collapsing into the generic unavailable refusal, and the engine stops retrying
(`schedule` refuses to arm a timer at capacity) while keeping every pending edit and
continuing to accept new local work. `engine.retryAfterCapacity()` performs one deliberate
fresh exchange.

Only that one code is forwarded, and only as a code: no service body text reaches the
renderer, and the raw body is never attached as error metadata either. A missing or older
service answers 404/426 and stays `unavailable`, so it is never misreported as capacity.
The `capacity` phase has **no recovery action yet** — a control that cannot work is worse
than none — so the copy states the condition and that local work is kept.

## Authorization outranks capacity

Main's identity binding is checked first and again after the exchange, and
`ACCOUNT_AUTH_REQUIRED` takes precedence over every other code. A capacity refusal that
arrives after an account switch, sign-out or revocation is reported as the authorization
denial it is: telling the renderer its lists are merely full would send it looking for a
storage problem it does not have, and would keep retrying a session that is gone. A
response for another account, or any response after authority lapsed, is likewise an auth
denial. A service body claiming `ACCOUNT_AUTH_REQUIRED` cannot spoof the code, because the
transport only ever maps body text to capacity or to the generic refusal.

## Oversized local state is classified, not chunked

Durable pending may legitimately exceed the wire budget. Both transports therefore classify
a request **before** dispatch: structurally valid but too large (more than 2,048 entries, or
more than 256 KiB as compact JSON) is reported as `ACCOUNT_SYNC_LIMIT`, the same permanent
condition the service reports. Without this the shared request schema would throw a ZodError
indistinguishable from a malformed payload, and the engine would back off and retry a request
that can never be accepted.

Classification derives from the contract rather than restating it. The entry maps are checked
against the wire entry schema with only the aggregate bounds relaxed, and the **top level is
decided by `AccountListSyncRequestSchema` itself** with empty maps substituted — so the exact
UUID rule the schema accepts is used, unknown keys are rejected, and neither can drift.
An earlier local regex was narrower than the schema and ignored unknown keys, which
misclassified a supported UUID as invalid and an unknown key plus oversize as capacity. A
genuinely malformed request still fails as invalid; nothing is batched, truncated or weakened.
Both packages keep a copy (`wire-budget.ts` and the Main transport) because app cannot import
desktop across the workspace boundary, so each carries the same drift-guard tests.

## Known gap

Nothing removes an accumulated chat entry, so a very old account can eventually exhaust
the service budget. This slice makes the condition visible, permanent and locally durable;
it does **not** recover it. Recovery needs a finite state fence that still permits an
intentional fresh reopen at a newer epoch, which requires new protocol fields, a version
bump, and an opt-in migration for clients that predate it.

## UI evidence and limits

Claude Code Opus 5.5 reviewed source copy, device scope, transient state and
accessibility through the Amble advisor workflow. The final row has a persistent
explanation, an explicit off status, neutral initial checking state,
a one-second delay before showing transient syncing, accessible description and
polite announcements for actionable states. General remains the single setting
entry point under This device. Other locales currently reuse the English copy.

Source/unit and Chromium checks are separate from installed acceptance. Required
live-service checks: apply migration, verify unauthenticated/other-account denial,
two same-account devices closing/reopening and pin/order changes, offline edits,
account switch/sign-out, revocation, and per-device disable/re-enable. Installed
Windows/macOS/iOS/Android and mixed-release acceptance remain unverified.

### Deployment follow-up

On 2026-09-30 local (2026-10-01 UTC), the owner authorized applying the account-list
migration to the configured Supabase project. Its 22 isolated PostgreSQL assertions
and 10 live schema/function comparisons pass. Live catalog checks confirm RLS,
minimal authenticated-only RPC grants and Auth-deletion cascade; an anonymous
Data API request returns 401. See the
[implementation receipt](../../../../../../docs/implementation/account-list-sync-20260930.md)
for the exact migration hash and local evidence paths. Real-device and live
authenticated cross-account/cross-device acceptance remain deferred.

## What fills the account's budget

The service merges each exchange into one record and never removes an entry. The app therefore
sends a chat only while it is pinned, and once more when it is unpinned (`accountEntries` in
`engine.ts`). Before 2026-12-10 every chat ever opened or closed was sent and kept, which filled the
256 KB / 2,048-entry budget after roughly 900 chats. A record that is already full still cannot take
new entries until the service drops unpinned chat entries itself.
