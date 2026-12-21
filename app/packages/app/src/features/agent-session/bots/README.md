# Bots

Bots (formerly Chords) is Amble's specialist and document view. It is part of the app and always
on (owner decision 2026-11-15); there is no add-on listing or device switch. A saved `botEnabled`
value is retained and ignored. The existing `/dots` route, sidebar ID, `amble-dots-v1` device store,
`chords-v1` plugin capability and `*_chords_*` tool names stay stable; code comments and
component names still say Chords. Earlier records call this Song, Music or Chords.
How Bots looks, reads and behaves is in the [Bots design guide](DESIGN.md); check every Bots change
against it.
MIT attribution remains in Legal and [upstream/LICENSE](upstream/LICENSE).
The feature audit
and completion record
distinguish source implementation, pending checks and live acceptance.

A Bot's default look is an animated gradient ball (0.2.7, owner decision). The eight
seeded palettes and the ball drawing are adapted from OpenBot's MIT orb; the seed is
the Bot's id. At larger sizes the ball breathes, its inner colour currents drift, and
a soft halo pulses; during a live call the currents swell with the voice level. Reduced
motion and small list icons hold still. A Bot can switch
to a pet or save two or three custom gradient colours in its existing `mascot` field
as `ball:#RRGGBB,#RRGGBB[,#RRGGBB]`. The built-in 2D character images were removed;
saved character ids stay untouched and seed a stable ball. `pets/look/bot-look.ts`
owns the look resolution, `pets/look/gradient-ball.tsx` draws the ball, and
`bot-look-picker.tsx` is the picker. See the Bots design guide for the picker rules.

The landing uses Amble's canonical composer exclusively: `screen.tsx` supplies
`BotsStartComposer`, which composes `NewWorkspaceScreen` and the shared Composer.
`DotsWorkspaceActions.renderComposer` is required. The former
message input, Prepare chat button and review hint have been removed. Source URL
validation and the Source row remain with Chords; the canonical draft and send
lifecycle stay with Amble. Quick-action chips fill that live draft through
`insertComposerText`; they never submit it. Layout-only test fixtures explicitly
use `testing/composer-test-double.tsx`; composer acceptance and current landing
captures use the real composer with isolated host/storage edges.

Optional `chords-v1` plugins are wired into the inherited presentation:
draft-only landing actions, settings sections before Advanced, supplemental
Space/page panels, bot annotations, device-saved export formats, web slash-block
templates and scoped existing theme tokens. Built-ins and drafts retain their
owners; an empty contribution set adds no UI. The screen access decision, selected
computer and retained visibility gate every placement. Native editor behavior is
unchanged. See the [host slot guide](extensions/README.md) and
plugin evidence.

Public entries are `index.ts` for the screen and `lifecycle/index.ts` for the
app-lifetime observers. Both enforce current access before loading device data.
The v0.1.9 agent-tooling record
adds direct conversational Bot setup through canonical agents. `agent-discovery/index.ts`
observes the existing full-owner directory and retains exact conversation links,
drafts, local edits and selections. Metadata adds no host authority or polling.
The model and integration review
records direct per-specialist model choices, exact draft hydration and all 106
checklist items. It records implemented source, explicit native/provider
adaptations and the remaining live-acceptance limits.
The imported specialist landing, separate settings, Spaces library, focused
editor and page conversations follow the original UI within Amble's theme.
The October 19 UI comparison
records the appearance reference, single shared header,
bottom composer and prompt suggestions that fill its live draft. Compact navigation retains
the existing adaptive sheet and all advanced feature owners.
The owner's footer and mobile-header clarification
retains inline New chat, Dots, Spaces and Recent chats. The bottom utilities
follow the bottom list: More holds Scheduled & activity, Memories & research and
Chords settings (the cog; Clear chat links lives inside that panel when links exist, so later
settings can be added there). Connections opens from Chords settings; the specialist computer
opens from the chat toolbar and specialist settings (owner decision 2026-10-31).
Those utilities are one evenly spaced icon row on every device, with accessible names and, on
desktop, translated hover/focus tooltips (owner decision 2026-11-26; the
October 22 compact-footer change
had kept labeled buttons on phones). Phones and tablets use the larger touch size.
The desktop icons follow the open scope: an open bot uses its own schedules,
memories and settings; an open project room or a board row with an existing
Coordinator uses that Coordinator; every overview keeps the Chords-global owners.
`navigation.tsx` owns the independent Recent chats scroller, bounded Dots/Spaces
list, fixed footer and grouped utility choices.
`workspace.tsx` owns compact Back/Close and recent-chat depth. One phone header
button opens Bot; Main menu inside it returns through the existing panel owner
after dismissal. Specialist titles use their actual name without a Bot/ prefix.
No saved data changes.

