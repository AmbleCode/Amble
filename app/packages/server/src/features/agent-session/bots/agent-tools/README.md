# Chords bot tools

Public entry: `index.ts`. `create_bot` composes canonical agent creation,
host runtime enrollment, exact-thread scheduling and persisted setup receipts.
Each bot runs in its own hidden background workspace under
`<ambleHome>/Bots`; a Bot made by an earlier release keeps its folder under
`<ambleHome>/bot/Chords` until the Owner moves it. A bot never inherits or owns a user project
workspace. One host project holds both places, is shown as **Bots**, is left out of project lists
and pickers and cannot be renamed or removed
(`features/workspaces/workspace-management/bots-home-project.ts`). When `<ambleHome>/Bots` holds
something Amble did not make, new Bot folders go to the earlier place (`BOTS_FOLDER_IN_USE`). `list_bots` discovers every bot on the computer that the caller
may access, regardless of the caller's current workspace. Workspace context is
used only when the user explicitly provides it. Use ordinary agent tools with the
returned agent ID for updates, follow-ups, status, activity, cancellation, closure
and archiving.

`list_bots` also returns `otherComputers`: the Bots on the owner's other connected computers
(`other-computers.ts`). It asks as the calling agent through the cross-computer bridge
(`features/cross-host`), so the desktop app must be open, the other computer connected, and the
`cross_host_agent` tool enabled. The desktop app reads each computer's Bot labels and saved Bots
document; project Coordinators are not listed. Work goes to a listed Bot with `cross_host_agent`
send; `handoff_to_bot` and the other Bot tools stay on this computer. A computer that could not be
read is reported as unavailable, never as having no Bots.

`list_bot_assignments`, `assign_bot` and `remove_bot` manage Chords
metadata through the host-owned `bot.bots` document (`../bot-sync`).
Assignment only references Projects, Spaces and bots that already exist there and
is generation-bound; a stale write retries once and then returns a conflict.
Removing a bot drops its Chords row, conversation links and project references; the
canonical agent, history, drafts and provider permissions are unchanged. A bot that
exists only on another device is reported as unsynced rather than created here.

`call_rules` lists, adds and removes a Bot's own "call me when" sentences (`callRules` on its
document row, at most 10). It is offered with `request_call`. Saved rules are added to every turn
of that Bot; nothing watches for them by itself, so a schedule or event responsibility still has to
start the turn. A Bot cannot change another Bot's rules.

`set_bot_pet` sets or clears a Bot's mascot (`mypet:<id>`) from the owner's pet library.
It is registered only on a host with the library. An owner agent may set any Bot's pet; a
Bot may set only its own, and an attempt on another Bot is refused. The pet must exist in the
library (checked with a host-internal metadata read; sheet bytes never leave it) and it
changes only the icon, never access. `petId: null` clears it. The same generation-bound
write as assignment applies, and `mascot` is already projected away for peers without the
pet library (`downgradeMascots`).

Only `create_bot` writes the descriptor label. A Bot made in the app has none, so the host reads
which chats are Bots from this computer's runtime enrollment and the owner-made chats in the Bots
document (`recorded-bots.ts`, the same rule `space-access-follow.ts` uses). Those chats are listed,
may use the Bot-only tools and are refused the owner-only ones; a listed Bot shows once. A Bot kept
on another computer is never listed: each computer has its own Bots document.

A project Coordinator started from the Bots screen is an ordinary agent without the descriptor label; the host
knows it from the owner's Bots document (`../coordinator`) and treats it as a Bot caller: the Bot-only tools accept it,
owner-only tools and `create_bot` refuse it, and `get_project_team` reads its own project's team. See
`docs/implementation/coordinator-tooling-20261122.md`.

