# Shared queue

Reconnect recovery rechecks eligible local requests after a successful current
agent-directory snapshot and after shared-queue reconciliation. It waits for
retirement reconciliation and keeps the existing host Send claim, canonical
pending-submission identity, attachment staging and managed-AI/image consent
owners. Cached offline/stale directories and busy, initializing or held work do
not qualify for automatic delivery. Unsynchronized local requests remain session
memory; this behavior adds no persistence across application termination.

An already-held shared request restores the composer through its existing draft
callback when edited. An ordinary request still requires the host's hold operation.
Send, requeue, discard, source grants and older-host gates retain their owners.
Current receiving and installed-state limits are recorded in the
[integration record](../../../../../../docs/implementation/worktree-consolidation-20261011.md).

`PendingQueue` is the composer's single pending-request list on desktop and phone. It
merges local requests with host summaries by stable source/agent/request identity,
uses host order for synchronized entries, and appends not-yet-synchronized local
requests. Each row starts with its originating device name. A compact Close queue control
hides all cards; Queue (count) reopens the same requests. While a conversation's composer
track bar is mounted, that pill row hosts the toggle at its trailing edge and the list
control is omitted, so there is one toggle per conversation. The list control remains
when no track bar is mounted. There is no separate Shared queue card. Workspace Tools
opens Agent to reach this same queue instead of maintaining another queue view.

`disclosure.tsx` shows every queued request. With four or more on desktop layouts, or
two or more on phone/compact layouts (the existing responsive hook), the list sits in a
bounded, keyboard-focusable scroll area with native nested scrolling; shorter queues
render unscrolled. There is no Show all or Collapse queue action (owner clarification,
2026-10-24). Closure resets when the host/conversation changes or the queue becomes
empty. While closed, synchronized arrivals update the count without reopening the
list. Inline edit drafts remain with PendingQueue; hiding its row cards does not
send, delete, cancel or discard those drafts. The toggle keeps its keyboard focus.
Visible requests sit 6px apart with no divider between them, and none before the first or
after the last. A wrapper margin owns that spacing: a `gap` in a ScrollView's
`contentContainerStyle` is not applied on every platform.

Tapping a row's message expands the feature-owned `message.tsx` reader in place,
without opening a sheet or dialog. It shows selectable full text and the row's
device/status in a bounded, keyboard-focusable scroll area with native nested
scrolling. The same control becomes **Collapse message**, restoring the two-line
preview while keeping focus. Only a preview that truncates its text is tappable: a
message whose two lines show all of its text stays static, because the reader would
repeat it. The button appears once layout measures the hidden full-text copy, so a
message is never tappable before it is known to overflow. Reading never edits, sends, cancels or expands the queue. The reader
stays tied to the live row and unmounts with it when it retires or the host/conversation
changes; it keeps no separate message snapshot. Shared rows render bounded attachment labels and previews once in their upper
area, before message text. The first row contains the device/status name.
Thumbnails and file/download
labels occupy their own row beneath the name and above the queued text. Long
names wrap within the first row; multiple attachments and long file labels wrap
within the attachment row without squeezing 48px image tiles or the Edit/Send
controls. Download labels remain readable and keyboard-operable at compact widths. The same previews remain visible when
the message reader expands; they are not duplicated inside the reader. Thumbnail
actions are independent of message/queue disclosure. Shared rows carry bounded attachment
labels; visible host-staged images load serially through the authorized entry-scoped RPC
and render as 48px inline thumbnails like sent chat images. A thumbnail opens the
existing zoomable lightbox. Missing, revoked or expired staged bytes leave a fixed
unavailable/retry state without removing the queued text or actions. Host-managed
uploads download through an entry-scoped short-lived token. Neither response exposes a
host filesystem path. The browser regression covers phone/desktop widths, long-text
scrolling, collapse, live updates and retirement; native nested scrolling needs device testing.