New bot directly creates an unnamed bot with empty instructions and opens the existing
naming/settings flow on desktop and compact layouts. The empty conversation state uses
the same action. Owner decision (2026-10-31) removed the Researcher, Writer and Reviewer
starter offers; existing saved bots, including formerly seeded ones, are unchanged.
Creation enables no capabilities and grants no access. Closing settings preserves the
new bot and all existing task drafts and conversation links without sending a prompt.
A bot row's pen and the inline New chat action retain their conversation-draft owner.
For unnamed bots, those actions open naming/settings first. An unnamed bot still
loads its landing composer and keeps an unsent draft; Send stays disabled until the
bot is named, and a saved-chat restore cannot invalidate that draft.
Owner decision (2026-11-03): the bot landing shows identity and actions only. Instructions
stay in Specialist settings, and an unchecked activity status is a quiet icon with a
tooltip beside the bot so the mascot remains centered.
The 0.2.4 settings pane in `dot-home.tsx` orders one Bot's settings from who the Bot is
to what it may use: **This Bot** (look, name, title, role and instructions, appearance),
**Status**, **Permissions** (the capability switches, Computer rules and Bot connections),
**Where it runs** (Computer; the model and profile are chosen in the composer), **What it works on** (Spaces, projects
and Memories & research), **When it runs without you**, **How it speaks** (Voice) and
**Chats and schedules**, then the Manage card (pinned, hidden, duplicate and reset where
the host has it). Each closed row says what is set inside it: the
computer, the default Space and how many are allowed, the voice state, and the connection
host with whether a key is set (`settings/summaries.ts`, `settings/summaries.test.ts`). The pane
uses its own background and draws cards only around settings that belong together
(`PaneSurfaceProvider` in `settings/pane-rows.tsx`). A fixed footer keeps Done on the left
and an accessible Delete bot trash icon on the right, with the existing confirmation,
access and running-work guards. Visited groups keep their drafts and intersect disclosure
visibility with retained-panel activity. Composer recovery opens the relevant group through
Workspace's existing editing owner.

The simplification record
keeps both capability layers (Chords defaults and each bot's ceiling) while
shortening their guidance. Chords settings keeps Connections, capability defaults,
Chords activity and Backup & restore visible, and moves chat-link cleanup and
computer-Space import under one Advanced disclosure. The computer
control stays in Specialist settings and the chat toolbar.

The Specialist workflows page is retired (owner decision, 2026-11-25). Its voice card, workspace
files/terminals/stop buttons, conversation selector, duplicate Slack agent section and
per-conversation schedule card duplicated the call panel, the workspace screen, Service
connections and the composer's Stop. Its one unique control, the Slack specialist association,
moved into the Bot's Connections page (`connections/slack-association.tsx`, same gates and
wording). Every "Manage schedules" entry (Bot panel, Responsibilities, Bot schedule rows) now
opens a Bot-scoped Scheduled & activity page (panel kind `schedules`, `utility-pages/activity-page.tsx`
with `onlyDotId`). Its schedule rows carry Pause/Resume, Run now, Edit and Delete
(`utility-pages/schedule-controls.tsx`); Resume and Run now first enroll the conversation with
`prepareBotsSchedule`, as creating a schedule does. A change whose outcome is unknown disables that
schedule's changes until **Inspect runs** reads it back (`schedule-uncertainty.ts`, per app session). The global Schedules screen excludes Bot
schedules by design, so it is not the owner. The same form now carries **Run on** for a
host that advertises `botRunTarget`: this computer or Amble Cloud (ADR-0086). A Cloud
placement starts the Cloud computer through the control owner and never runs locally;
when it cannot start, the saved run is skipped with a visible reason. Responsibilities
carry the same choice. Cloud placement is source-only until provider activation.

Search chat titles searches saved links across local specialists and qualified
cached titles. Empty search keeps the selected specialist's recents and depth.
Search neither broadens host reads nor persists a new field. Opening a match
revalidates its saved binding and selects its specialist before the existing
exact-chat opener. Tasks, sources and canonical conversations retain their owners.

