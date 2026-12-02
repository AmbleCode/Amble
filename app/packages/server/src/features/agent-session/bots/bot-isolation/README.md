# Chords bot isolation

Public entry: `index.ts`. Decides **where** a Chords bot runs: its own Amble Cloud
computer, a local container, or the host (the current hidden `song/Chords/bot-*`
workspace). It places; it does not create agents, schedules or workspaces itself.

## Rules

- `chordsBotsOnOwnComputer` (default **on**) means _prefer_ isolation. It never blocks a
  bot: every isolated failure falls through to the host, which is always available.
- Result is typed: `{ ok: true, placement }` with `fallbacks[]` carrying reason codes
  `SWITCH_OFF | NO_ENTITLEMENT | WEB_ACCESS_OFF | NO_CAPACITY | NO_RUNTIME | REVOKED |
  BACKEND_ERROR`. Only a host provisioning failure returns `HOST_PROVISION_FAILED`.
- Cloud is gated by injected owners (entitlement, per-computer Web Access, capacity,
  revocation). No entitlement => no provisioning; Free users never get implicit paid compute.
- A tracked placement is never moved by a setting change. `ensure` on a placed bot returns it
  with `reused: true`; the change applies to the next start (after stop/suspend). The exception is
  ended authority: `ensure` re-checks the gate and, when it reports `REVOKED` or `NO_ENTITLEMENT`,
  stops the running computer instead of reusing it. Web Access and capacity only gate new starts.
- Operations on one bot (`ensure`, `stop`, `reset`, idle suspend, `revoke`) are queued per bot, so
  `ensure` waits for a stop in progress rather than returning a computer that is shutting down.
  Idle suspend re-checks busy and idle time after it gets its turn.
- `stop`/`reset` refuse a busy bot unless `force`. `revoke(kind)` is the exception:
  ended authority stops even busy bots on that backend (security over continuity). It reports a
  bot stopped only when the backend confirmed it. A failed stop puts the bot in `quarantined()`;
  `ensure` and each `suspendIdle` sweep retry it. Nothing new starts for it until then.
- A bot that has files on an isolated computer is not moved to the host after a transient
  backend error (`BACKEND_ERROR`): `ensure` returns `ISOLATED_UNAVAILABLE`, because the host
  workspace does not contain those files. Policy reasons (no plan, Web Access off, no capacity)
  and an off switch still fall back to the host. `onHostFallback` reports every other host landing.
- `suspendIdle(ms)` stops isolated, non-busy, idle bots. Persistent volume survives
  `stop`/`reset`/suspend; only the runtime is discarded.
- Egress defaults to `deny-all`; the shell env is allow-list sanitized (`sanitizeBotEnv`).
- Local container adapters must bind loopback and require a per-bot token.

## Ports (no globals, no import-time effects)

`createSongBotPlacementService({ readIsolationPreference, isolatedBackends, hostBackend,
now, extraEnvAllowList? })`; backends via `createCloudBackend(gates, runtime)`,
`createContainerBackend(probe, runtime)`, `createHostBackend(workspacePort)`.
`BotComputeRuntimePort` (ensure/stop/reset/list) is where real Fly/Docker adapters plug
in; `fake-runtime.ts` is the in-memory implementation used by tests. No Docker or Fly
calls exist here.

## Wiring (done in `bootstrap.ts` / `song-agent-tools/hardening.ts`)

Only the host backend can take a launch today: no cloud runtime adapter or host entitlement
reader exists, so the cloud backend reports `NO_ENTITLEMENT`/`NO_RUNTIME` and bots stay on the
host. A host record is re-placed at each start; only isolated placements are reused.

1. Setting `chordsBotsOnOwnComputer: boolean` (default `true`; absent = true) in host
   settings, edited in Settings > Performance as a device-local switch. Pass
   `readIsolationPreference` reading it.
2. Host backend `provision` = existing `createSongBotWorkspace` owner.
3. Cloud gates: Cloud entitlement owner, local Web Access setting (unreadable => off),
   cloud budget/admission, session revocation. Call `service.revoke("amble-cloud")` when
   any of them reports ended authority.
4. Call `ensure` from `create_bot` / bot start, before launching the agent; use
   `placement.workspaceId` (host) or `placement.endpoint` (isolated).
5. Agent manager calls `setBusy(botId, true/false)` around bot turns; a timer owned by
   bootstrap calls `suspendIdle`; call `reconcile()` once at startup.
6. Advertise `server_info.features.songBotIsolation: true` (optional, additive; constant
   `SONG_BOT_ISOLATION_FEATURE`). Older clients ignore it; older hosts omit it and the
   Performance switch should be hidden or disabled with an explanation.