Projects are grouping metadata, not access (ADR-0118). `manage_bots_project`,
`manage_bots_project_members` and `get_bots_project` let a Bot create a project,
manage one it belongs to, add or remove Bots it can already access, and read project
status. A Bot sees only projects it belongs to (a Coordinator also reads the one it coordinates). A creator joins its own project.
Space creation, a project's Space association and Space authorization stay owner-only
and owner-approved; `manage_bots_space` and any Space field on `assign_bot` are
refused for a Bot. `manage_bots_space` has a `delete` action: it removes the
Space and clears it from projects and Bot grants, and refuses a host-bound Space
(`CHORDS_BOT_SPACE_HOST_BOUND`) because that Space owns host pages, which are removed in Bots.
An owner agent may create, update and delete any Space. A Bot may create a Space (up to 16 at a
time, `CHORDS_BOT_SPACE_LIMIT`) and delete only a Space it created; it may not rename any Space,
and creating one grants it no access. The creating Bot may authorize or revoke that Space through
`assign_bot` (`authorizeSpaceIds`, `revokeSpaceIds`) for Bots it can already access, applied at once
with no owner approval; any other Space, and any default Space, still needs the owner. Creators are recorded in `bot/space-creators.json`
(`space-creators.ts`) beside the Bots document, so the shared document schema is unchanged; a Space
with no record, such as one made in the Bots screen, is owner-only. `remove_bot` stays owner-only
and is a real removal: it deletes the row and the removed Bot's schedules, and reports how many. A
row that is not on this computer returns `CHORDS_BOT_NOT_SYNCED` and deletes nothing. A bot created by `create_bot` has a
descriptor but no document row until a client sync; the first project assignment
adopts its canonical agent into the document from that descriptor. An existing row is
never overwritten.

## Space page access

`authorizedSpaceIds` in the Bots document is not page access. The page tools read the host
Pages store: the Space must be linked to this computer and the conversation needs its own
binding. `page-binding-sync.ts` carries a change from one to the other:

- **Owner approval** of a Space request links a Space that no computer holds yet (the request
  says so), records its `hostBinding`, and adds exactly the approved Spaces to the conversation
  the request names. Its mode is kept (`write` for a first binding). A Space linked to another
  computer is never bound here. Scheduled runs are that same conversation.
- **A Bot's own-Space grant** adds the Space to the conversation if the Space is already linked
  here. It links nothing. Like any grant in the document, it then reaches that Bot's other
  conversations as below.
- **Revoking** a Space with `assign_bot`, or `remove_bot`, takes it from every conversation bound
  as that Bot, archived ones included.
- **A Space ticked in the Bot's settings** reaches that Bot's conversations, existing chats and
  the schedules that run in them included (`space-access-follow.ts`, 2026-11-28). Because a new
  binding revision cancels a run, access is added only while a conversation is idle: right after
  the save, at host start, and when a turn ends. A turn that starts during that write is the one
  case it can still cancel. Only Spaces already linked to this computer are added; this path links
  nothing. An unlinked Space shows `BOT_PAGES_SPACE_NOT_LINKED` in Bot settings and in the host
  log; a Space held by another computer logs `BOT_PAGES_SPACE_ELSEWHERE`; a refused binding logs
  `BOT_PAGES_FOLLOW_FAILED`.
- A conversation counts as a Bot's here only by this computer's runtime enrollment, or a chat the
  person made for that Bot. Agent labels, and `host-song-` chats the app copied from labels, never
  grant anything: labels are discovery metadata and agent tools can set them.
- After the Owner saves the Bots document, Spaces taken from a Bot (or a removed Bot) are removed
  from its conversations at once (`BOT_PAGES_REVOKE_FAILED` if one cannot be changed). Deleting a
  person-made chat, or moving it to another Bot, removes the old Bot's Spaces from that
  conversation at once unless the host enrolled it as that same Bot; a moved chat then gets only the
  new Bot's.

A changed binding gets a new revision, which cancels that conversation's running turn and
makes its knowledge and connected-app approvals stale until the owner renews them. An unchanged
grant writes nothing. Approvals are held in memory only: a grant approved on a host without this
sync has to be requested and approved again.

Right after setup writes a Bot's descriptor it also records the pair in
`bot/published-bots.json` (`published-bots.ts`). That host record, built once from the setup
receipts on a computer that has none, is the only creation evidence `request_call` accepts for a
conversation with a descriptor.

The host injects current full-owner authorization, launch, background workspace
provisioning, enrollment, metadata publication and scheduling. Setup grants no
connected accounts, Space access, browser/computer permission or source monitoring.
Bots browse only through Amble's built-in Chromium browser; native desktop screens,
Quick Access apps and external browsers are not bot sources. Managed native callers
cannot delegate through this tool. Unbound/voice-only/Manager/Slack contexts retain
their catalog and permission owners.

## Notifications