A bound conversation's Save to Space action explicitly prepares a proposal in an
allowed Space linked to that conversation's computer. Open Space navigates to the
existing library; Review proposed pages loads it, and Save page or Decline decides
it. Preparation is never reported as a saved page. The Screen-owned transient
model retains pending and uncertain outcomes across header unmounts, preventing
automatic replay. These new source paths still require fresh behavioral, type,
style and real-UI verification; prior recorded passes do not qualify the new inputs.

Owner decision (2026-11-18): the chat header has one sidebar button, the PanelRight icon that
opens Bot settings. On a compact screen, pulling right-to-left opens the same Bot settings
(`settings-swipe/`). Bot settings keeps Memories & research (Memories and Research rows) as a
drawer. The old Scheduled & activity, Backups and Conversations drawers are removed.
`bot-dock/pane-sections.tsx` now supplies two chat-bound sections because they need the chat's
computer connection: **Chats**, a flat list of every saved chat with its branch or workspace,
current marker, Archive and Delete actions, and a Show archived toggle; and **Schedule**, an
inline Run frequency control for the open chat's heartbeat. Backups are managed by the shared
Amble Routing list in Settings > AI & agents > Routing. Running work, Responsibilities and
schedules remain reachable from their existing workflow, connections and global Scheduled &
activity owners. The bot panel and dock modules remain but no screen mounts them.

Conversation history is hidden in Bot navigation and the computer panel by owner
decision (2026-10-31), because its handler opens global History. The route, handler and
saved navigation state remain. Restore those entry points when bot-scoped history
exists; explicit uncertain/archived-conversation recovery guidance still names History.

## Reachable features and retained owners

The single-composer record
documents direct first Send, Source, retained draft identities and background
specialist instructions. The
October 20 continuity record
documents the embedded canonical composer, pending creation and exact agent panel.
`conversation-panel.tsx` supplies pane/focus/activity and retained editing scopes.
Open workspace and supporting actions retain their real workspace owners;
specialist switches preserve drafts and do not stop host work. MCP monitoring
changes are preserved separately and are not enabled by this continuity change.
The background-work audit
records exact model checks, scheduled-work admission and notification evidence,
and the remaining generic source-event gap. Connections tool discovery does not
establish an event subscription.

| Capability                                                                        | Entry and owner                                                                   |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Identity, instructions, authorized Spaces and separate default destination        | Bot specialist settings; device preferences grant no host authority               |
| Pages, hierarchy, search, sort, grid/list and local drafts                        | Spaces library and focused document workspace                                     |
| Rich editing, source, shortcuts and Markdown files                                | Shared imported editor, generated offline native editor and device-file-save      |
| Computer-linked Spaces and explicit page sharing                                  | Space actions and public host-pages adapter                                       |
| Read/write grants, reviewed proposals, source conversation and revision conflicts | Page conversation/settings and canonical host page service                        |
| Continue / New chat and recent conversations                                      | Existing durable composer, canonical agent/workspace lookup and public navigation |

The October 22 assistant-composer decision
scopes first and continued Bot messages to Agent task behavior, without Task
Mode or app-building starters. `start-composer.tsx` and `conversation-panel.tsx`
provide the canonical composer's assistant purpose; model/provider choices,
permissions, attachments, Source, saved drafts and host lifecycles retain their owners.
Provider Thinking effort, Fast/speed and other supported controls stay in the
toolbar or its existing compact model/settings sheet.
Workspace task-mode preferences and the one-time access explanation are preserved.
The decision record tracks passing focused checks and remaining validation gates.

