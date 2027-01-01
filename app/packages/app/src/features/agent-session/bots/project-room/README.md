# Project room

Public entry: `index.ts`. `BotsProjectRoom` is the room's header: overlapping avatars of the bots
that are working now (`working.ts`, read from the live session; with none working, the Coordinator
stands in), the project name and the Coordinator's current task title. Its main area is the
project's **Coordinator**. The right-hand **project sidebar** (`settings-sidebar.tsx`, opened with
the header's **Project settings** toggle) holds the existing project settings (org chart, a
**Space** row, name, Space choice, removal). The **Coordinator** preferences sit directly after the
name and Space, and **Remove project** is always last. There is no separate Manage project button.

**Model.** A Coordinator's composer is the same as any chat's, with the provider/model picker. Its
model can also be changed from the Bot panel or Specialist settings.

**Coordinator.** An ordinary bot (`coordinator.ts`), created the first time a project is opened and
identified only by the id `coordinator-<projectId>`. Nothing is added to the saved document, so
older clients read it as a plain bot. It is not a member of the project, is created with access to
the project's Space only, and adds no host grant, provider, model or policy. Its standing
instructions tell it to route, track and report rather than do the work itself: list the bots and
pages with the existing tools, split the task, give each piece a single owner at a time, create a
page for a piece that needs one (`create_space_page`) and hand the piece over
(`handoff_to_bot`). It relays a bot's blocker to the person as "Blocked:", reuses existing
bots first, proposes up to five additional roles and asks the person to approve before any bot is created. The host keeps each tool's own authorization, including the handoff
allowlist, depth and per-run caps. Do not build a second orchestration path here.

**Space row.** The project's pages live in its Space, so the row shows the Space's page count and
opens the Space: a modal over the room in the new layout, the Space view in the previous one. A
project without a Space gets the Project Space choices from the row. There is no separate pages
list. The sidebar opens as a sheet below 1200px and starts closed there.

**Waiting on Bots.** On a host that advertises `botHandoffRecovery`, the transcript panel also
shows this room's Bot handoffs waiting on someone: who handed work to whom, why it is waiting, what
the target already ran, and Retry / Pause or Continue / Give to another Bot. The same component on
Bots home and Needs you shows every handoff on this computer; nothing is drawn for a Viewer or an
older host.

**Room transcript (Stage 9, ADR-0186).** On a host that advertises `botRoomTranscript`, an Owner session sees a Room transcript button in the top row of the Coordinator conversation (`conversation-header-controls.tsx`, shown only for a Bot that coordinates a project). It opens the transcript as a panel, like Memories or Workflows, and Back returns to the chat (`room-transcript.tsx`, `transcript-access.ts`, `use-room-transcript.ts`, `transcript-model.ts`). This replaced a switch under the room header on 2026-11-23 because that switch was unreachable once the Coordinator had a conversation. The transcript is every room Bot's replies, the Owner's own messages to them, hand-offs between them and refused hand-offs in one list, each entry named ("Research Bot: ..."). The host merges the room's own Bots' conversations on demand (`server/features/agent-session/bots/room`): only Bots of this room, only conversations the Owner holds, a bounded newest window of each, one page per request with a cursor, nothing stored, and no Bot has a path to it. It reads when shown, on Refresh and for older pages, with no timer. The chat is never replaced, so a draft survives. Membership still grants nothing. A host without the flag, or a Viewer, sees the room as before. Not built: live updates, rooms across computers (the Coordinator's newest conversation's computer is read), search and tool activity.

**Shared room (COMPAT botRoom).** On a host that advertises `botRoom`, the same header button opens the shared room instead of the read-only panel: a status strip per Bot (`answered`, `passed`, `working`, `idle`, `unavailable`, `failed`, each with the Bot's icon), the room as a chat (`room-chat.tsx`: the Owner's messages on the right, each Bot's run of messages on the left under its coloured name with its icon beside the last bubble, hand-offs inside the sender's bubbles, notices centred; the view stays at the newest message), and the normal chat composer (`shared-room.tsx`, `use-room-shared.ts`, `transcript-model.ts`). Sending one message asks the host to deliver it to each Bot's own conversation; each Bot keeps its own permissions, memory, connected accounts and budget. The room polls only while a Bot is working. A Bot that has nothing to add replies `PASS`; Bot replies never trigger another room send, and room-wide send rate and recipient caps live on the host. Older hosts keep the read-only transcript.

**No page picker.** A chat no longer includes a page chosen in the composer. Every bot with Space
access is told, in its standing context, to use `list_space_pages` and `read_space_page`.
`chatProject` therefore attributes a chat to a project through its Coordinator as well as
through an included page; older page-based links keep working.

Verification: `coordinator.test.ts`. Whether a handoff reaches a bot depends on the host wiring
`createChordsBotHardening`; that was not exercised here.

## Opening the room (2026-11-22)

Opening a room selects the Coordinator and restores its newest conversation through `selectSpecialist`, like selecting
any bot; a conversation the person closed stays closed. While the Coordinator has a conversation open the room shows
it instead of the empty new-chat composer (`shownOverviewDestination`); New task returns to the composer.
