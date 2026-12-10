# Bot bot synchronization

One host-owned `BotsService` serializes an atomic document at
`<paseoHome>/bot/bots/bots.json`. The file contains definitions, project and Space
assignment metadata, and exact conversation links. It contains no conversation
history, composer text, page content, credentials or runtime permission grants.
Saved provider, profile and computer selections are preferences, never authority.

`bot.bots.request` offers `list`/`get`, a generation-bound `save`, and a
generation-bound `remove`. Saving the whole document upserts present rows and
deletes omitted rows atomically; a stale generation returns a typed conflict
without a write. `remove` is the explicit deletion path: it deletes the Bot's
schedules first (see `../removal/`), then saves the document without the row, and
reports how many schedules it deleted. A row that is not on this computer returns
`BOTS_NOT_SYNCED` and deletes nothing. The client retains edits and reloads
before another explicit save. Disk corruption is unavailable, never an
authoritative empty document. Requests and state are bounded to 4 MiB.

A device linked to several computers shows all their Bots, as it does workspaces, and never copies
one computer's rows to another (2026-11-24). A row belongs to the computer it names (a Bot's
computer, model or profile selection; a chat's computer; a Space or project follows its Bots), and
only that computer adds, changes or removes it on the device. Another computer's leftover copy is
ignored and left in place. A device upgrading from the merged behaviour resets once to what each
owner holds, keeping a device backup. Row order follows the computer. The client rules are in
`app/packages/app/src/features/agent-session/bots/host-sync/ownership.ts`; the wire format is unchanged. A device
still on the earlier release keeps copying rows between its computers.

Project order is the Bots heading order (2026-11-28). A device that moves a heading saves its
computer's projects in the new order; other devices follow the computer's order unless they moved a
project themselves since the last sync, and the computer wins when both did. The order is the
`projects` array of this document, so no schema or request changed. A device on an earlier release
keeps its own order and sends the computer's order back unchanged. Each computer orders only its
own projects: where projects of two computers sit among each other stays on the device.

Only a current Owner session can advertise or use `botSync`. WebSocket
admission checks authority before parsing, Session checks it on execution and
egress, and the service checks before parsing, after disk reads and before the
atomic publish. Developers, app-only viewers and ordinary agent tools receive
none of it. The separate Chords bot tools in `../bot-agent-tools`
(`list_bot_assignments`, `assign_bot`, `remove_bot`) are the only agent
path: a current full-owner Chords caller may read or mutate this same document,
rechecked before each read and write, and only for existing bots, Projects and
Spaces. Stored IDs cannot create or broaden grants.

Older hosts omit the optional flag; new clients send nothing and preserve their
device-local repository. Older clients ignore it and preserve existing workflows.
Migration is a client upload (automatic since 2026-11-18, after the first pull, with a device copy kept), never a host startup import. The upload goes only to a computer that holds no Bots yet: a computer that already has Bots is the source of truth, as for workspaces, and is never given a device's older copy. A removed Bot is simply absent, so pushing the device's rows would bring it back (2026-11-23). Device-only Bots stay on the device.

A client's `save` never adds a Space to a Bot (`space-grant-hold.ts`). A removal applies at once;
an addition, including any Space of a Bot that is new to this computer, is raised as a
`grant_space` Owner approval, one per Bot and Space, and is written only when the Owner approves.
A saved Space also keeps pointing at the same Space on the computer. A client without
`bot_space_grant_hold_v1` is answered with the document it sent, unless a request could not be
raised. Host writers use `BotsService` directly and keep their own rules. Page bindings
(`bot.pages.request` `bind_agent` and a creation request's Spaces) are separate Owner actions that
this rule does not cover.