The composer injects local Edit/Send Now controls and private image-review status. A local
row renders its real attachments — image thumbnails and labelled file/forge/plugin pills —
through the composer's read-only previews, so an attached image or file is visible before
it is sent. Remote summaries show inline images while the host retains the queued
payload. Uploaded files can be downloaded when the host advertises that capability.
Other structured attachment kinds stay labels; they cannot trigger
arbitrary file reads.
Local image thumbnails open the composer's existing zoomable image viewer, with its
Close/Escape controls. Thumbnail actions sit outside the message disclosure button,
so viewing an image does not expand, collapse, edit or send the queued message.
Image-review wording only appears while a send is unresolved ("Sending images...",
"Delivery not confirmed", "Send attachments again"); a ready attachment shows its preview
alone. The Edit/Send controls remain the round pen and upward-arrow buttons. The composer
and queue browser fixture share `composer/queue-actions/index.tsx`; tests must not
substitute text buttons and present their screenshots as the app UI. The queue fixture now
loads the shipped Pencil and ArrowUp glyphs through a browser SVG adapter and captures
both product palettes. This is browser appearance evidence; native rendering still needs
device acceptance.
October 27 owner clarification: host-summary rows waiting for attachments show
Delete in place of disabled Send. Normal sendable rows retain Send, and held
edits retain their existing controls. Delete uses the existing host cancellation
owner; failure keeps the row with retry feedback. Finishing staging restores Send.
The October 11 Edit/clear workflow remains available for other requests.
Local edits retire the queued item and restore its draft through the
composer owner. Host-held composer edits cancel when cleared; failed cancellation
keeps the held request and offers Retry discard. The compatibility inline editor
uses the same host cancellation RPC when an empty or whitespace-only edit is saved,
including while its attachments are waiting to upload. Discard queued edit still
abandons the draft and keeps the original request. Attachment-only held edits retain
the existing explicit Discard request action to avoid deleting on empty hydration.
Host agent/project authorization, retirement, staged-byte cleanup, pending-action
guards and stale-connection protections retain their existing owners.

Local rows retain Edit/Send Now. Edit removes the
queued item and restores its draft, where the sender can change or discard it. Host-only
text rows on older hosts offer Edit when the composer supplies the callback: the host
retires the request and restores its text as a draft. Hosts advertising
`sharedPendingQueueComposerEdit` use the ordinary composer for host-only requests
too. Edit retires the publisher's ID and holds a replacement at the same order;
the row leaves this device's queue while its text is in the composer. Clearing
the text cancels that held request, including its staged attachments. The composer
has no separate queue action during a held edit: submitting, including with a
queue shortcut or dictation, saves the held request at its place. A new local copy
would drop the host's attachments. Sending uses the existing host send authority.
The original device name remains above the text with **Edited by**, the editing
device name and the host's timestamp. Held drafts never dispatch automatically,
including after disconnect or host restart. Attachments stay on the host and use
the same authorized previews/downloads in the composer. Adding new local
attachments to a held edit currently reports an actionable error and retains
both the draft and those attachments; they are never silently omitted.

