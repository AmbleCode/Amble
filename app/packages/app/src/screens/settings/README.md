# Settings navigation

## Permissions and Workspaces tabs (0.2.9)

This section replaces the placement statements below where they differ.

- **Permissions** (`permissions-page.tsx`): the permission switches and wake, code safety warnings,
  tool approval rules, agent protections, what agents may control (computer use, remote desktop,
  work on this computer) and access from other computers.
- **Workspaces** (`workspaces-page.tsx`): archive after merge, worktree folder and retention,
  cleanup of subagents, scratch files and artifacts, and Metadata generation. Projects lists
  projects only.
- **Daemon** keeps status, wake, the built-in daemon, updates and restart. Resume on startup, the
  agent limit and idle cleanup are on **Performance**.
- **AI & agents** owns skills (Skills tab), AG-UI providers (Providers tab) and the usage limits
  (Usage tab). **Tools & prompts** keeps instructions, the Amble tools switch and sandboxed tools.
- Switches of the desktop app are under **General**; the real browser profile and token speed are
  under **Chat & panes**; Bot cost history is on the **Bots** page.
- Old links keep working: `metadata` opens Workspaces, and `normalizeLegacyReveal` sends moved
  permission rows to Permissions.

## Grouping and duplicate cleanup (2026-12-18)

- **One destination catalog.** `settings-catalog.ts` owns the app and computer row labels, icons
  and visibility flags; `task-groups.ts` owns the rail scope and task groups. `settings-destinations.ts`
  is reduced to the presentation access action so a section cannot be listed from two different
  registries. `task-groups.test.ts` guards unique slugs, unique catalog ids and every grouped id.
- **Tools & prompts is the single owner** of Agent configuration: Instructions (append system
  prompt), Enable Amble tools (master switch and groups), Browser tools, Orchestration skills, Amble Tools, Sandboxed tools and Usage limits (Auto Restart). **AI & agents >
  Orchestration > On this computer** keeps Model orchestration and Subagent replies; it no longer
  repeats the Enable Amble tools switch or the instruction editor. The unused duplicate
  `paseo-tools-card.tsx` and `browser-tools-card.tsx` views are removed.
- **Sidebar owns Sidebar and tabs.** The built-in rows toggles for CPU/memory/disk, Reply costs and
  Git history moved out of Appearance into `sidebar/built-in-tools-section.tsx`, next to the
  sidebar's own visibility and order controls.
- **Search follows ownership.** Show thinking, Always expand reasoning, Detail level and Chat
  outline index under Chat; Sidebar and tabs index under Sidebar; command-line installation indexes
  under General (desktop only); Sandboxed agent tools index under Tools & prompts.
- Dead duplicate host-section branches in `settings-body.tsx` were removed. AI & agents, Tools &
  prompts and their aliases render through `host-section-content.tsx` once.

## Shared chats (2026-12-06)

**This device > Shared chats** (`/settings/shared-chats`, slug `shared-chats`, rail position right
after Chat) lists the chats this device joined by link, with the existing Open and Remove actions,
the ended and expired notes, and a **Join a shared chat** button. With none saved it says "No shared
chats yet. Join one with a link." The section is `SharedChatsSettingsSection` in
`features/conversations/workspace-share/saved-chats-section.tsx`; it shares `SavedChatRow` and the
device-local store (`saved-chats.ts`) with the guest screen and reads no computer, so it works with
none paired and never appears under a computer. The welcome screen no longer carries a "Your shared
chats" button; its Settings link reaches the section. Search finds it by name, empty state and join
entry (`APP_SECTION_ROW_KEYS["shared-chats"]`).

## Add-provider recovery (2026-10-27)

`providers-section.tsx` retains the selected computer's catalog Add action and
the existing configuration writer, discovery and setup owners. Its
`provider-add-request.ts` adapter bounds the combined foreground wait to 30 seconds.
Timeouts distinguish an unknown save outcome from a saved provider whose discovery
did not finish; the catalog keeps the error visible and permits another explicit
attempt. A timeout or dismissal cannot undo a host write already sent.

