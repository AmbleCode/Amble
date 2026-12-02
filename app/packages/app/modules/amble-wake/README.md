# Amble wake

Native Wake-on-LAN sender for the app. This is the client half of the
[host-wake capability](../../src/features/host-presence/host-wake/README.md): a sleeping host
cannot transmit, so the paired client broadcasts the magic packet on its own LAN.

Ported from the retired `apps/mobile/modules/amble-wake` module, keeping only the
`send(mac, broadcast)` capability. Host discovery (`AmbleHostBrowser`) is owned by
the client-preview and account features and is deliberately not carried over.

## Contract

`send` validates its arguments on the native side and throws `WAKE_SEND_FAILED`
for anything else. There is no arbitrary payload or port.

- `mac` must be `xx:xx:xx:xx:xx:xx`, non-zero and unicast (the multicast bit is clear).
- `broadcast` must be a private or link-local IPv4 address (`10/8`, `172.16/12`,
  `192.168/16`, `169.254/16`).
- The packet is always 102 bytes: six `0xFF` bytes followed by the MAC repeated
  sixteen times, sent three times to UDP port `9` with broadcast enabled.

Android uses a `DatagramSocket` with broadcast enabled. iOS uses a UDP socket
with `SO_BROADCAST`. Expo autolinking resolves the module on Android and Apple;
Expo Go and plain browsers do not include it, so the TypeScript web wrapper
exports `null` and the app reports `WAKE_UNAVAILABLE`.

## Not verified here

No native build or physical wake has run from this workspace. Apple has approved
the multicast entitlement the iOS socket needs, so approval is no longer the open
item; a rebuilt native client, the Local Network prompt, firmware wake settings
and real sleep/wake reconnection remain separate physical-device work. See the
[setup and limits](../../../../../docs/agents/wake-on-lan.md).