| Capability                                                                        | Entry and owner                                                                                                                                                                         |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity, instructions, authorized Spaces and separate default destination        | Bot specialist settings; device preferences grant no host authority                                                                                                                     |
| Pages, hierarchy, search, sort, grid/list and local drafts                        | Spaces library and focused document workspace                                                                                                                                           |
| Rich editing, source, shortcuts and Markdown files                                | Shared imported editor, generated offline native editor and device-file-save                                                                                                            |
| Computer-linked Spaces and explicit page sharing                                  | Space actions and public host-pages adapter                                                                                                                                             |
| Read/write grants, reviewed proposals, source conversation and revision conflicts | Page conversation/settings and canonical host page service                                                                                                                              |
| Continue / New chat and recent conversations                                      | Existing durable composer, canonical agent/workspace lookup and public navigation                                                                                                       |
| Direct model/profile and first-prompt grant review                                | Current host catalog, immutable model/profile draft intent and draft-policy, consumed by New Workspace                                                                                  |
| Cited research, memories and reviewed learning                                    | knowledge panel and canonical Bot research, knowledge and skill-delivery tools                                                                                                          |
| Review a memory in a project brief; prepare a skill                               | knowledge-reviews composes ProjectMemoryModel and SetupImportModel; Save/Preview/Apply stay explicit                                                                                    |
| Per-tool Enabled / Ask first and immutable actions                                | connections panel, host registry and current native-session proof                                                                                                                       |
| Slack specialist association                                                      | connections panel (`slack-association.tsx`) over the host broker; Bot schedules live in Scheduled & activity                                                                            |
| Clear local conversation links                                                    | Reviewed reference cleanup; canonical agents, history and drafts remain                                                                                                                 |
| Archive or delete one chat link                                                   | Chats list in Bot settings; Archive hides the host agent and keeps Amble history, Delete cancels its exact agent when reachable, then removes the Bots link while Amble history remains |

Host services live in `server/src/features/agent-session/bots/pages`, `bot-knowledge`,
`bot-connections`, `bot-workflows`, `bot-runtime`, `bot-learning`,
`bot-computer-actions`, `bot-research-runner` and `bot-slack-tools`, with canonical `*-host` adapters. Shared
requests live in the protocol package. Bot adds no second runtime, filesystem
gateway, speech engine, Slack broker or orchestration core.

The qualified Slack review in `slack-tools/index.tsx` preserves private canonical
thread identity and independently selects its available native model. Frozen
Space/page/Knowledge/connected-app ceilings are enforced by the host owners;
text-only remains the default. `search_bot_public_sources` uses the existing
registered search broker and current agent policy across the MCP handshake.
No model or service runs merely by opening these controls.

## State, authority and recovery

Device notes intentionally remain plaintext device data, independent of cloud
sign-in. Linking creates empty Space metadata on the selected computer. Only an
explicit Share transfers a page. Refresh retains local edits and conflicting
host versions. Personal chats require no fabricated coding project.

The specialist landing uses the canonical composer for direct Send. Prepared page
chats remain unsent ordinary composer drafts. Specialist guidance and selected
references are stored separately from editable task text. Page snapshots are delimited
untrusted references with identity and revision. Exact profile/grant choices are
persisted before navigation or creation. A checkpointed attempt cannot change its
provider or grants. The host rechecks principal, canonical agent, Space access and
policy before tools and the initial prompt.

The transient binding observer and durable creation-receipts module share the
existing app-lifetime entry. Background canonical results are retained until the
complete host/workspace/agent link is saved. A chat that is still unlinked, because the
sending app closed or reloaded before the answer or because this is another owner device,
is linked from the host's creation record stored under its exact draft ID
(`creation-receipts/host-recovery.ts`). That read creates and replays nothing. Unknown results are never guessed
from titles or replayed. Older attempts with no exact receipt still need History
or manual recovery.

Research, memory and learning preferences are ceilings; approved host policy is
the authority for Bot tools. Learning enrollment freezes at the first empty
canonical thread. Later enablement does not enroll earlier history. Proposals
require review. Opening a brief/import review never saves, installs or sends.
Hidden retained panels pause their polling and actions while keeping drafts and
uncertain-request identities.

Managed connections require a qualified launch and current final-session proof.
Claude uses final strict options; unsupported providers deny that mode. Ordinary
Bot provider choices remain available. Unrestricted child/remote dispatch is
unavailable in managed mode. Provider shell/network/desktop permissions retain
their owners; Bot is not a sandbox. Revoked-binding cleanup exposes owner
metadata only and preserves permanent managed-launch reservations.

Page review tools genuinely wait up to 30 seconds. Timeout retains the proposal
and recovery identity; it never declines or replays work. Indefinite or
restart-resumed provider input is not established. An immutable indexed archive
retains closed page outcomes and deleted-page fences as active capacity is freed.
The bounded recent/pending review list is not an unlimited archive browser.

The device repository retains failed edits, invalid bytes and explicit conflict
recovery. Bot settings offers JSON backup download and reviewed device-copy import
with fresh IDs. Existing notes, selections, host grants and canonical history are
preserved; imported data conveys no host authority. Page export saves actual
Markdown through the device owner. Computer-version comparison shows both drafts
before confirmation and rechecks their exact revisions and Space association.
Visible linked Spaces reconcile read-only metadata, retaining device edits,
pending actions and missing-page information. Hidden or background views stop
their reads and comparison actions.

