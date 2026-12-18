# Project Coordinators on the host

A project Coordinator is the per-project delegation agent (`coordinator-<projectId>` in the
owner's Bots document). The app creates it from the project room and starts its chats from the
Bots screen, so on the host it is an **ordinary agent**: only `create_bot` stamps the Bots
descriptor label, and a Bots-screen chat is not enrolled in the Bots runtime. Before this module
the host therefore treated it as an owner agent (it could remove bots and manage Spaces) while
refusing the Bot-only tools it needs (`handoff_to_bot`, `ask_person`), so it did the work itself.

## Identity

`coordinatorForAgent(document, agentId)` (`identity.ts`) names the project an agent coordinates
from the owner's Bots document: a chat row links the agent to `coordinator-<projectId>`, and the
project must still exist. Labels, prompts and tool arguments never establish it. `bootstrap.ts`
injects the one `CoordinatorHost` (`createCoordinatorHost`, built in `../composition`).

A Coordinator is a **Bot caller**:

- Bot-only tools accept it (`ask_person`, `handoff_to_bot`, `search_bot_history`,
  `request_browser_help`); owner-only tools refuse it (`remove_bot`, `manage_bots_space`, the
  runtime and computer control tools, Space fields on `assign_bot`).
- `create_bot` is refused: it proposes roles and the person creates bots.
- `get_bots_project` shows the project it coordinates (`coordinates: true`) although the project's
  member list does not name it. That is read-only: changing the project or its members still needs
  membership, so a Coordinator cannot widen its own hand-off or schedule reach.
- `handoff_to_bot` reaches only the project's own bots (`coordinatorHandoffScope`).
- The schedule tools (`list_schedules`, `inspect_schedule`, `pause_schedule`, `resume_schedule`,
  `update_schedule`, `run_schedule_once`, `schedule_logs`) reach only schedules of the project's live
  bots. Standalone and other projects' schedules stay hidden. `scope()` is the one seam; the core
  `paseo-tools.ts` keeps a call site.

## `get_project_team`

Read-only, no arguments, Coordinator callers only (`CHORDS_COORDINATOR_ONLY` otherwise). It reads the
Coordinator's own project and returns, per member bot: name, `agentId` (null when it has no live
conversation), a role summary (the first 300 characters of its instructions, never the full text),
live status, default Space, whether it can use the project's Space, its schedules (cadence, next run,
paused) and whether a computer binding is saved. It returns no credentials. A project with zero, one
or many members is valid. Owner authority is checked before and after the read.

## Status and activity reads

`get_agent_status` and `get_agent_activity` (core tools, one `coordinatorMayRead` call site) let a Coordinator read
its own project's bots and itself. Anything else is refused with the error an absent agent gets, before any lookup, so
it does not reveal whether the agent exists. Other callers are unchanged.

## Work tracker (`get_project_tracker`, `update_project_tracker`)

One Space page, **Project tracker**, in the project's Space (`tracker.ts` model, `tracker-service.ts` Pages access). No
database: the tools read and write the page as the Coordinator's own conversation with revision checks. A piece has an
owner bot, a status (queued, handed-off, in-progress, blocked, done), the handoff it came from, the page holding its
brief or result, a note and timestamps. It needs the owner-approved Space grant, the Space linked to this computer and
the Coordinator's page binding; otherwise it answers `Space access needed` and changes nothing. A delivered
`handoff_to_bot` updates the tracker only when the page already exists. See
`docs/implementation/coordinator-tooling-20261122.md`.

Existing Coordinators keep their stored instructions; see the audit in
`docs/implementation/coordinator-tooling-20261122.md`.

## Room transcript and `@Name` (Stage 9, ADR-0186)

A member's reply still reaches the Coordinator only as the completion notice of a hand-off. The Owner's merged, attributed view of the room lives in
`../room` and is read on demand through the optional `bot.room-transcript` request; it is never written into the Coordinator's timeline, so one Bot's
messages never reach a Bot with no grant to them. A Coordinator that writes `@Name, task` in a reply hands work to that member through the same
`handoff_to_bot` path and project scope as the tool.
