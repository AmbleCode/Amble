# Computer use

Host-owned desktop control for agents, built on [Open Computer Use](https://github.com/iFurySt/open-computer-use)
(MIT). One switch and an app allowlist on this computer; no account-wide grant.

## Why a proxy instead of a host MCP registry entry

The host MCP registry is merged into an agent's **launch** config and the provider
then starts and talks to that server itself. Amble never sees those tool calls, so a
registry entry for `open-computer-use` could not enforce an app allowlist — see
`../mcp-network-admission/README.md`, "What it does NOT cover". The built-in `lyre`
MCP endpoint is the only place Amble retains tool policy, so the tools live there and
forward to the helper.

Consequence: enforcement happens in this feature, not in the helper. The helper is
still the thing holding Accessibility/Screen Recording or UI Automation authority, and
it will do whatever it is asked when called directly. Do not register it in the host
MCP registry as a shortcut; that path bypasses every check below.

## The boundary

| Layer                             | Owner                     | Effect                                                                                                        |
| --------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `daemon.computerUse.enabled`      | host-local owner route    | Off by default. Denies the next call, does not stop a running helper.                                         |
| `daemon.computerUse.appAllowlist` | host-local owner route    | Every app-scoped tool must name a listed app. Windows calls are bound to that app's process id; see below.    |
| `daemon.computerUse.ambleControl` | host-local owner route    | Off by default, which keeps Amble a never-target. When on, every action is approved; see "Controlling Amble". |
| Caller identity                   | built-in `lyre` catalog   | Tools are only reachable through `/_internal/mcp/agents?callerAgentId=…`. One helper session per agent.       |
| Project/device authority          | existing catalog dispatch | The normal Amble tool dispatch applies before this feature runs.                                              |

## App identity (Windows)

The pinned helper resolves a typed name against process names **and window titles**, taking the
first window that matches. Left alone that lets an allowlisted name reach an app nobody approved,
including Amble. Amble therefore never sends an approved name to the helper for an app-scoped call.
It first reads the helper's own running-app list, matches the allowlisted name against **process
names only**, and sends the process id. The helper pins the action to that pid and window
(`expected_pid` / `windowHandle`), so a later title change cannot move it. A name that only matches
a window title is refused with `COMPUTER_USE_APP_NOT_RUNNING`; an unreadable inventory refuses with
`COMPUTER_USE_APP_IDENTITY_UNAVAILABLE`. A call for an app that is not running is refused rather
than resolved by title.

Amble's own processes are never targets unless the owner switched on "Controlling Amble" below.
The daemon pid, the desktop pid and executable passed at launch, and the product and helper process
names (`Amble`, `open-computer-use`) are refused by name and by pid with
`COMPUTER_USE_APP_PROTECTED`. The approval cards are drawn by the desktop window, so with the switch
off computer control cannot answer them, including the agent's own request for more apps. An
app-access request that names Amble is refused before a card appears. The helper
(`open-computer-use`) is a never-target whatever the owner chose, and a different name that happens
to resolve to Amble's own pid is refused too: only the typed name `Amble` goes through the approval
described next.

## Controlling Amble

The owner can let an agent target Amble itself, for example to change a setting the owner asked for.
This is a per-computer switch in Settings > Computer use, written only through the host-local owner
route (`ambleControl: { enabled, mode, bots }`), never by an agent, a Bot, a paired device or a tool. It
is off by default, and a stored config without the field reads as off, so a host that never touches
it behaves exactly as before. The setting does nothing
unless computer use itself is on.

Every call whose `app` is Amble shows the owner an approval card naming the tool and its arguments
(cut off, and marked as cut off, when long). The call runs only after Allow, and an Allow covers that
one call. There is no unprompted mode: an earlier `allowed_apps` mode let an agent click its own
permission mode. That value is still accepted from older clients and saved files and read as `ask`.

`desktop_request_app_access` for Amble answers `ask_each_time`: a list entry would change nothing, so
the agent just makes its call and waits. The switches are read again immediately before the helper
is sent the action, so turning one off stops an approved call that has not been sent. An action the
helper already has cannot be recalled.

**Who follows what.** Agents, and Talk, it clicks, follow the main switch only.

- **Talk, it clicks** has no conversation to show a card in, so its own one-use
  confirmation (bound to the exact plan, shown in the Settings panel) is the approval: every command
  needs it, nothing runs on Amble before it (not even the read the preview normally makes), and it
  is passed to the service as `ownerApproved`. Talk's
  waiting confirmation also counts as a pending approval for every agent (below).
- **Bots** need a second switch, `ambleControl.bots`, in the Bots settings (default off). A Bot may
  target Amble only when the main switch **and** the Bots switch are on, and is approved per action
  like any agent. With the Bots switch off, a Bot gets `COMPUTER_USE_APP_PROTECTED` with a message
  pointing at the Bots settings, and an access request for Amble answers `protected_app`. The Bots
  switch is written through the same owner route, is never written by an agent or a Bot, and turning
  it on is a widening write for the lock below. The Bots row shows the Potentially dangerous
  notice: Bots work with the person's connections, so anyone who can send them an email or other
  data could steer a Bot into acting in Amble.
- The helper stays a never-target for every caller.

### The guard

The approval cards and the settings are drawn in the Amble window, and an operating-system click
cannot be told from the person's own. On top of the per-action approval:

1. **No approval pending.** While an app-access card, an Amble card, a Talk confirmation or any agent
   permission or host card waits, calls that target Amble are refused with
   `COMPUTER_USE_APPROVAL_PENDING`, checked again immediately before the action is sent. Agent remote
   desktop input is refused too.
2. **Approval answers are held for 3 seconds** after agent input that can reach Amble (an Amble call,
   or any agent remote desktop input), so a click cannot answer a card that appeared while it was on
   its way. Declining is never held.
3. **Permission-changing requests are refused for 60 seconds** after that input: agent modes and
   features, new, resumed, imported and scheduled agents, daemon and project config, passwords, pairing, keys, preapprovals, approval
   rules, dangerous-command blocking, plugin install and trust, MCP approval codes, team access,
   model lending, terminal input, and writes on the other local-owner routes. The list is in `ui-lock.ts`. It applies to every
   client of this host, the owner's own included. Stop does not end it.
4. **No widening.** For the same 60 seconds the computer-use route refuses turning computer use,
   Amble control, the Bots switch, a Bot or agent remote desktop control on, and listing a new app.
   Turning things off is always accepted.
5. **The helper is never a target.**

### What the guard does not do

These are real gaps. An approved action can still be used to widen what an agent may do.

- The card shows the tool and arguments, not what is under the pointer. The person can approve a
  click without knowing it lands on a permission control. Closing this needs protected permission
  controls that reject synthetic input, with authorization bound to the actual operation.
- The request list in (3) covers what is known. Other settings can still be changed by an approved
  click, including choices the app keeps on the client, such as the mode offered for the next agent.
  Closing this needs a complete host authorization boundary for permission changes and matching
  protection for client-held choices and approval routes.
- Only this host is guarded. A card or setting that belongs to another computer, shown in the same
  Amble window, is not held. Closing this needs input-origin enforcement at every destination host
  and Amble instance sharing the desktop.
- Only the computer-use and agent remote desktop paths are counted as agent input. An agent that can
  run commands on this computer can drive the desktop, or edit the config file, without either.
  Closing this needs operating-system isolation of input, owner IPC and permission files from agent
  processes; a tool-level refusal cannot supply that isolation.
- The 3-second and 60-second holds expire. They cannot prove delayed input or a deferred UI action
  has finished. Closing this needs trusted input provenance and protected controls rather than
  elapsed-time assumptions.
- Agent remote desktop control cannot tell which window it clicks. With that switch on, an agent can
  operate Amble without the Amble switch or a per-action card; (1) to (4) still apply to it.
  Closing this needs the same live Amble permission check on every remote desktop input, plus a
  native boundary that can identify and protect Amble windows.
- Amble is matched by name, bundle path or bundle id. A renamed copy is not recognised on macOS or
  Linux. Closing this needs process and executable identity on every supported platform, including
  renamed and development instances, instead of names alone.
- Switching off refuses actions that have not been sent. An action already sent to the helper can
  finish, so immediate revocation for running input is not established. Closing this needs helper
  cancellation and a live grant check at native input dispatch, including queued events.
- Not verified: the real Windows and macOS helpers acting on the Amble window, or the cards and
  Settings flow in a live desktop session.

`desktop_list_apps` needs no identity check because it only reads names, and its result appends the
allowlist so the model cannot believe an unlisted app is usable. It stays available after Stop
because it is read-only and is how an agent names the app it wants to ask for.

macOS and Linux keep their established name matching: their runtimes resolve bundle and application
names, and the window-title confusion above is specific to the Windows runtime.

The tools use `desktop_*`, including `desktop_request_app_access`. Bot's existing
`computer_*` browser tools keep their names and grants. The catalog rejects duplicate
registrations; production logs the collision and keeps the first handler. The desktop
names were corrected before release, so there are no aliases for the colliding names.
Provider `paseoTools.disabledTools` uses exact names: `desktop_click` disables desktop
clicks, while `computer_click` continues to target Bot browser clicks.

## Adding an app

Two paths are meant to write the allowlist, and both end at an owner. An agent able to run commands
on this computer can still edit the file or call the helper directly; see "What remains" below.

- **Settings > Computer use.** Type names, or **Browse apps** to tick installed ones
  (`GET /api/computer-use/apps`, `app-discovery.ts`). Browse only edits the draft; **Save** is
  still the one write. Names come from launcher files (macOS bundles, Windows Start Menu
  shortcuts; nothing on Linux), so they are suggestions. Names must be typed as the helper
  reports them, which is why the text box remains editable.
- **`desktop_request_app_access`.** An agent that is refused an unlisted app names it and
  waits (5 minutes) while a two-action card (`Allow <app>` / `Not now`) appears in its
  conversation. The request itself grants nothing and the tool never writes the list: it adds
  the app only when `access-requests.ts` receives an Allow it trusts, and only the exact name the
  agent asked for. The refusal messages and `desktop_list_apps` point the model at this tool.

The card rides the same host-prompt stream as site sign-in (`publishSitePrompt`).
`connectComputerUsePrompts` joins the two ends at startup; without that call a request waits out its
five minutes with nothing on screen. Two things that are easy to get wrong:

- **Only an owner's Allow counts.** The session passes `owner` from `allowsOwnerAccountTransfer()`
  in `server/session.ts`: the session is open, holds `daemon.manage` and is not a desktop viewer. A
  remote paired device is rechecked on every answer; a session that is not remote counts as it is.
  This matches the owner decision (2026-11-05, ADR-0109) that the local desktop app and an
  owner-level paired device such as the owner's phone may answer. `server/prompt-owner.ts` states
  the same rule with a `PROMPT_OWNER_MODE` switch, but the host does not call it, so changing that
  constant changes nothing here. Any other paired device can decline, but its Allow is refused and
  the card stays open. The settings route itself stays local-only, so the switch and a hand-edited
  list are still local.
- **Handler order matters.** `handleSitePromptResponse` claims every id on the shared prompt
  stream, so the app-access handler runs first and claims only ids it issued.

Turning the switch off while a card is open adds nothing. A settings page left open while an
agent adds an app shows the older list until it is reopened, and Save then writes that older
list.

Not implemented: interactive per-action approval. The allowlist and Stop are the controls; a call
inside an allowlisted app is not separately confirmed. App-only viewers, Viewers and
ordinary paired clients cannot grant control. An owner-level paired device may answer
an app-access prompt; the switch and hand-edited list stay local-owner only, and the projection in
`server_info.features.computerUse` is read-only.

## Seeing and stopping control

[ADR-0401](../../../../../../../docs/adr/0401-computer-control-line-and-stop.md). An agent is
controlling an application while an app-scoped action
runs and for 60 seconds after one (`control.ts`). The chat shows a pill in the composer track
bar, with Stop inside it (`app/src/features/safety/computer-use/control-line.tsx`), through
`computer.control.get` and `computer.control.stop` (`session.ts`).

Stop answers the action in flight `COMPUTER_USE_STOPPED`, ends every helper session, withdraws
every waiting card and leaves the turn running. It **revokes the host grant**: every agent's later
app-scoped action is refused, not only the agent whose line was pressed. That covers an agent the
stopped one never started, a detached agent, a caller on another computer, and a card left open
from before the Stop. The next app-scoped action asks the person again, even for an allowlisted app,
and only an Owner's Allow resumes, for that application alone. `desktop_list_apps` stays available
because it is read-only and names what to ask for. The state is in memory, so a host restart ends
every grant with the sessions.

## What remains

- A process that can run commands can start the helper directly, edit the allowlist file, or drive
  Windows another way. The `desktop_*` tools refuse it; the operating system does not.
- Identity is the Windows process name, not a path, signature or publisher. An executable that
  copies an approved app's name is that same identity to the helper; the allowlist is a list of
  applications the owner trusts, not an attestation of the binary.
- The grant is host-wide, because "this agent's copy" was exactly the gap: an agent could reach the
  desktop through a path the stopped line did not own. Other agents using this computer therefore
  also have to be allowed again after a Stop.
- macOS and Linux do not have the Windows process-id binding. Their helpers resolve bundle and
  application names and were not the reviewed issue.
- Helper sessions are per agent and memory-only, so a second daemon on the same desktop is a second
  boundary; only one daemon owns this computer's computer-use switch.
- A daemon started outside the desktop (for example a foreground CLI run) has no desktop pid, so
  protection falls back to the product process name. A development Electron build whose process is
  `electron` is only identified when the desktop launches the daemon and passes its pid.

## Bots (ADR-0398)

A Bot set up for connected accounts is refused these tools, except one the local Owner switched on
for this Windows computer (Settings > Computer use, or `POST /api/computer-use/bots`; kept in
`computer-use-bots.json`). It then follows the same switch, app identity and Stop rules as any other
agent; Amble is a target only with the Bots switch and the Amble switch both on ("Controlling Amble"). There is
no Take over yet.

The switch gates only these tools. A Bot that can run commands could edit the file, call the local
route or drive Windows another way. Switching it off withdraws any app-access card it has open and
refuses its next call; a call already running finishes.

A Bot without connected accounts is an ordinary agent under ADR-0109 and needs no switch; for Amble
it follows the main switch only, like any agent.

## Platform eligibility

The bundled helper declares `LSMinimumSystemVersion 14.0`, while Amble still supports
macOS 13. `resolveComputerUseSupport` gates the feature on Darwin kernel 23+ (macOS 14),
fails closed when the kernel cannot be parsed, and reports `COMPUTER_USE_UNSUPPORTED_OS`
plus `minimumMacosVersion` so the switch names the requirement instead of failing later.
Tools are not registered on an ineligible OS.

Not supported: the helper's opt-in **Locked Use** subsystem. Its `OCULockAuth` plugin
embeds the vendor team id (`J9P29FA5BX`) in a compiled security requirement, so peer
validation fails after Amble re-signs with its own team. Core accessibility, input and
capture paths do not use it, and Amble does not expose Locked Use.

## Sessions

`get_app_state` element indices are valid only in the session that produced them, so
`ComputerUseService` keeps one helper session per caller agent (max 8, LRU eviction,
5-minute idle close) instead of spawning per call. Idle timers are `unref`'d and every
session is closed on `dispose`.

The helper ships with every installation. `scripts/stage-computer-use.cjs` pins
`open-computer-use@1.1.3`, verifies the published npm integrity, and stages the target
runtime into `dist/computer-use`, shipped as the `computer-use` extraResource; `afterPack`
fails the build when that payload is missing or truncated. At runtime
`resolveOcuLaunch` checks an explicit `LYRE_COMPUTER_USE_PATH`, then
`resources/computer-use`, then an unpacked npm package in a source checkout, then
`open-computer-use` / `ocu` on PATH. Nothing is downloaded at runtime; a missing helper
reports `COMPUTER_USE_HELPER_UNAVAILABLE` as an installation fault. On Windows a
`.cmd`/`.bat` shim from PATH is launched through `ComSpec` because `spawn` cannot
execute a batch file directly.

For a dev run, `npm run stage:computer-use` stages this machine's helper and the desktop
dev runner exports `LYRE_COMPUTER_USE_PATH` when it exists.

Stdio environment goes through `filterMcpStdioEnv`, so ambient credential-looking
variables are withheld from the helper like any other MCP subprocess. On Windows Amble
also sets `OPEN_COMPUTER_USE_WINDOWS_ALLOW_UIA_TEXT_FALLBACK=1` unless the environment
already defines it: without it `desktop_type_text` fails on most hosts, and the fallback
runs against whichever window the typed name resolved to. Amble does not set
`OPEN_COMPUTER_USE_ALLOW_GLOBAL_POINTER_FALLBACKS`; real-key delivery
(`key_method: "global"`) stays an explicit owner decision.

Helper limits that a model has to work around, and that the tool descriptions state:
`desktop_press_key` delivers window messages by default, so modifier chords can degrade to
the bare letter on Windows; `desktop_scroll` needs `element_index` and `direction`.

## Files

| File                 | Role                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------- |
| `settings.ts`        | Shape, defaults, normalization (including the Amble switch), app matching. Pure.            |
| `app-identity.ts`    | Running-app parsing, process-id resolution, Amble's own identities. Pure.                   |
| `policy.ts`          | Tool table and the allowlist decision. Pure. Throws typed `ComputerUseError`.               |
| `ocu-transport.ts`   | Launch resolution and the MCP stdio session.                                                |
| `service.ts`         | Per-agent sessions, policy application, Amble control guard, audit log, disposal.           |
| `tools.ts`           | The nine `desktop_*` catalog bindings, `desktop_request_app_access` and refusals.           |
| `owner-routes.ts`    | `GET`/`POST /api/computer-use`, `GET /apps`; `requirePreviewLocalOwner` rejects TCP peers.  |
| `access-requests.ts` | Pending app-access requests: validation, expiry, owner-only Allow, the one allowlist write. |
| `access-host.ts`     | The prompt card and the response handler on the host prompt stream.                         |
| `app-discovery.ts`   | Installed-app names for Browse. Suggestions only.                                           |
| `control.ts`         | Which agent is controlling an app, and the person's Stop.                                   |
| `agent-parent.ts`    | The agent that started a subagent, so a Stop covers it.                                     |
| `session.ts`         | `computer.control.*` for connected apps.                                                    |

## Verification

`policy.test.ts` covers the decision table, `settings.test.ts` normalization bounds,
`app-identity.test.ts` the Windows process resolution (a title-only name, Amble's pid and name,
`.exe`, several instances), and `service.test.ts` drives a fake transport to prove: disabled
refuses before any transport is created, an unlisted app refuses, an approved Windows name is sent
as a pid and a title-only name never reaches the helper, Amble and the approval card are refused,
sessions are reused per agent, one agent's session is not shared with another, and `list_apps`
carries the allowlist note. `control.test.ts` proves Stop refuses a detached agent and a caller on
another computer, and `bot-access.test.ts` proves switching a Bot off withdraws its waiting card.
`amble-control.test.ts` covers the Amble switch: off unchanged, per-action approval, the old Allowed apps value, name
spellings, switching off before the action is sent, the pending-approval refusal, the helper as a
never-target, Bots needing both switches, Talk, and that a call or card never writes settings.
`owner-routes.test.ts` covers the widening refusal and local-only writes, `ui-lock.test.ts` and
`session.amble-control-lock.test.ts` the held requests.
None of this proves installed-helper behaviour, real desktop permissions or provider tool delivery;
those need a live run on each platform.