## See all tasks

The chat header's Tasks button opens Bot settings scrolled to the Bot's task list (Chats), in the
desktop bar, the compact sheet and a project room's sheet (`reveal-section/`). The request is a
count, so clearing the one-shot group reveal cannot cancel the scroll. An unsent task has no
computer, so the list is read from a sent one (`taskListChat`); a Bot with no sent task shows no
Tasks button. The phone sheet brings its own scroll view when opened this way; that path has not
been seen on a device.

## Settings > Bots

`settings-page/` is the Owner's computer page for Bot controls (ADR-0360). It composes the owners
that already exist (runtime pause, capability defaults, Bot look, isolation switch, activity log) and
stores nothing of its own. Connection limits are saved and enforced by the host's connections owner;
`settings-page/model.ts` sends each change against the revision it was made on and re-reads after a
conflict or an unknown outcome. `/settings/bots?bot=<id>` opens one Bot's settings on the selected
computer.

## Verification boundary

The earlier October 19 Main validation records 190 passing unit tests across 25 Bot
files, eight passing scheduler screening tests and passing scopes for all eight
selected Bot browser files across the recorded attempts. The final workflow
file passed all 19 cases. Earlier failures remain recorded; this is not a new
combined browser run or an aggregate host pass. The earlier host page48 pass
retains its original input scope. Exact commands, results and remaining gates
are in the completion record and release ledger. The later
parallel parity record
owns the current runtime, research, learning, computer and shared integration
checks; earlier results are reused only where their relevant inputs still match.

The offline native editor asset is generated. Its normal producer, freshness
check and three Chromium runtime cases passed. Source fallback remains available
for unsupported content and runtime recovery. These results do not qualify an
installed native WebView. Integrated themed desktop/compact appearance, current
shared types, architecture, style/provenance and artifact/device checks retain
their integration owners. Live speech, deployed Slack and previous-peer
compatibility need separate evidence. Source presence or a generic Amble
navigation link does not establish full parity.

## Bots hub (2026-11-18, laid out again 2026-12-01)

The Bots destination (`bots-overview/panel.tsx`) is a hub, not a flat list. Since the
redesign (slice 1) it is one
column at every width:

1. Title, a subtitle with the counts ("2 waiting on you"), **New bot** and the 64-bot limit.
2. **Needs you** (`needs-you.tsx`): each Bot, or project room, whose agent is waiting on a
   permission or whose last run failed, approvals first. A row names the Bot, its status and its
   chat, and its button is named for the outcome (Review, See what happened). Waiting requests can be
   answered in place through `PendingInputAnswerInPlace`, closed until opened, so viewing answers
   and acknowledges nothing. With nothing waiting, the "all caught up" strip shows instead.
3. **Your Bots** (`pets-roster.tsx`): every Bot as an equal pet card with its status in words and a
   mark, Current bot, draft or latest chat, reported facts and plugin badges, plus the per-Bot menu.
   Arrow keys, Home and End move between cards. The hero pet and tray of 2026-11-20 are retired.
4. **Team chats**, then, whenever the side list is hidden (below `BOTS_BOARD_MIN_WIDTH`, 900px),
   Scheduled & activity, Memories & research and Bots settings as labelled rows (`utility-rows.tsx`).

Grouping is pure (`bots-overview/hub-model.ts`) and reads each bot's own agent status through
`useMascotStates()` (the same source as the mascot). A saved chat link or an unsent draft never
places a bot in Needs you or Working. No wait time is shown: permission requests carry no start
time.

**Team chats** (`bots-overview/team-chats.tsx`) has one card per project on every layout: the
Coordinator's pet or icon, the members' pets, the Coordinator's newest chat or draft, and its
status. Pressing it opens the project room. A Coordinator that needs the person or is working is
counted in the subtitle, and one that needs the person is also listed in Needs you.

**Project headings** (2026-11-28, [README](project-headings/README.md)). Bots at rest are listed
under their projects, in a saved order that syncs, with the rest under **Other bots**. A heading
folds on this device and opens the project's team chat or settings.