The composer leaves edit mode when the host retires the held request, for example
when another device sends or discards it, or when a save succeeds but its reply is
lost. The typed draft stays. If the lost reply left a held replacement carrying
that exact draft, the composer continues editing the replacement. Every request
type answered by `shared_queue_response` must be listed in the server's reply
contract (`SHARED_QUEUE_SNAPSHOT_REQUESTS` in the server's `features/queueing/shared-queue/replies.ts`),
or the host applies it and
drops the answer.

Previous hosts keep the existing inline text editor for host-only rows. Save
retires the publisher's ID and inserts a host-owned
replacement at the same queue order, retaining staged attachment bytes on the host;
neither the editing client nor the summary receives those bytes. Source republication
and reconnection cannot restore the retired item. An attachment-bearing row whose upload
is pending keeps the entered draft and explains why Save is unavailable. Older hosts
show the editor with an update/origin-device instruction instead of silently dropping
attachments. As explicitly requested by the owner on October 9, the orphaned
unsaved-edit card is removed completely: retiring a request removes its inline
editor without adding another box. Live inline drafts still survive queue collapse,
upload waits and failed saves/deletes. Host-only rows
retain offline status and attachment counts, including requests
that outlive the originating app's local state. Edit and send errors stay on the
row and do not hide the request. This is a presentation merge, not a replacement scheduler.
Shared rows use the composer's same round pencil and upward-arrow controls for Edit and
Send now, with accessible names and no visible button words. Waiting attachments
replace the arrow with a named trash control. Other requests use a cleared edit
through the composer or compatibility editor for deletion.
Send requires the optional
host capability `sharedPendingQueueSend`; an older host shows the existing icons with Send
disabled and an update explanation. Unstaged attachments offer Delete with an upload
explanation. A send references the original source/agent/request and expected wire text,
keeps attachment bytes on the host, and retires the request only after the normal provider
path accepts it. Failures retain its text and attachments for retry; duplicate selected
sends, edits, cancellation and host offline draining share the host's dispatch claim.
The host applies the same execution permission as an immediate message, current workspace
and developer checks, locked-host policy, remote-provider authority and image review.
Existing cancellation RPCs remain available to older clients and synchronization owners;
the shared row's second button sends once its attachments are staged.

## Reordering

With two or more requests from this device, each of its rows has Move up and Move down
buttons (`move-buttons.tsx`), usable from the keyboard; focus follows the moved row and there
is no motion. The order is the order of `session-store.queuedMessages`, which is also the
send order. Publishing carries that order to the host, which lets a publisher's rows trade
places among the order numbers they already hold, so other devices' rows do not move and an
offline drain follows the new order. A sharing host without `sharedPendingQueueReorder`
gets no buttons. Rows from other devices and host-owned replacements cannot be reordered.

`sync/index.ts` owns the stable publisher ID even when list/cancel responses contain a
transport-session ID. It applies host retirement acknowledgements before republishing
on reconnect. `device-label/index.ts` resolves the local desktop daemon's server ID
to this installation's saved host display name, falling back to its OS hostname;
it never uses the remote target host's name. It rereads the saved name for later
queue publications, and the host retains the last published name for offline rows.
Native devices use their OS-provided name; browsers without a custom name use
their available label. Names are bounded display metadata, not authority. Older
clients can still publish their generic labels.

The host owns synchronized requests in an atomic private queue snapshot. If their
publishing developer device disconnects or the daemon restarts, the host keeps requests
and validated staged bytes, then dispatches them in order when the target agent is idle.
New hosts support merge publication: a second device appends without replacing an offline
source, and reconnecting clients cannot treat an incomplete local projection as an empty
host queue. A stable client source ID and host retirement acknowledgements prevent a sent
or canceled item from being republished. The host rejects cancellation after dispatch
begins, so an acknowledged cancel never promises to undo an accepted send.

`sync/index.ts` stages an item's attachments on the host when the host advertises
`sharedPendingQueueAttachments`: it serializes the same wire payload a send would, and the
host validates and stores the image bytes under `{paseoHome}/shared-queue-staging` before
dispatching the staged prompt through the ordinary image validation and staging path. A
summary is never treated as if it held the files. When a destination review is required
(macOS review mode), `sharedPendingQueueImages` is false: the one-use review proof is bound
to the originating connection and cannot be replayed later, so an image-bearing item is
left whole for its client rather than staged without its image. Non-image attachments still
stage, since they carry no image consent. Cancelling an item or removing it releases its
staged bytes after durable queue metadata changes. Accepted sends first copy submitted
attachment data into the private sent-attachment archive. The archive survives daemon
restarts and restores copies to native history only when the provider retains an exact
client or provider message ID. For a chat archived more than five days, archive copies
are removed and linked messages show a tombstone; unarchiving before the deadline stops
cleanup. Native provider history and existing `/uploads` originals have separate owners
and are not deleted by this sweep. An uploaded original may still be referenced by an
offline client draft, so archive references alone cannot prove it is safe to reclaim.

Local requests keep their original text and optional task mode. At publication and
attachment staging, `sync/index.ts` builds the same request-scoped guidance as a direct
send into the existing wire text. Agent mode leaves text unchanged. Reconnection rebuilds
from the local original, so guidance is not added twice. Hosts and older clients need no
new protocol field to retain the selected task intent during host-owned delivery.
Presentation interprets that wire text the same way the transcript does: a row and its
host-side editor show the person's request with the mode named beside it, and saving an
edited host row rebuilds the identical framing around the edited text. `expectedText`
stays the unmodified wire text, so concurrent-edit detection is unchanged.

Every developer who can write to the target workspace may cancel a shared request. This is
enforced by the host; hiding an action in one client is not an authorization boundary.

## Sending a selected item

Automatic image delivery uses the same host-platform review policy as immediate
sending: Windows/Linux use ordinary attachment transfer; macOS requires a ready
image-review attempt. An existing stale or unconfirmed attempt still blocks sending
on every platform. Missing macOS review must be completed from the composer.

The runtime owns `dispatch/index.ts`'s per-host/conversation sending claim. Both the
composer's Send now and automatic queue delivery use `sendQueuedAgentMessage`;
manual sending acquires the claim before attachment preparation or any await.
A stop event from the interrupted old turn cannot start another queued item while
that claim or a pending/new active turn exists. Duplicate taps share the same guard.
Deferred completion rechecks current turn/submission state after acceptance so a
very fast completed turn can continue the queue. Failed sends release the claim
without automatically retrying; text entries restore their original relative order.
Removing/replacing a host retires its claims; old releases cannot unlock newer sends.
This coordinates existing send paths and adds no host queue or protocol permission.

An automatic rejection fences that request generation before the composer restores
it. Republishing the same item or refreshing the directory keeps the request and
its position without sending it again. The fence belongs to the actual client,
host and conversation; explicit Send now remains available, and an edited item or
replacement client is a new generation. Host disposal retires the fence without
letting a late failed attempt affect a replacement host. This state is in memory;
it does not establish persistence across application termination.

October 10 composer/queue follow-up: exact behavior checks, palette/width captures,
retention mapping and acceptance limits are recorded in
[the composer correction](../../../../../../docs/implementation/composer-accepted-draft-20261010.md).
