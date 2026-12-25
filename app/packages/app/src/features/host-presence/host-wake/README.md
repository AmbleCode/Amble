# Host wake (client sender)

October 31 paired-row cleanup: per-device wake switches are removed from this
client at the owner's request. Existing flags and legacy grant handling remain.
Legacy setup help now directs the owner to update that computer and use Overview's
Allow remote wake control, rather than a removed Paired devices switch.

Wake-on-LAN keeps the sender on the client: a sleeping host cannot transmit, so the
**client** broadcasts the magic packet on its own LAN toward the host's last-known
adapters. The server feature (`packages/server/src/features/host-presence/host-wake`) no longer
sends; it is the online sync owner that issues the caller's grant and the host's
discovered adapters.

## Public entry

`index.ts` exports the trigger, the sender port and platform adapter, the account
gate and the grant cache.

`runtime/index.ts` exposes the connection-owned `mountHostWakeSync` and
`forgetHostWake` lifecycle to HostRuntime without importing settings or card UI
that subscribes to that runtime. Grant ownership, refresh timing and disposal
remain in the existing registry.

`HostWakeSettingsSection` supplies rows to Overview's existing `HostOptionsCard`:
**Allow remote wake** with its switch, then **Must be on the same local network**
without parentheses on a secondary line, with the **Wake setup** disclosure in that
same line. Only an
authenticated Owner with `daemon.manage` can patch `features.remoteAccess.wake`;
the host enforces this authority and resolves the caller's live paired role.
Developer includes Owners; App-only users never receive a grant. `hostWakePolicy`
gates the row. No role selector is offered; a saved Developer value keeps its
"Developer access is on" copy and **Switch to Owner only** control so it can be
narrowed. No rule is saved on mount: absence keeps legacy device flags,
and the UI explains this transition. Successful saves refresh this client's
mounted grant sync; other clients refresh every 60 seconds or on reconnect.
Stale saves cannot update another computer's view. Sign-in is a prerequisite,
not a wake grant: the host authorizes the live paired role. **Wake setup** stays
on the network hint's line as optional help; its expanded steps render below that
line. This is access policy, not the client's work-style mode.

`HostWakeCard` offers **Wake** while disconnected. Older hosts retain connected
setup guidance and an optional local `onManagePermissions` callback to Paired
devices; modern hosts use Overview controls without a duplicate setup card.
The denied message describes missing setup for the current account/computer without
claiming the host disabled the setting. Build-disabled clients omit both controls.

The card leads with one short status and **Wake**. **Wake setup** holds the numbered
instructions, restart/account-removal explanation and modern/legacy permission paths.
The same help appears beside Overview's wake controls. Its disclosure never sends a
packet or changes a permission. Overview supplies `revealSetup` when Settings search
matches setup, firmware or adapter help, opening and focusing the selected computer's
disclosure; inactive or differently scoped screens do not consume the request.

- `createHostWake()` wires the default composition (`trigger`, `account`, `grants`).
- `createHostWakeTrigger({ readGrant, sender, account, ... })` returns
  `{ get, subscribe, wake, dispose }`.
- `createPlatformWakeSender()` resolves per platform: `AmbleWake` on native, the
  Electron `network.sendWake` bridge on desktop, and a typed `WAKE_UNAVAILABLE`
  on plain browser / Expo Go / any target without a UDP path.

## Behavior

- `wake()` is bounded: local account/setup restoration, a cached client sign-in
  gate, permission and target checks, one in-flight attempt, a cooldown and one
  deadline covering restoration and packet delivery. It never contacts the target
  host to authorize an offline wake.
- Denials are typed and bounded: `ACCOUNT_AUTH_REQUIRED` (no cached client
  session), `WAKE_PERMISSION_DENIED` (the cached grant is absent or not allowed),
  `WAKE_UNAVAILABLE` (no cached target, a repeat inside the cooldown, or no
  platform sender) and `WAKE_SEND_FAILED` (the LAN send failed or timed out).
- A wake attempt repeats a bounded burst over a few seconds (fixed ports `9`
  and `7`; limited broadcast, the sending device's current interface broadcasts,
  `ff02::1` per interface, and the host-reported address from the grant). It
  stops once the observed host reconnects.
- A success reports `{ status: "sent", count }` — the number of targets that
  accepted the packet. When a host connection observer is supplied and the host
  has not reconnected after the bounded retries, the trigger reports
  `{ status: "no-response" }` with a short check message instead of claiming
  success. It is never reported as "computer awake"; connection retry remains
  the readiness check.
- Messages carry no host names, paths, MACs or credentials.
- An explicit host denial clears the cached grant. A transport failure retains
  the last grant so a host dropping offline does not erase its wake target.
- Overlapping refreshes apply only the newest result; sign-out also invalidates
  pending account and grant reads.

## Both ends must be signed in

Initial setup requires an authenticated account on **both** ends while the host is
awake. The host account/binding and current Owner/Developer policy authorize grant
issuance then. At wake time, only this client's current account and the saved grant
are checked; the sleeping host does not respond. `signed-in.ts` reads the existing
account owner, which retains credential and session restoration authority. Native
account restoration may require the account service; no host connection is needed.

## Limits

`persistence.ts` owns the versioned `amble-host-wake-v1` AsyncStorage record. It stores
only validated grants (permission, MAC and local broadcast addresses), keyed by
account user ID and computer server ID. It bounds storage to 128 computers/256,000
characters and revalidates targets on hydration. No credential or signed-in state
is stored here. The registry supplies the existing storage adapter, persists only
current host replies and lazily restores setup when Wake is requested after a
restart. Storage reads fail closed. Generations, cache versions and cancellation
prevent late restoration from overwriting account removal or a newer host denial.

Sign-out, observed account removal/rejected session and account switching clear
memory and the persisted record, even before any host is mounted. Electron observes
Main's public account status after completed deletion; pending deletion retains
access, and a newer signed-in account remains protected. Computer removal and an
explicit host denial erase that computer's saved setup. Transient host/network
failures retain it. Serialized writes put deletion behind already-started writes
and discard queued pre-signout saves. Existing host policies and old-peer RPC gates
are unchanged. This does not authenticate magic packets or immediately revoke an
offline client's saved addresses when a different device changes host policy.

The [October 6 retention and verification record](../../../../../../docs/implementation/wake-persistence-20261006.md)
owns current evidence; earlier process-memory-only limitations are superseded.

Source tests cover packet bytes, MAC/broadcast validation, the account gate, the
grant cache, the native-module-unavailable fallback and the trigger bounds against
a fake sender. Native/installed wake and the real desktop bridge are not verified
here: building Android/iOS, Local Network prompts and physical sleep/wake
reconnection remain separate device work. Apple has approved the iOS multicast
entitlement this sender needs, so approval is no longer the open item. See
[the wake setup and limits](../../../../../../docs/agents/wake-on-lan.md).

## Local builds without Remote Wake

Set `EXPO_PUBLIC_AMBLE_DISABLE_REMOTE_WAKE=1` for both Expo prebuild and the
JavaScript bundle build. This removes the iOS multicast entitlement, hides wake
actions and per-device wake controls, stops wake-grant polling, and rejects native
and Electron packet delivery with `WAKE_UNAVAILABLE`. Account configuration,
Apple sign-in, pairing and declared Bonjour discovery remain enabled. Existing
wake grants are preserved for a future build with the feature enabled.

`scripts/apple-signing.py` requires the multicast entitlement in both the
distribution profile and the signed app, so a build made with this flag cannot
pass App Store preflight. Use the flag for local and development builds only.
