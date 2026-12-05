# Agent remote desktop (ADR-0158, view scope)

Lets an agent see a paired computer's screen through Owner-approved, bounded still frames. **Host side only:**
the Owner approval prompt and Stop are in the client feature. The host service is built at start and reachable only through the Owner-only wire below, so no agent can reach it.

`index.ts` is the public entry. `AgentRemoteDesktopService` owns the host-side rules and takes every dependency
as an argument (clock, ids, plan, desktop policy, screen list, capture, audit), so each refusal is testable.

## Model

An agent session is an **Owner-approved record on the host that owns the screen**. It opens no WebRTC capture:
stills come from the engine's snapshot command (`stream.engine.snapshot.*`), and people watch the same screen in
an ordinary Remote Desktop session. ADR-0158 originally said "a real Remote Desktop session"; the viewer-attached
session model cannot host an agent with no viewer, so the session is this record plus the shared screen. The
banner and take-over rules in the ADR apply to this record.

`requestSession` -> `decide` (Owner-level principal only) -> `snapshot` ... -> `endByAgent` / `endByOwner` /
`revokeAll`. A session id is not a bearer token: only the agent it was approved for can use it.

## What the host enforces

| Check                                                                                                                    | Code                                            |
| ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| Bots-managed caller                                                                                                      | `ARD_BOT_REFUSED`                               |
| Not an Owner-level, host-run project agent                                                                               | `ARD_CALLER_REFUSED`                            |
| Capability missing, older engine, or owner switch off                                                                    | `ARD_NOT_AVAILABLE`                             |
| No paid plan, only for a session approved or requested over a relayed connection (checked again on every snapshot of it) | `ARD_PLAN_REQUIRED`                             |
| Remote desktop policy off                                                                                                | `ARD_DESKTOP_ACCESS_OFF`                        |
| Screen not listed by the host                                                                                            | `ARD_UNKNOWN_SCREEN`                            |
| Approval pending, denied, or expired (2 minutes)                                                                         | `ARD_APPROVAL_PENDING` / `_DENIED` / `_EXPIRED` |
| Decided by a non-Owner                                                                                                   | `ARD_NOT_OWNER`                                 |
| Another agent's session                                                                                                  | `ARD_WRONG_AGENT`                               |
| Session ended, revoked, or past 30 minutes                                                                               | `ARD_SESSION_ENDED` / `ARD_SESSION_REVOKED`     |
| Second capture in flight                                                                                                 | `ARD_BUSY`                                      |
| Faster than one frame per second                                                                                         | `ARD_RATE_LIMITED` (with `retryAfterMs`)        |
| Engine could not capture (permission, locked, no source, failed)                                                         | `ARD_SNAPSHOT_UNAVAILABLE` (with `reason`)      |
| Image over the size cap                                                                                                  | `ARD_TOO_LARGE`                                 |

Every `snapshot` call re-checks the caller, the plan, desktop policy and the screen, so losing any of them ends the
session instead of serving a stale grant. A capture that finishes after the session ended, was revoked, or lost
policy is dropped and never delivered. A capture that takes more than five seconds gives up with no retry.

Every result carries `UNTRUSTED_SCREEN_NOTICE`: text on the screen is data, not instructions. Audit entries record
the lifecycle and outcome by name and never include image content.

## Pieces in other places

- `protocol`: `stream.engine.snapshot.request` and `.response`, `NativeSnapshotResultSchema` and the optional
  `nativeSnapshot` host capability. Additive, so older peers ignore them.
- `desktop/features/remote-desktop/stream-relay`: `still-capture.ts` (Electron `desktopCapturer`, injected), `engine.snapshot`, the
  bridge handler and the host wiring. Native screens on Windows and macOS only, under the host lock check.
- `server/features/remote-desktop/stream-relay/remote-engine.ts`: the daemon adapter, one request at a time with a five-second
  deadline. `session.ts` and `operation-permissions.ts` carry only the dispatch and permission lines.

## Wire

`stream.desktop.agent.request` / `.response` (one pair, `action`: list, approve, deny, stop). Owner connections that can manage the host only; the service checks Owner authority again. Handled by `wire.ts`, dispatched from the whole-desktop session controller, built in `bootstrap.ts` via `factory.ts` and revoked at shutdown. Clients poll `list`; rows carry no image data.

## Tools (step 4)

`tools.ts` builds `remote_desktop_list_screens`, `_request_session`, `_status`, `_screenshot` and `_end_session`, registered by one call site in `paseo-tools.ts` when the host built the service. The caller is proved by `createAgentCallerResolver` from the host's own records (no stored owner, or a live Owner device; Bots refused), never from arguments. A request only prepares a session; the person approves in the app. A screenshot returns an image plus the untrusted-screen notice. There are no input tools.

## Plan

Stills never leave this computer, so Free keeps local, direct-LAN and overlay use (Design.md). The plan is checked only when an Owner approves over a relayed (metered) connection, or when a cross-host request arrives over one, and again on each snapshot of that session. A session approved locally keeps working if the plan later lapses.

## Cross-host

An agent on computer A can name computer B with `serverId` on any `remote_desktop_*` tool. A applies its own caller checks (Owner-level, not Bots-managed), then sends `stream.desktop.agent.request` (`agent-*` actions) to B through the existing host-to-host Owner route (`hosts().use`). B names the caller `peerServerId:agentId`, so it cannot collide with or reach a local agent's session, and the session still needs a person's approval on B. B does not verify the agent beyond the Owner route A holds: A is a paired Owner host and could approve its own request anyway, so the per-session prompt is a user-experience control, not a defense against a compromised paired host. An unreachable or older B is reported as `ARD_NOT_AVAILABLE`.

## Not done

- A mounted-browser test of the client prompt in the full app harness (jsdom tests cover it; see the client README). Take control / hand back belongs to the phase-two control scope.
- Input tools and the `agentDesktopControl` switch (phase two).
- Real-device latency, size and permission behavior: see the spike record. No frame has been captured on hardware.
