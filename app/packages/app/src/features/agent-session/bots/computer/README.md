# Chords computer destinations

Public entry: `index.ts`. `BotsComputerSettings` (`computer-settings.tsx`) composes the existing host client,
workspace files/terminals and the built-in browser owner. The strict optional
`Dot.computerBinding` stores a nullable workspace and discriminated source for a
computer. Legacy v1 records remain unbound. Space sharing/defaults, profiles and
conversation grants are separate.

A bot's computer is not chosen here. `resolveDotComputerServerId` derives it from the
computer its chat was started on: the newest chat with a host, then `modelBinding`, then
the legacy `computerBinding`. The settings section shows it read-only ("Running on ..."), and shows an
empty state with no workspace or browser controls until a chat has started. Choosing a
different computer than the chat's was removed by owner decision (2026-11-02). Picking a
workspace/source persists `{serverId: resolved, workspaceId, source}` through `onChange`.
A saved binding for a different computer than the resolved one is kept as stored but is
stale: the settings section treats it as unselected (`effectiveComputerBinding`) until the user
chooses a workspace on the resolved computer, which then replaces it.

`autoBindOnChatStart` (called from `screen.tsx`) fills the workspace (the chat's own hidden workspace) and the first
available Amble browser as soon as a chat runs, without the settings open. It never replaces a saved choice on the
same computer; a destination saved for another computer is stale and is replaced. There is no cloud-browser source yet.

Chords bots are workspace-agnostic: their conversations run in a host-created
hidden background workspace per bot, and the workspace list here includes
background workspaces so that workspace is selectable. A bot never uses a user
project workspace as its placement; explicit workspace context is separate.

Bots use Amble's built-in Chromium browser as their saved source. Legacy saved `desktop` and
`host-app` sources remain in device data and report unavailable; they are never silently
replaced by another source. Owner direction (2026-11-16) reverses the 2026-11-15 removal of
desktop for bots at the **Desktop** section level only: see `cloud-desktop.tsx`.

**Cloud desktop (`cloud-desktop.tsx`, `cloud-desktop-cycle.ts`, `cloud-desktop-model.ts`; moved 2026-11-22).**
It is on the Computer pane's **Screen** tab (`computer-pane.tsx`), not in settings. When the Bot's host advertises
`server_info.features.botCloudDesktop` and the Bot runs in Amble Cloud (`conversation-panel.tsx` reads both and passes `cloudDesktop`), the Screen tab is
available even when the Bot has no browser, and the header's monitor button appears for it. While the pane is shown and
the host is online, `startCloudDesktopCycle` is the single poller: it calls the injected `BotCloudDesktopPort` `ensure`
once, then reads `status` (and `preview` while running) every 2 s. The section shows the status line, the latest preview
frame, an **Open desktop** action that opens only an `https:` takeover URL (`safeDesktopUrl`), and a **Stop desktop**
action on the existing `stop` request (the host reports the status after stopping; the section says it is stopped instead
of showing the NO_RUNTIME copy). A failed or timed-out
`ensure` is not terminal (the host may finish starting after the client stops waiting): status polling continues, and a
section that has never read a status after a failure says it could not be reached instead of "Starting". Every response is
fenced: hidden panes, another Bot or another computer stop the cycle and drop late replies; state is cleared on each
restart. The client waits 120 s for a starting request (`bot-desktop-timeout.ts`, longer than the control service's 90 s)
and 30 s for reads. Without the capability, a port, a connection or a shown pane nothing is requested and no desktop is
claimed; gate failures show the placement reason (NO_ENTITLEMENT, WEB_ACCESS_OFF, NO_CAPACITY, NO_RUNTIME, REVOKED,
BACKEND_ERROR). **Use this Mac instead** (the Remote Desktop chooser, which keeps view/control grants and OS consent) is
in the Bot settings Computer section. The phone's activity-only pane shows no desktop.

**Computer settings (2026-11-22).** The standalone Specialist computer panel (`BotsComputerPanel`, `panel.tsx`) is retired.
Its content is `BotsComputerSettings`, rendered inside the **Computer** section of the Bot settings sidebar
(`dot-home.tsx` `DotSettings`, `tools.renderComputer`), wired by `settings-host.tsx` (`BotComputerSettingsHost`).
The pane footer's **Open Bot computer settings** opens that sidebar at Computer (`controls.editDot(dotId, "computer")`);
the old `?panel=computer&specialist=..&conversation=..` links open the conversation and then the same section. The
old-to-new map is `docs/implementation/bots-computer-fold-20261122.md`.

Selection writes device metadata only. Opening saves Bot first, verifies the
exact live client and saved target after awaits, and rereads the source or active
workspace directory. Hidden/dismissed/reselected targets cannot consume replies.
There are no timers or background requests. Reopening retains the saved selection;
availability and host permission come freshly from their existing owners.

**Amble browser on this device** is the only bot source. It requires Electron, the
explicit selected host/workspace's existing public tab membership and a current
nonprivate browser record. A `profilePartition` record is never persisted as a
bot source. Navigation opens that exact existing browser tab, where the
normal address bar and controls remain. It supplies no remote-host browser or
automation permission and no persistent isolated browser profile.

Files and terminals require a workspace explicitly selected on the chosen host.
An active directory read verifies it again before navigation. No conversation or
default Space supplies a replacement. Terminal listing is workspace-scoped, and
opening checks exact terminal/workspace membership again; older unscoped replies
are unavailable. Creation, process/input/output/clear and filesystem decisions
remain in the actual workspace tools. Directory lookup is bounded to 32 pages of
200 and fails explicitly at that bound, never substitutes a workspace.

No provider starts, OS input, app launch, terminal creation, account setup or
credential collection occurs when selecting or opening a destination.

`BotsComputerAutomationPanel` is a separate explicit host permission review for
an existing exact Bot conversation, host, workspace and selected nonprivate Amble
browser tab. Refreshing or saving the destination never grants automation.
Grant/revoke require current owner authority and exact expected revision. The
host's browser-tools preference, canonical workspace membership and native browser
owner remain authoritative.

The host `bot-computer-actions` module composes existing browser automation for
navigate/read/snapshot/screenshot/click/type/key/scroll. Inputs require a one-use,
30-second snapshot receipt tied to the exact grant, specialist binding and durable
pause/resume revision. Before input, a fresh native snapshot must match the
original page identity/content; native element fingerprints still run. Revoked,
changed, missing or disconnected sources fail closed. Raw browser tools cannot
bypass current Bot membership even when a Bot grant is missing or revoked.

The bounded redacted computer journal stores actor/action/status/time and opaque
target IDs only. Canonical file/shell observations retain their existing history
and authority; this journal does not execute them. `BotsComputerActionCard` renders
canonical browser action state, snapshots and actual screenshot results, with an
injected Open computer action. It creates no polling stream or viewer authority.
The October 19 [implementation record](../../../../../../../docs/implementation/bot-parity-computer-20261019.md)
records source tests, shared integration and remaining native/live boundaries.

**Browser help card (2026-12-03).** A Bot's `request_browser_help` card prints the
Bot's own worded reason and opens the live view in place while the request waits.
The view offers Take control, Hand back and Cancel request; Open browser opens the
Bot's browser side pane (`browser-panel.tsx`), never its settings page. A finished
request names how it ended (finished, expired, cancelled, interrupted). The host
answering the tool is the same host that serves the view: `request_browser_help`
refuses at once with `BOT_LIVE_UNAVAILABLE` unless an interactive desktop tab
channel exists (`live_frame` plus `live_input`), so a headless or view-only host
never makes the Bot wait ten minutes for a person who cannot act. `botLiveBrowser`
is advertised only when a connected host can produce pixels (`screenshot` or
`live_frame`), not merely when any browser host is registered.

**Following the Bot's tab (2026-12-03).** The view reads the tab from the Bot's
latest successful browser action (`AgentBrowserActivity` over the same broker both
`browser_*` tools and `bot_browser_*` actions use), not only from the saved
computer grant. A tab the Bot opened (`new_tab`), a popup it then acted in, or a
switch through the general browser tools is shown as soon as the Bot acts there.
The grant still owns the workspace: a target outside the granted workspace is
refused with `BOT_LIVE_OTHER_WORKSPACE`, and the view says it cannot show that
browser instead of displaying a different page. A closed granted tab therefore
reports unavailable, never a stale or substituted page.

**Computer pane (`computer-pane.tsx`, 2026-11-20).** The side or stacked slot beside a Bot's chat
shows `BotsComputerPane`: Screen and Terminal tabs, a chip naming the Bot, one status line (the states are
`computer-pane-model.ts`, pure and tested), one emphasized Take control / Hand back / I checked the page
button, and Activity. The Terminal tab embeds the app's `TerminalPane` for the Bot's newest terminal (`use-bot-terminal.ts`,
`bot-terminal-view.tsx`), watch-only until Take control, with the same single hold as the screen
(`computer-terminal-model.ts` is its pure state map; `docs/implementation/bots-terminal-20261121.md`). Control state,
frames, polling, streaming and stale-response fences live in `useLiveBrowser` (`live-browser.tsx`), shared with
the transcript card, so the two never disagree. Where the Bot's tab is this computer's real Browser tab, taking
control mounts that real webview; remote and phone use the `live_frame` and `live_input` stream, and the pane
says when only screenshots are available. While a person holds control, the same view offers the editing and
navigation keys (Backspace, Enter, Tab, Escape and arrows) on desktop and phone through the same input request;
pressed and typed values are never logged or stored. Reading who has control needs no
computer grant but every screenshot does, so a screenshot refused with `BOT_LIVE_REVOKED` turns the Screen tab into
the no access state with no Take control. While the agent is driving its own browser, the pane then shows that tab
watch-only through `useAgentBrowserView` (ADR-0362), which needs no grant and adds none (owner, 2026-12-13). Activity (`computer-activity.ts`) is derived from the conversation's
tool calls, never from a second store: browser actions, shell commands with exit code and file reads, newest
first, bounded to 100, without typed text or URL queries. Pressing a row scrolls the conversation to its tool
call (`message-scroll.ts`, registered by `agent-stream/view.tsx`; web and desktop). "Open Bot computer settings" is
always in the pane footer. Copy is in `i18n/resources/bots-computer-pane.ts`
(keys in `computer-pane-keys.ts`). The old-to-new map is `docs/implementation/bots-computer-pane-20261120.md`.

**Header button (2026-11-21).** `open-agent-browser.ts` never opens the computer settings. The
header's monitor button (`bot-header-computer`) appears only while the Bot has a browser (`findAgentBrowser`: a
saved one, or one open in its chat's workspace), a terminal (`useBotTerminal`), a live view (the Bot has a chat and the
host advertises `botLiveBrowser`, on this computer or in Amble Cloud) or a cloud desktop (the Bot runs in Amble Cloud and
the host advertises `botCloudDesktop`), and opens the Computer pane. The live view makes the Screen tab available, so a
local Bot's screen can be watched too. With none of them, the button is hidden. With only a terminal the pane opens on its Terminal tab and the Screen tab is greyed out
(`hasBrowser`). Settings stay reachable from the sidebar's Computer group and the pane footer. A Bot with a cloud desktop opens the pane
on its Screen tab.

**Moving where a Bot runs (2026-11-21, owner decision; replaces the 2026-11-02 read-only rule above).** Choosing a
computer in the Bot settings sidebar writes the device-local `DotsData.runsOn[dotId] = {serverId, at}`
(`moveBotToComputer`). `resolveDotComputerServerId` honours it until a chat is created after `at`, then the chats
decide again, so a move never overrides work that started elsewhere. The next chat starts on that computer
(`start-composer.tsx`); existing chats stay where they are, and the model binding is kept (a model saved for another
computer shows as unavailable until chosen again). It is not sent to any computer.

**Computer rules editor transport (2026-11-22, ADR-0173).** `BotsComputerSettings` renders `BotComputerRules` when it is
given `rulesPort`; `settings-host.tsx` supplies one (`rules-port.ts`) for the open (else newest) conversation's Bot when
the host advertises computer actions. It rides the existing `bot.computer.request` (`policy_read`, `policy_write`, `policy_check`), Owner
only at the host. A save that loosens the rules is not applied: the host prepares the existing Owner approval and the
editor says it is waiting. "Try a site" asks the host's own evaluator about one address (saved rules, or valid unsaved
edits) and shows allowed or blocked and the deciding rule; nothing is opened. A host that does not know the actions
answers with its own unknown-request failure and the editor says the rules are not available on that computer. Only the
engine's fields are shown (`effect`, `kinds`, `pattern`, default, ask-first); richer CEL fields are a known gap
(`docs/implementation/stage2-approvals-20261122.md` section 6.5). New strings are in `i18n/resources/bots-standing.ts`.
The rules cover the Bot's computer actions only, and the editor says so. The host answers `BOT_COMPUTER_NOT_SET_UP`
when it has no record of the conversation as any Bot's; the editor then says to start a new chat with the Bot.

**Moving schedules and memory.** Changing a Bot's computer moves nothing by itself. `computer-move/bot-data-rows.tsx`
adds one row per other computer the person owns: after a confirmation it pauses the Bot's active schedules there,
creates them for the Bot's chat on the current computer and copies its memories. The app reads one computer and writes
the other with existing requests (`bot-data-hosts.ts`); connections, credentials, chats and files are not copied.
Schedules limited by a run count, chained, tied to a usage reset, on an interval or owned by a responsibility stay.
