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

| Layer                             | Owner                     | Effect                                                                                                                                                        |
| --------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `daemon.computerUse.enabled`      | host-local owner route    | Off by default. Denies the next call, does not stop a running helper.                                                                                         |
| `daemon.computerUse.appAllowlist` | host-local owner route    | Every app-scoped tool must name a listed app. The typed name is matched exactly after case/space normalization. It does not confine Windows calls: see below. |
| Caller identity                   | built-in `lyre` catalog   | Tools are only reachable through `/mcp/agents?callerAgentId=…`. One helper session per agent.                                                                 |
| Project/device authority          | existing catalog dispatch | The normal Amble tool dispatch applies before this feature runs.                                                                                              |

## What the app list does not enforce (Windows)

The list is checked against the name an agent types. The pinned helper then resolves that name
against process names **and window titles**, taking the first window that matches. So an allowed or
approved name can reach an app nobody approved, including Amble itself. An agent that reaches Amble,
or is allowed Amble, can answer Amble's approval prompts, including requests for more apps. The
approval card shows the typed name, which need not be the app that is then reached. An independent
security review found this on 2026-11-30; the owner decided to ship v0.2.3 without a fix
(ADR-0398). macOS and Linux matching was not reviewed.

`desktop_list_apps` needs no listing because it reads only names, and its result
appends the allowlist so the model cannot believe an unlisted app is usable.

The tools use `desktop_*`, including `desktop_request_app_access`. Music's existing
`computer_*` browser tools keep their names and grants. The catalog rejects duplicate
registrations; production logs the collision and keeps the first handler. The desktop
names were corrected before release, so there are no aliases for the colliding names.
Provider `paseoTools.disabledTools` uses exact names: `desktop_click` disables desktop
clicks, while `computer_click` continues to target Music browser clicks.

## Adding an app

Two paths are meant to write the allowlist, and both are meant to end at an owner. On Windows an agent
that reaches Amble can get round both (see above), as can one able to run commands on this computer.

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

Stop answers the action in flight `COMPUTER_USE_STOPPED`, closes the helper session, withdraws any
waiting card and leaves the turn running. The next app-scoped action asks the person again, even for
an allowlisted app, and only an Owner's Allow resumes, for that app alone (not enforced on Windows,
see below). It covers the agent's subagents at any depth (`agent-parent.ts` reads the parent label),
not detached agents or other agents it sends work to. The state is in memory.

On Windows, Stop and its one-app Allow are not enforced against an agent that can reach Amble,
because [an allowed app name also matches window titles](#what-the-app-list-does-not-enforce-windows):
an agent no Stop covers, or one allowed a single app, may reach Amble and answer its cards. To be
sure, turn computer use off and stop other agents; an agent that can run commands can still get
around that.

## Bots (ADR-0398)

A Bot set up for connected accounts is refused these tools, except one the local Owner switched on
for this Windows computer (Settings > Computer use, or `POST /api/computer-use/bots`; kept in
`computer-use-bots.json`). It then follows the same switch and app list as any other agent, Amble
included, with the Windows limit above. There is no Take over yet.

The switch gates only these tools. A Bot that can run commands could edit the file, call the local
route or drive Windows another way. Switching it off refuses its next call; a call already running
finishes.

A Bot without connected accounts is an ordinary agent under ADR-0109 and needs no switch.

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
| `settings.ts`        | Shape, defaults, normalization, app matching. Pure.                                         |
| `policy.ts`          | Tool table and the allowlist decision. Pure. Throws typed `ComputerUseError`.               |
| `ocu-transport.ts`   | Launch resolution and the MCP stdio session.                                                |
| `service.ts`         | Per-agent sessions, policy application, audit log, disposal.                                |
| `tools.ts`           | The nine `desktop_*` catalog bindings, `desktop_request_app_access` and refusals.           |
| `owner-routes.ts`    | `GET`/`POST /api/computer-use`, `GET /apps`; `requirePreviewLocalOwner` rejects TCP peers.  |
| `access-requests.ts` | Pending app-access requests: validation, expiry, owner-only Allow, the one allowlist write. |
| `access-host.ts`     | The prompt card and the response handler on the host prompt stream.                         |
| `app-discovery.ts`   | Installed-app names for Browse. Suggestions only.                                           |
| `control.ts`         | Which agent is controlling an app, and the person's Stop.                                   |
| `agent-parent.ts`    | The agent that started a subagent, so a Stop covers it.                                     |
| `session.ts`         | `computer.control.*` for connected apps.                                                    |

## Verification

`policy.test.ts` covers the decision table, `settings.test.ts` normalization bounds, and
`service.test.ts` drives a fake transport to prove: disabled refuses before any
transport is created, an unlisted app refuses, sessions are reused per agent, one
agent's session is not shared with another, and `list_apps` carries the allowlist note.
None of this proves installed-helper behavior, real desktop permissions or provider
tool delivery; those need a live run on each platform.