| Capability                                     | Retained entry point / owner                                         | Focused evidence                                               |
| ---------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------- |
| Browse, search and official installation links | Existing catalog and selected-computer sheet                         | Existing catalog cases; search survives dismissal              |
| Add a provider and open setup                  | Existing config patch, provider refresh and `ProviderSetupSheet`     | Successful retry plus ordered save/refresh tests               |
| Slow or failed registration/discovery          | Inline catalog error and existing toast                              | Both stalled phases, late completion and rejection cases       |
| Close, change computers or disconnect          | Current request is retired; host configuration stays with its writer | Dismissal, computer-selection and abort/deadline cleanup cases |
| Catalog render failure                         | Local retry inside the still-dismissible sheet                       | Injected catalog throw, retry and dismissal case               |

The app-wide error owner remains outside this recovery boundary. These focused
fixtures do not establish installed laptop crash resolution; that requires its
logs and artifact acceptance. Browser and broad type checks retain their release
owners and machine FIFO requirements.

## Customize destination (2026-10-22)

The shared `/customize` destination adds Skills, Plugins, Integrations and
Extensions tabs, with an explicit selected-computer picker. It composes the
existing `SkillCatalogSection`, `HostPluginsPage`, `IntegrationsSection` and
`ExtensionsSection` owners; all original Settings destinations and deep links
remain available. Settings keeps its validation, save behavior, confirmations,
platform gates and host authorization.

Customize retains visited tab/computer panels and passes route focus and active
selection through `PanelVisibilityProvider` and `RetainedPanel`. Skill reads,
plugin list subscriptions/log presentation and integration connection reads pause
with panel visibility while drafts remain. Public Extensions browsing works
without a saved computer on that route; other tabs offer explicit Connect, and
native Plugins retains its platform explanation. Appearance > Sidebar still owns
navigation visibility/order. Fresh defaults hide Customize while keeping Search,
New, Projects, Artifacts, Scheduled and Bot, followed by the icon-only Appearance
shortcut; these controls can enable and reorder Customize. Existing saved/legacy
preferences missing the new ID receive an appended visible row, preserving
explicit saved choices. The labeled destination uses
`sidebar-customize-destination`; the icon-only shortcut retains
`sidebar-customize`. Scoped source format/lint passed; functional tests, types,
browser, architecture and live checks remain pending during the shared release
reservation in the retention record.

Connections > **Routing provider keys & accounts** contains Amble Agents' existing
self-permission controls in Simplified and Full. The host supplies verified paid
Amble AI defaults and preserves explicit withdrawal. Gateway management remains
Full-only and owner-authorized; self-permission remains reachable without gateway
administration. See the routing record.

Integrations belongs to the selected computer, first in **Extend** above Plugins.
It composes the existing bot sections and **Connected services** context readers,
without a separate Talk to Amble heading. Command line installation and CLI docs
belong to **This device > Editor**, with their existing local Electron owner. Old
`/settings/integrations` links redirect to the selected known computer. See the
scope and retention record.

The selected computer's **Extend > Experiments** destination composes the existing
adaptive-workflow controls through `features/providers/harness-experiments`. It has its own
`experiments` host route and Settings search entry in Simplified and Full, including
compact layouts, only on development, profile and `x.y.z-test[.n]` builds. Official
builds omit the rail and search rows and render Overview for an existing
`experiments` link; saved values stay intact. AI & agents no longer lists an
Experiments tab. Project consent, host capability/Owner checks, save/recovery and
route visibility retain their existing owners. See the
retention record.

Terminal appearance controls from v0.1.8-test now belong to the optional
Terminal Appearance extension's Settings screen and Command Center action.
Built-in Appearance keeps its other typography controls. Computer Settings >
Terminals, terminal profiles and the terminal workspace retain their existing
owners; saved appearance overrides remain device-local and survive extension
removal. See the extraction record.

The device-level Terminal page is now a **Terminal** section of Chat: the sidebar has no
Terminal row, `/settings/terminal` redirects to Chat, and the scrollback row keeps its
setting and search entry. See the
retention record.