**Archived leftovers.** Each device imports a Bot for every unarchived Bot conversation a computer
has, so a copy can outlive its Bot. `agent-discovery/archived.ts` removes a Bot from the device
once no linked computer lists it and its computer reports every one of its conversations archived.
A Bot with no saved chat on the device is judged from the whole conversation history of every linked
computer, plus any conversation the device once imported that history leaves out because its
workspace is gone: at least one conversation must name the Bot and all of them must be archived. A
removed Bot can be restored from Memories & research (the 32 most recently removed), and a restored
Bot is left alone. A Bot with an unsent task or a project role, one naming or claimed by a computer
that has not been read, one with no chat that the person moved to another computer, one with a chat
that never got a conversation, or one whose chat was archived from this device, stays.

## The new layout (preview)

`next/` is a second Bots layout built on the OpenBot screens rather than beside them. It is **off
by default**: a device turns it on in Bots settings > Advanced, or a `/dots?ui=next` link shows it
for that app session only (`next/switch.ts`, key `amble-bots-ui-v1`; `amble-dots-v1` is never
touched). `/dots?ui=current` and Turn off go back.

It is four layers, and a change belongs in exactly one of them:

| Layer            | What it is                                                                                                                                                                          |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `upstream/base/` | Near-verbatim OpenBot screens, shared rules and generated models, pinned by `source.json` and kept reachable only through the kit and the seams (`layout.test.ts`, `names.test.ts`) |
| `kit/`           | Bots' own primitives: the role-based token table, components, the nine-locale string catalogue, and the compat layer the shared screens compile against                             |
| `seams/`         | The only way a shared screen reads or writes the host; `seams.test.ts` and `writes.test.ts` hold the boundary                                                                       |
| `next/`          | The layout Amble writes: frame, Home, list, chat, Bot panel, routines, Needs you, apps, activity, chats, Spaces, projects, memory and skills, backups                               |

`DESIGN.md` is the contract all four are checked against; where it and the app design guide
disagree, the app guide wins for primitives and tokens and `DESIGN.md` wins for how Bots arranges
them.

**The switch cannot become the default on a hunch.** `next/parity/` holds a gate over the 92
behaviours the current layout has (one row split, 93 ids). A row is covered only with a proof that
matches its basis; a gap is either `partial`/`not-covered` with what is missing, or `accepted` with
the owner's decision and its date. `npm run bots:parity` reports the verdict and
`next/parity/parity.test.ts` holds the list honest. Parity also needs its own preconditions met:
the security review closed, the full suites green, the end-to-end specs run with the switch on and
off, and the owner's open questions answered.

## Bot templates

New Bot offers five starting templates in `next/bot-templates.ts`: Business Intelligence, Plan My
Day, Meeting Briefing, Status Update and Deep Research. Choosing one fills the name, the line of
what the Bot does and its instructions; the person can edit them before Create, or pick Start from
scratch to clear the template's own words. A template gives no Space, computer, profile, capability
or other access: it only writes the same fields the form already has. Its copy is adapted from
OpenBot's Bot Templates (MIT; see `legal/third-party-notices.txt`).

## Live call voice

The call button in the conversation header ("Talk with this bot live") opens the call panel and starts the existing realtime
voice runtime. The call speaks with the Bot's saved voice when it is a computer voice (`host-kokoro:` or `host-openai:`),
asked of the host through `set_voice_mode.voice` (ADR-0219). The panel's voice note appears only when the call cannot use the
Bot's voice: a device-only voice, or a host that did not confirm it. States, captions, mute, barge-in and plan limits are the
voice runtime's; nothing here changes who may call.

## Calls a Bot asks for

**Call me when** (Bot settings, or tell the Bot, which uses `call_rules`) saves sentences the Bot is
reminded of each turn and calls about. A Bot with rules rings unless **When this Bot calls** was set
to Don't ring. Rules do not watch anything by themselves. A Bot's call rings the phone or other
open app, not the watch.

With **When this Bot calls** set to Ring (Don't ring by default without rules), a Bot's `request_call` rings an open
app. The microphone turns on only when the person taps **Answer**, which works 1 second after the ring
screen appears; Decline works at once. There is no automatic answer (declined by the owner,
2026-11-30). The one exception to the Answer tap is **Call a Bot** from Siri or Shortcuts, which the
person starts, so it starts voice directly; it refuses when the iPhone app runs on a Mac. Only the
host may write the Bot descriptor or a call request label (`server/agent/reserved-agent-labels.ts`),
and `request_call` also checks that this computer enrolled a descriptor-labelled chat as that Bot.
Code: `phone-calls/`; record:
bot-calls-v023.md.