A Bot owns its own conversation and Activity. `create_bot` defaults `notifyOnFinish`
to false, so the creator's chat receives no finish message; set it true only when the
creator genuinely needs one. A Bot that carries the creator's parent label for lineage
still broadcasts its completion to its own workspace: `broadcastAgentAttention`
exempts agents with a Bots descriptor instead of treating every delegated child as a
subagent.

## Always on

Every new bot is always on. When `create_bot` omits `schedule`, setup adds the
same-agent default from `defaultAlwaysOnSchedule` (`setup.ts`): hourly at a per-bot minute
hashed from the bot's `dotId` (`<minute> * * * *`, host time zone, no `maxRuns`, no expiry,
prompt `ALWAYS_ON_PROMPT`). A caller `schedule` is used unchanged; `alwaysOn: false` opts out.
The schedule runs only the bot's existing grants. The receipt's `alwaysOn` reports
`default`, `custom`, `opted-out`, `cap-reached` or `unavailable`. Reaching the 20-schedule
owner cap (see `bot-schedule-guard`) or having no scheduler never fails creation: the bot is
created without a schedule and the receipt carries `BOT_AGENT_ALWAYS_ON_CAP_REACHED` or
`BOT_AGENT_ALWAYS_ON_UNAVAILABLE`. A retried `requestId` never adds a second schedule, and
resuming a receipt that lacks a schedule applies the default once. Change the cadence or stop it
with `update_schedule` / `pause_schedule`. Runtime pause behavior is unchanged.

Bots created from the Chords UI (a `create-agent` request with the descriptor label and a
creation intent) never run `create_bot`. The host's `creation.admit` in `bootstrap.ts`
calls `ensureAlwaysOn` (`always-on.ts`) after admission: it adds the same default unless the
agent already has any same-agent schedule (so `create_bot` bots are never doubled and
re-admission adds nothing), or carries the agent label `amble.bots.always-on=false`. The
cap, scheduler failures and list failures are logged and never fail creation.

**Bot = Chords.** "Bot" is the former name of Chords bots. Both are agents carrying the
`amble.song.agent.v1` descriptor label and enrolled in `BotsRuntimeService`, so legacy Bot bots
inherit always-on too.

**Backfill.** Once per daemon start, after the Chords schedule guard is installed,
`startAlwaysOnBackfill` (`always-on-backfill.ts`, called from `bootstrap.ts`) runs
fire-and-forget; errors are logged and never reach startup. It schedules each enrolled,
unarchived legacy bot with no same-agent schedule, using the default above (staggered minutes,
no run on creation: the first run is the next cron slot). It stops at the enabled-schedule cap
and retries the rest on the next start. While the Chords runtime is paused it creates nothing.
Marker: `<ambleHome>/bot/schedule-guard/always-on-applied.json` holds `cutoff` (first run of a
build with the backfill) and `applied` (agentId to scheduled or already-scheduled). Bots created
after `cutoff` are left to their creation path, and an `applied` bot is never rescheduled, so
**deleting or pausing a bot's schedule is honored across restarts**. To opt a legacy bot out,
set the agent label `amble.bots.always-on=false` before the next start (it is checked live, so
it also stops later runs of the backfill for that bot).

Save a caller-scoped claim before launching. Every unknown outcome is recoverable
without creating another agent or replaying its task. A conflicting request ID
fails. Setup may remain incomplete with a real canonical agent or schedule;
inspect its exact receipt and owning workflow before any recovery action.
Receipt corruption, oversized files and links fail closed without replacing data.

The [implementation record](../../../../../../docs/implementation/bot-agent-tooling-20261023.md)
contains the dots research, retention map, validation and receiving-cohort limits.

## Diagnosing `BOT_AGENT_SETUP_INCOMPLETE`

A launch failure is no longer silent. The receipt returned by `create_bot` carries a
one-line, credential-redacted `failure` (error name, code, bounded message); it is not
persisted, so earlier builds still parse stored receipts. The host also logs
`Bots agent setup launch failed` with the same text. A receipt with no `agentId` failed
before the agent was created.

Common cause: a caller whose current model is `default`/unknown, with no saved helper models,
and `provider` omitted or given as a bare provider id, fails with
`AGENT_MULTITASK_SAVED_MODEL_UNAVAILABLE`. Pass `provider` as `provider/model`
(see `list_models`).
