# Locked-host remote sessions

## Locked Mac desktop consent — 2026-10-02

`features.lockedHost.desktopEnabled` is a separate, default-off local-owner
setting on macOS. It owns native capture while locked and authorizes each
control event through the daemon's optional `allowLockedDesktop` engine flag.
Electron still denies locked input without that per-event flag or on Windows.
The old agent setting is preserved and never implicitly grants lock-screen
control. Settings offers the desktop switch only when local-owner HTTP
advertises support; the strict legacy remote `lockedHost` state is unchanged.
Disabling consent reconciles active capture. The sole-display fallback permits
explicitly consented control while preserving source and topology checks.

This supersedes the historical unconditional Mac input refusal described
below. Native permission and installed lock/password acceptance remain open;
see `docs/implementation/locked-desktop-control-20261002.md`.

## Source core: 2026-09-20

This host-owned, default-off setting lets a paired client send a prompt while
the OS is locked and permits native desktop viewing during a reported lock.
Remote native desktop input stays blocked until unlock. Installed-device
behavior remains unverified.

## Ownership and boundary

- `config.features.lockedHost` in the daemon host config is the setting. It is strict zod,
  defaults off, and lives beside `dictation`, `voiceMode` and `peerCoordination`.
- It is settable only on the host: `owner-routes.ts` mounts `/api/locked-host` behind
  `requirePreviewLocalOwner`, which rejects any request with a `remoteAddress` (loopback TCP
  included) with `403 PREVIEW_LOCAL_OWNER_REQUIRED` before the body is parsed. Bootstrap also
  gates the prefix before `express.json`.
- It is not in the client-mutable daemon config (`MutableDaemonConfigSchema.features` carries
  only `peerCoordination`), so a paired phone or developer cannot enable it for a host.
- It is per host, not per account. A shared-account device opts in on that device. There is no
  account-wide default in this slice.
- `server_info.features.lockedHost` advertises `{ enabled, locked, observedAt }` read-only so a
  paired client can show state without gaining any write path.

## Admission and observation

`LockedHostService` (`service.ts`) owns both the read-only state and the admission decision:

- `state()` reads `enabled` from `DaemonConfigStore.getLockedHost()` and the last observation.
- `admitRemotePrompt(isRemote)` refuses (`LOCKED_HOST_REMOTE_DISABLED`) when a remote caller
  prompts while the opt-in is off and the host was positively observed locked. When the opt-in
  is on it returns `unattended: true`; the session then forces the agent's create config
  unattended so the existing provider and Hub fail-closed paths apply. This service adds no
  capability of its own and no fallback.
- Local (non-remote) callers are never gated.
- Native whole-desktop capture uses the same host-owned opt-in. A reported lock
  denies remote screen capture while the setting is off. With the setting on,
  remote viewing may continue, but native remote input is refused until unlock.

`BoundedLockObservation` (`observation.ts`) stores the host's last reported OS lock state with
an injected clock. An absent, stale (older than five minutes) or future-dated observation reads
as not locked: the gate only restricts a host positively known to be locked, so an
unobservable host stays usable. This is a deliberate choice, not a security relaxation; the
opt-in itself still fails closed (default off, host-only).

Desktop policy retains a reported lock until an explicit unlock, even after
the bounded prompt observation ages out. Electron cannot identify a host that
started already locked from its initial snapshot; that case requires device
acceptance.

The host reports transitions over the additive `host_lock_state` protocol message. The session
handler ignores it from any remote session, so a paired client cannot fake "unlocked" to bypass
the refusal or "locked" to deny service.

## Desktop reporting

The Electron host now reports its true lock state; reporting is opt-in-agnostic and the daemon
still decides. Desktop main (`app/packages/desktop/src/features/host-presence/lock-state/`) subscribes to
`powerMonitor` `lock-screen`/`unlock-screen`, keeps the current `{ locked, observedAt }` snapshot,
broadcasts `host-lock-state` to renderers and exposes `desktop_get_host_lock_state` over the
existing trusted IPC bridge. The app renderer
(`app/packages/app/src/features/host-presence/locked-host/`) subscribes once at the composition root, sends the
current state on subscribe and each transition to the local owner session through the narrow
`DaemonClient.sendHostLockState` method. Only the local owner connection reports; a paired/remote
session is skipped, and the daemon ignores a remote sender anyway. Reporting never reads or gates
on `config.features.lockedHost`.

## Session wiring

- `session.ts` calls the gate at the top of `handleCreateAgentRequest` and
  `handleSendAgentMessageRequest`, before image review, prompt building or provider dispatch.
- A create under an enabled locked host is forced unattended through
  `createAgentCommand` / `providerSnapshotManager.resolveCreateConfig`. Send to an existing
  agent is gated but keeps that agent's existing mode.
- `isRemote` is set for paired/external sockets by the websocket server's admission.

## Remaining (device-only / not implemented)

- A real OS lock transition on a physical device. The desktop wiring and its unit tests exist, but
  no device evidence exists for the end-to-end path (OS lock -> `host_lock_state` -> refusal).
- Suppressing host sleep. Preventing sleep is more intrusive and is deliberately a separate,
  explicit behavior rather than riding along with accepting a prompt.
- Reloading `server_info` to clients on a lock transition; the state is current on connect.

## Tests

- `service.test.ts`: OFF + locked + remote refuses with zero provider work; ON forces
  unattended; local callers ungated; unobserved/stale/future observations read as not locked.
- `owner-routes.test.ts`: host-local IPC accepts the strict body; TCP/paired is denied with
  `PREVIEW_LOCAL_OWNER_REQUIRED` before parsing; invalid body is rejected.
- `hub-refusal.test.ts`: an unsupported provider under an unattended create is refused by the
  existing Hub path with no fallback.
- `entitlement.test.ts`: an enabled locked-host unattended decision does not widen managed
  entitlement; the managed runtime still returns `MANAGED_PROVIDER_NOT_ENTITLED`.
- Desktop source: `app/packages/desktop/src/features/host-presence/lock-state/reporter.test.ts` drives a fake
  `powerMonitor` and asserts the emitted snapshot on lock/unlock, start/dispose idempotence and
  listener cleanup. Client: `daemon-client.test.ts` asserts the exact `host_lock_state` wire
  message. App: `features/host-presence/locked-host/forwarder.test.ts` asserts one message per transition, the
  current state on subscribe and no send without a connected owner client.

## Settings control

Desktop Settings → Host → Overview reads and writes `/api/locked-host` through the existing
local-owner HTTP bridge. The switch is enabled only for the desktop's local host. Paired and
remote clients render the `server_info.features.lockedHost` projection as read-only
text; they never receive a switch, write callback or owner HTTP route. Local controls
remain disabled until the owner read succeeds and while a write is pending. Failed
requests preserve confirmed state, show `PREVIEW_HOST_UNAVAILABLE`, and offer Retry.
Changing hosts retires outstanding UI requests. Browser tests cover reads, writes,
failures, host changes, remote read-only state and StrictMode effect replay.