Keyboard shortcuts' **Remote Desktop** section uses the shared binding registry,
so Close remote desktop and Exit full screen offer the same Rebind, sequence,
Cancel, Clear/Bind, Reset and Reset all controls as other shortcuts. Effective
keys, unassigned state, help and search share the existing override owner; the
focused desktop viewer applies edits without reconnecting. Browser/OS Escape
remains a platform fullscreen escape hatch. See the
implementation record.

Chat and Appearance share **Show thinking** through the reasoning-visibility
settings owner. It is device-local and applies across providers. Turning it off
hides **Always expand reasoning** without changing its saved value. Incoming
reasoning stays in canonical history; the client controls its visibility. New
explicit sends request summaries where the connected host supports the feature,
independently of reasoning effort. Older hosts retain their original request
shape. See the thinking visibility record.

**Chat navigation** replaces the Chat outline label in the Chat page and
Appearance detail controls. The existing outline rail previews prompts, jumps
to their messages and tracks the reading position on wide desktop/web panes.
The `chatOutlineEnabled` preference, localization keys and native/width gates
are unchanged; existing browser helpers use the new accessible name.
**Tools & prompts** is one computer row. It reads top to bottom as agent
configuration, Amble Tools, then usage limits: `HostToolsPage` (Instructions, the
Enable Amble tools switch, Browser tools and Orchestration skills), **Amble Tools**
(`HostToolsAndPromptsPage` in `amble-host-pages.tsx`, reached from
`renderAmbleHostSection`, so that page stays a call site), and **Usage limits** with
Auto Restart last. Auto Restart continues a chat after a usage limit rather than
changing what the agent can use, so it no longer splits the tool sections. AI &
agents no longer has a Tools & Prompts tab.

**MCP** (2026-12-21) is its own computer row, slug `mcp`, placed after Tools & prompts in
the work group. It inherits Paseo's MCP Server settings (`mcp-server/settings-page.tsx`:
server switch, addresses, access, setup guides) and appends Amble's saved MCP tools
(`McpToolsSection`, with **Test a saved tool connection**) below them. `HostMcpPage` in
`amble-host-pages.tsx` composes the two and `renderAmbleHostSection` routes `mcp` to it.
Paseo's slug `mcp-server` is a legacy alias for `mcp`. Old saved-tool links
(`tools` or `amble-tools` with an `mcp-tools*` anchor) are rewritten to `mcp` by
`normalizeLegacyReveal`. Search entries for saved tools moved with the page. See
`docs/mcp-server.md`.

`amble-tools-page.tsx` exports `HostAmbleToolsSection`: the cross-computer access switches,
real-browser profile, computer use, Conversation continuity, AG-UI providers and Metadata
generation. It leaves out the controls the rows above it already own: the appended system
prompt, Enable Amble tools, Browser tools and skills. It has no links to other pages: Skills
is a tab of AI & agents and Terminals has its own row.

The `tools`, `mcp` and `amble-tools` host slugs open the same page. Settings search finds
Amble Tools by name and sends its rows to `tools`. The section reads panel visibility through
`usePanelVisible`. The former **Computer tool registry** block and service catalog moved to the
computer's Connections page. See the
earlier retention record.

The existing continuity owner keeps its optional-host capability and offline/save
gates. Automatic context handoff remains in Amble tools; chat archiving,
visible-chat loading and idle unload have their own
**Performance** computer destination, and Overview no longer composes them.
The October 22 retention record
tracks this placement and the Shortcuts heading capitalization.
Metadata uses the same Automatic/Manual state, model picker, fallback,
documentation and host configuration writer. Its visited owner stays mounted when
offline so a Manual draft survives reconnect; retained-panel activity pauses the
provider snapshot while the route is inactive. The metadata picker unmounts when
hidden or disconnected, preserving Manual mode outside the picker and blocking
mode/model changes until active and connected. Its shared rows stack controls on
compact screens. Metadata generation mounts once, in Amble Tools on Tools &
prompts; the legacy `/metadata` link opens that page.

