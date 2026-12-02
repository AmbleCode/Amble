# Web access

Host-owned control that disconnects this host from the Amble relay and gates this
computer's Amble Cloud operations. It is a per-computer permission, not an
account-wide switch.

- `service.ts` — `WebAccessService`. `relayAllowed()` is the single gate: the relay runs only
  when the host opt-in is on AND the client-mutable `daemon.relay.enabled` config allows it.
  An explicit local `setEnabled(true)` first enables the existing mutable relay
  configuration through injected `enableRelay`, then persists owner permission and
  reconciles transport through `setRelayEnabled`. Launch overrides retain refusal.
  Reads and default initialization never enable a connection. Disabling permission
  still blocks every mutable relay edit from paired clients.
- `owner-routes.ts` — `GET`/`POST /api/web-access`. Bootstrap mounts this behind
  `requirePreviewLocalOwner` (local IPC only), so a paired client over TCP cannot read or change
  the gate. The only client-visible state is the read-only `server_info.features.webAccess`
  projection.

The local response adds `relayConfigured` for setup recovery; the paired-client
projection and strict protocol remain `{ enabled }`. Updated renderers tolerate
older local permission-only responses. A failed enable returns bounded409
`WEB_ACCESS_UNAVAILABLE`, without persisted-path details. That existing bounded
diagnostic also refuses relay invitations before minting a code; public routing
metadata, local lists and direct LAN pairing keep their existing owners.

State persists in `daemon.webAccess` (`{ enabled?: boolean }`, absence means on). It is not part
of the client-mutable daemon config, so a paired client cannot re-enable web access by patching
`relay.enabled`.

Desktop's account Cloud bridge reads the existing local-owner route before
outbound Cloud control requests and before outgoing replies. Off, missing or
unreadable permission refuses with `WEB_ACCESS_UNAVAILABLE`; reads never enable
it. The source-host checkpoint port separately receives the live permission
through dependency injection and checks it before broker binding/authorization,
on operations and continuous ticks, and before returning results. Checkpoint
refusal retains `CLOUD_CHECKPOINT_DENIED`.

The Cloud UI retains drafts while showing the required-Web-Access recovery;
Refresh and Check Web Access retry reads only. Other computers and browser/phone
account clients without a local daemon do not inherit this computer's toggle.
Disabling does not stop/delete existing Cloud computers, terminate their tasks
or change account entitlements. Those lifecycle and permission owners remain
separate.

The Hub control channel, Cloudflare media relay and daemon's wildcard TCP listen
retain their existing owners. LAN reachability is unaffected. The Cloud addition
does not change these transport scopes or the local-owner-only permission route.