The Agent software catalog measures each provider row's actual available width.
Narrow rows wrap the full provider name, version, description and install guidance,
with the unchanged Add action below. Wide rows retain their existing presentation.
The catalog search, selected computer, installation/loading state and approval
owners are unchanged. The337px shared-modal browser fixture covers enlarged text;
it does not qualify native font scaling or an actual provider installation.

Appearance's **Sidebar** heading owns the info tip for device-local navigation
visibility and ordering. The top items appear directly below it, without a
second Header label. Footer retains its own heading and fixed-row explanation;
both groups keep the existing switches, reorder arrows and saved preferences.

Appearance includes **Composer indicator > Tracks** outside Advanced tools in
both work styles. The device-local choice selects Context & usage, Context, or
Usage, persists through the settings store, and retains composer drafts and
running agents. Search matches the indicator's title and row and reveals its
actual tracking control. See the
indicator record.

Computer Overview includes **Open Amble on startup** through the public
`features/navigation/open-on-startup` entry. It appears only for this device's Electron host
and changes the installed app's native login item. The OS owns persistence;
development explains availability and unsupported Linux omits the control.
Loading/saving, safe errors and OS approval/blocking remain feature-owned.
Existing host rows, daemon lifecycle, connection settings and remote authority
retain their owners. See the feature README and October 7 startup verification record.

Settings lifecycle helpers now re-export the shared `runtime/host-lifecycle.ts`
owner. Restart still preflights the selected host's status and confirms a different
ready worker PID on the same host, including when reconnect loses the restart
acknowledgement. Update also confirms the installed version. An optional abort
signal lets provider setup retire its wait when closed or switched to another
host; Settings callers retain their existing behavior and confirmations. Provider
setup rechecks setup and models after confirmation. See the
install and refresh record
for source evidence and remaining acceptance.

First-run onboarding is retired (2026-10-01); General no longer offers Setup guide.
Optional setup remains in its actual owner: Appearance for work style, Account for
sign-in/membership/account computer pairing, computer Overview for naming, AI & agents
for providers/keys/local models/consent, Amble tools for built-in agent tools,
instructions and bundled skills, Orchestration for cross-computer tasks, and
Permissions for computer access, Paired devices & apps for device grants, and Remote desktop for capture
status and saved gateways. Computer and
provider restart controls retain their existing confirmations. The Library's Add
a computer action opens the same Settings connection-method flow. See the
retention record.

Appearance starts with Your experience: Guided and Developer. The experience-mode feature
owns the selector; the existing app-settings store persists it locally. It changes visible
controls and copy without changing connection permissions or other saved preferences.
Developer renders the chat detail, Sidebar, font and syntax controls directly, without
an Advanced typography drawer button. Guided retains its existing disclosure and search
reveal. See the typography record.

About exposes stable updates only. The release-channel selector is removed and
the desktop updater hook uses stable for checks and installation, including when
an older profile still contains a beta preference.

Each app Settings destination has a routed page (`/settings/<section>`), which
can compose related controls from existing owners. The desktop header names the
destination once with `ScreenTitle`; compact uses the back header. Device-local
pages start directly with their controls, without the device/browser caption.
Computer pages retain the selected computer's name below the heading. Sidebar
scope groups and search breadcrumbs retain their existing owners. Page-level
sections pass `heading={false}` to `SettingsSection` so the
content does not repeat that name; an `info` tip or trailing action still renders.
Subsections retain useful headings within the destination. `APP_RAIL_ORDER` and
`APP_RAIL_SUPPORT_IDS` in `task-groups.ts` own the rail order. The rail is split into
**This device**, **Computers**, **Account**, and **Support**. This device and Computers are collapsible scope
disclosures (the active route's scope is open, the inactive one starts collapsed,
Account is directly available); the disclosure is local presentation state, so it never
changes the destination, unmounts a detail owner or loses drafts, and compact root shows
the same destinations. Platform filters, legacy deep links, history and continuity are
unchanged.

Browser settings now have their own desktop-local **This device > Browser**
destination (`/settings/browser`), including service URL opening, browser data
and the existing profile manager. Search reveals their scoped controls. Native
phone clients and ordinary web browsers retain the desktop availability gate.
See the retention record.

**Chat & panes** includes the former Layout controls under **Open location**. The six
choices retain their existing `openInSidePane` and `pullRequestOpenLocation` owners,
saved values and Electron-only availability. `/settings/layout` remains supported and
displays Chat & panes with its selected row and title. Desktop Settings search finds
Layout, Open location and the individual rows under Chat & panes and reveals
their actual control anchors. Browser and native clients do not index those
desktop-only rows. See the retention and verification record.

The sidebar groups This device, Computers, Account, then Support. Computer sections
use Computer, Work and Extend. Overview combines computer identity, connection status,
network status, saved connections, and host controls. The former Network route keeps
its `connections` slug as an alias to Overview, with the Overview row selected and
its title shown. The sidebar search filters app sections, the active host's sections, and known hosts by
label, then falls back to row copy. `settings-search.ts` owns the pure matcher;
`settings-search-index.ts` lists the row keys it searches and is validated against the
English resource. Marketplace remains directly routable for existing links, but is
temporarily hidden from Settings navigation and search until its owner resumes work; its
section and catalog data remain intact. Permissions appears in the Computer group. Its local device owner keeps its
platform gate; negotiated remote app access is available to authenticated Owners
in supported browser/phone/desktop clients. Paired devices & apps has its own Computer
tab and retains the existing `pair-device` route. Legacy AI section
slugs, including Skills, select the AI & agents row.

`APP_SECTION_ROW_ANCHORS` maps an indexed row to an explicit
control/group anchor, including the individual Appearance rows (Interface font/size,
Content size, Code font/size) so a row match reveals and focuses that actual field, while
a chip focuses its group's first control. Rows that do not render on native (the Interface
font row) are excluded from native search via `APP_SECTION_ROW_KEYS_NATIVE_EXCLUDED`, using
the same `!isNative` rule as the renderer. Selecting a row match requests a monotonically
identified intent in
`settings-reveal.ts`, a single module slot that survives compact root→detail navigation
(the sidebar unmounts). `settings-reveal-match.ts` gates consumption to the focused instance whose effective active
section or host matches, so a retained inactive screen cannot consume, scroll, focus or clear
the request; native is gated by focus, not DOM visibility. The routed section is the effective
section (root resolves to general). An owner acknowledges only its own request id, and only
after it applies the reveal, so a stale timeout cannot clear a newer request; a queued search
reveal is dropped once its id no longer matches the live intent, so explicit chip navigation or
a newer request supersedes it before it applies. Appearance reuses its own chip reveal (opening
the Guided disclosure first); other owners focus the visible control whose exact label matches,
scoped to this instance's detail-pane ref with no document-global query. The single-section
ScrollView publishes a scroll controller through `settings-scroll.tsx`, so a queued reveal can
retry until the owner is measurable.
Appearance's fonts preview sticks beside the controls on wide web screens and stacks below on
compact; the controls card measures its own width and stacks each font row's label/hint
above its field when it is narrow, keeping the exact controls and commit/draft behavior.
iOS Account omits subscription presentation and retains sign-in, connections, usage and deletion. Other platforms keep their subscription owner retained but inactive while services are unavailable;
the unavailable notice belongs to the account owner and no membership action is offered.
Account shows its own plan, identity/Compare and connection controls. Per-computer plan
notices remain contextual in computer Overview and are no longer listed in Account.
Computer Overview leads with connection status and keeps endpoint paths and removal inside
Network's Advanced details. `host-connection-status.tsx` presents connection failures
as safe recovery text and a diagnostic code alongside the status, without a red
icon or a nested alert box. Password recovery keeps its existing guidance.
Wake remains available only while disconnected. `HostPermissionOptionsCard` composes the
host-wake owner's **Allow remote wake** row with its same-local-network note on the
secondary line, where the **Wake setup** disclosure sits, in Computer > Permissions. No
role selector is offered; a saved Developer
value keeps its **Switch to Owner only** control. Only the authenticated host Owner
can save the rule; App-only users are excluded. Settings search
reveals the Permissions options card. Older hosts retain the connected setup card
and local device entry; absence of a host rule preserves existing per-device flags.

| Former entry                                    | Current entry                            | Verification                                   |
| ----------------------------------------------- | ---------------------------------------- | ---------------------------------------------- |
| Overview: identity, appearance, host controls   | Overview                                 | Desktop and compact settings browser tests     |
| Network: status, saved endpoints, wake, removal | Overview → Network                       | Host page and connection removal browser tests |
| `/settings/hosts/:serverId/connections`         | Overview, with the Overview row selected | Legacy link browser test                       |

Containers retains the create draft in its model while an unavailable runtime places the form behind a disclosure;
Check again refreshes the existing host models. Routing keeps its existing installer and
retry owner, shows a direct-provider route during setup failure, and puts host diagnostics
behind Advanced details. Usage does not query the gateway while its host runtime reports
setup failure. Project Settings uses the shared row's compact stacking option for wide
choices such as Backend mode.
The legacy Computer Workspaces slug selects Projects. Projects
renders the
Workspaces auto-archive setting after its project list, including the host's
offline message, and both blocks use the standard section gap so the Workspaces
heading never sits against the project card. The sidebar lists Projects once; a
Workspaces deep link or
Settings search result reveals and focuses that section after it mounts.
Platform filters match the sidebar. Each visible host destination opens its own page.
Overview includes the former Network content under a section heading; the old Network
slug opens that same page. Other pages omit headings that repeat the page chrome.
Host pages are
keyed by server ID and section so navigation resets scrolling and scopes every child
to the selected host and section. Project and individual plugin
detail routes retain their scoped pages; compact settings retain existing navigation.

Host AI settings are consolidated under one **AI & agents** destination
(`ai-agents-page.tsx`), with six tabs composing existing owners.
**Connections** manages direct model accounts, advanced gateway accounts and iOS
third-party consent. **Providers** retains configured agents, the browse catalog,
Local models setup, saved profiles, context handoff and browser permissions;
metadata generation mounts on Tools & prompts (see above).
**Orchestration**, immediately after Providers, composes `orchestration-page.tsx`:
three Settings submenu cards matching the Orchestrate picker: On this computer,
Across computers and Remote agent here. Local model/worker defaults, tools,
instructions and skills belong to the first; coordination and inbound task access
to the second; borrowed models and model sharing to the third. It is visible
in Guided and Developer; Guided keeps its existing initial Providers destination.
**Skills** retains the host-wide skill catalog and its instruction editor.
The separate host-owned external MCP registry keeps add/edit/duplicate/remove,
pasted configuration and provider support hints on **MCP**.
**Routing** and **Usage** retain their existing owners. Tools, Routing and Usage
remain advanced destinations in Guided, available through their existing deep links.

The canonical host section is `ai`; `providers`, `skills`, `usage`,
`model-connections` and `omniroute` (the Routing tab keeps this older slug) open
its tabs. The legacy `agents`, `orchestration` and `metadata` slugs open
Tools & prompts; `mcp` opens the MCP section. Settings search keeps model orchestration, cross-computer tasks and
shared models at their existing owners; built-in tools, appended instructions and
bundled skills now open Amble tools.
The sidebar lists AI & agents once and Amble tools separately. Compact uses the page
chooser; desktop uses tabs. Visited panels retain drafts and receive the route's
visibility state. The instruction sheet hides with its panel and restores the
unsaved draft on return. Background daemon updates cannot replace an open draft;
Reset explicitly restores the current saved text. Failed saves retain the draft
and show retry guidance.

Agent software groups multiple saved local-model providers
from one endpoint under one disclosure while keeping each provider's details,
enable switch and removal action inside it; one-provider rows stay as they were.

Agent software hides entries the selected host positively marks `notInstalled`.
Host discovery inspects configured launchers before runtime or catalog checks,
including disabled software in the Settings/global catalog; disabled workspace
discovery keeps its existing fast path. Saved configuration and enablement remain.
Installed software stays visible when disabled, signed out or failing, and lookup
errors remain visible errors. An enabled unavailable source without positive
absence is labeled Unavailable. Browse catalog contains missing configured providers,
including native built-ins, with the existing setup, enable switch and guarded
removal actions. Opening provider details closes Browse first. Its search filters
these rows by provider name/ID as well as the install catalog. Known missing
disabled software says Not installed there; unknown disabled software retains
Not checked while disabled. Older hosts without the optional flag
keep their existing unknown/error rows. Refresh detects installation and removal.
See the visibility and retention record.

Removing a registered plugin provider now persists host-owned removal intent,
including when the provider has no saved override. Bundled Muse and Antigravity
registrations cannot restore a removed row on reload or restart. The existing
confirmation and daemon-management permission remain authoritative. Disable
keeps an installed row; explicit provider configuration clears removal. The implementation,
retention map and receiving-check limits are in
the removal record.

The Orchestration submenu uses the shared `components/ui/choice-card.tsx`
presentation with icons, short descriptions and a selected check. Desktop uses
one row; compact stacks the choices. Arrow keys and Home/End select the related
panel. Selection is local Settings state and does not update a run mode or start
an agent. Visited groups stay mounted through `RetainedPanel` and inherit their
parent's visibility, so drafts remain and hidden lending activity pauses.

On this computer leads with Model orchestration: enable, coordinator, helper
models and worker limit. Agent tools & instructions and orchestration skills
follow. Across computers keeps the existing connected-device and Run-a-task owner,
followed by inbound access policy. Remote agent here keeps model selection from
other computers and this computer's model-sharing controls. Search reveals each
control's submenu before focusing its anchor; legacy Orchestration links default
to On this computer. The existing model-save lock also disables cross-computer
Run actions while a save is pending. A late preflight cannot open a task sheet
while its section is hidden. No access rule changes. See the
retention and verification record.

| Existing control or state                                                                                                  | Current location                                                                                      |
| -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Owner-only task switch, Owner/Developer threshold, inherited peer-approval rule, older-host/offline states and save errors | Across computers: Cross-computer tasks card, through the policy component's `orchestration` variant.  |
| Enable switch, sub-agent add/remove, unavailable models, provider retry and save errors                                    | On this computer: Model orchestration card, with the same daemon-config writers and provider catalog. |
| Models allowed on each connected computer                                                                                  | Across computers: `CrossHostOrchestrationSubsection`, with the existing model-save lock.              |
| Borrowed models, sharing, lending limits, activity and history                                                             | Remote agent here: existing `RemoteModelsSection`.                                                    |

The model choices remain editable while orchestration is off, so saved defaults
can be prepared before enabling it. The card explains that they are inactive
until the switch is on. Browser fixtures cover settings presentation; actual
cross-computer authorization remains with the host.

The skill catalog groups definitions by their reported provider, with provider icons
and section labels. Its list is height-bounded and scrolls independently of the
selected instructions or editor; search, refresh and edit/save/remove controls stay
outside those scrolling areas. Compact screens stack the same panels. Grouping
retains each computer/project definition and its identity, revision checks, unsaved
draft guard, removal confirmation and host permissions.

Computer Settings > Terminals is the base page (the **Terminal agents** hooks toggle and **Terminal profiles**) plus two Amble mounts from the public `connected-cli-agents` feature. **Find CLIs** sits beside the profile `+` (`TerminalProfileCliActions`). The **More CLI connections** disclosure holds the saved-tool search, which lists native AI CLI profiles alongside project tools grouped by executable, with Other CLI connections and Connected work. It hides its own Find CLIs and Add buttons (`hideToolActions`) so the page has one of each.

**Find CLIs** opens a popup that checks common and saved commands on the selected computer and lists found tools not yet added. **Add** opens the Name and Command prefix form; saving reads the current host config, writes the unchanged profile format, keeps one profile ID across retries and skips an identical profile. Nothing is added automatically. The popup keeps offline, unsupported (`cliToolDiscovery` missing), loading, failed, nothing-new and results apart, and a result implies no sign-in or readiness. The host enforces `daemon.manage` on both RPC directions. Arguments, variants, reorder, edit and remove remain in Terminal profiles.

Selecting a saved tool reveals its variants, project/workspace choice and reviewed summary before launch. **Other CLI connections** retains existing AI session linking, open terminal attachment and all profiles. Connected work retains Open terminal and confirmed Disconnect without stopping the process. Native connection dates match the stored command key as well as saved display names. Browser and real-host E2E checks are recorded in the implementation record.

Amble tools and Orchestration expose the same bundled Orchestration skills controls
and documentation link. The Skills catalog lists the Amble bundle and the explicit
computer roots used by the existing installer (`.agents/skills`, `.claude/skills`,
`.codex/skills`), with
source, provider and installation state. An owner can edit a user-owned
`SKILL.md` with an exact revision check or remove only that definition after
confirmation; companion files remain. Bundled instructions are read-only, and
their installed copies are removed through the existing selection/confirmation
owner. Host-wide catalog list/read/edit/remove all require `daemon.manage`,
because developer grants are project-scoped. A disconnected or older host shows
an unavailable state instead of calling the new RPCs. The catalog does not scan
project directories; project skills need an approved project context.

The catalog's search matches skill names, descriptions, source, project name and
provider metadata. Its separate agent filter uses only provider names returned by
the host. The result count and empty state describe the filtered list, while the
selected detail and any unsaved edit remain open when filters change. Clear filters
restores the list without changing the selected skill. Provider headings, icons,
bounded list scrolling and independent instruction scrolling remain in place.

Enabling a provider opens the provider-setup feature after saving configuration. It checks
the CLI on the host, guides authentication, refreshes models and offers a confirmed daemon
restart when models cannot be loaded. Disabling does not launch setup.

The optional **Set up a local model** action opens the provider-setup feature's
Ollama/LM Studio guide, including when the host is disconnected. It provides
instructions only; provider enablement and readiness keep their existing owners.

General includes the device-scoped **Sync chat and workspace lists** setting through
`features/account-billing/account-list-sync/index.ts`. Signed-out use stays local; disabling sync
keeps the current lists independent on this device. See its feature README for
account switching, authority and service deployment limits.

## Computer Permissions (2026-10-09, revised 2026-10-31)

Computer > Permissions composes access while locked, web access and wake setup.
Overview keeps naming, connection/restart controls, provider updates and startup.
The Permissions shortcut row is omitted from Overview; Computer > Permissions
remains available in navigation, search and existing deep links. The lifecycle
card is omitted when neither provider updates nor startup is available. The
startup browser suite covers the absent shortcut and empty-card states; the
settings-permissions browser flow retains desktop/compact navigation coverage.
Remote Desktop keeps capture status, native screens and saved gateways. Individual
model grants, agent approval modes, browser tools and provider consent stay in
their own sections instead of repeating as Permissions shortcuts; only OS grants
keep a desktop row, opening This device > Permissions. Computer > Paired Devices
owns the existing
`pair-device` route, local device invitations/Teams/batch access, remote app sharing
and account-verified remote Owner device management. Search opens that tab for
paired devices or App access; Permissions search keeps computer policy controls.
Remote Owner app-only sharing uses the negotiated authenticated daemon client;
Owner pairing retains owning-account verification on desktop, browser and phone
through the existing encrypted management API. On updated remote Owner hosts,
the original combined device list, invitation choices, metadata, bulk controls,
Teams and Local network controls use selected-host injected services. Appearance
and Danger zone share `theme.spacing[6]` above their headings. Search dictionaries distinguish
device Permissions from computer Permissions. The October 9 implementation record
contains the retention map and source-bound validation.
