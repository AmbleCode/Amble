# Admitted owner transport

## Account-verified device management (2026-10-10)

The browser/native `manageOwnerHost` public export reuses the existing strict
`amble.owner.manage` request/response schemas. It reads only the selected saved
Owner credential, uses the pinned encrypted host route, bounds responses at
65536 characters and requires a live owning-account authorization from its caller.
The host verifies both authorities before action parsing and dispatch. Owner
invitation issuance and revocation remain host-owned. Writes are never replayed;
only the existing read-only pairing-facts list has a legacy fallback. Account or
credential replacement suppresses late output. Browser channels close in `finally`;
native requests retain their existing channel owner. Electron still manages through
Main and never requests a renderer bearer. The pair-device UI composes these adapters
with `account/session/index.ts`, a public entry for existing session authority/events.
No host, protocol, account policy or credential-storage change is introduced.

`index.native.ts` and the browser branch of `index.ts` compose the same
`createOwnerTransport` from `admitted-transport.ts`. Electron retains its native
bridge. Saved host pins, route selection, encrypted admission, credential storage
and grants keep their existing owners.

The transport accepts application writes only after successful owner admission.
It serializes pending writes and bounds them at **64 MiB of plaintext** and
**200 frames**, including the in-flight write. Both budgets are released when a
write settles, even after failure. Byte accounting uses UTF-8 for strings and
checks binary size before allocating the queued `Uint8Array` copy. Exceeding either
budget retains the existing `OWNER_BUFFER_LIMIT` error and closes the connection;
queued follow-ups are discarded after closure.

The former 1 MiB queue rejected valid screenshot attachments. Prepared images
still have their existing 6 MiB per-image and 12 MiB total limits; a full batch
occupies about 16 MiB after base64 serialization. This queue change does not remove
those limits, change the wire format, or raise the encrypted channel's separate
32 MiB wire-frame / 64 MiB encrypted-queue limits. The queue budget is not a bound
on total process memory: image preparation, encryption and encoding have their
own allocations.

`admitted-transport.test.ts` covers large image and binary sends, exact aggregate
byte and frame limits, UTF-8 accounting, draining, closure, denied/pending
admission, and a maximum image batch through the real encrypted channel. Existing
admission, native, browser, reconnect and encryption suites own their respective
pinning and authorization checks. No UI or navigation changes are involved.

Larger LAN messages also require the host's post-admission listener repair; see
the [server remote-access guide](../../../../../server/src/features/remote-routes/remote-access/README.md).
Existing installed clients retain the old queue until updated. Source tests are
not physical-device upload acceptance or evidence of an installed/deployed fix.

## Native incremental discovery

The native adapter forwards optional incremental discovery results to the
existing owner router while retaining the shared final promise and 30-second
cache. A caller can try each eligible private address with the saved host ID and
public-key pin before the scan completes. Joining callers receive the latest
update. Cancellation removes that caller's update listener and aborts its
pending handshakes; it does not stop the shared scan for other callers. Scan
completion disposes its native subscription, and a forced refresh fences stale
callbacks and cache writes. Losing or late channels close through the router's
existing cleanup.

Native binaries without the optional event API and Electron's promise-only
discovery retain complete-result compatibility. Discovery supplies routing
hints, not identity or permission; owner admission, saved routes, relay fallback
and the direct-route monitor keep their existing owners. The
[mobile LAN startup record](../../../../../../../docs/implementation/mobile-lan-connect-20261002.md)
contains the scoped source, regression and cleanup evidence. Physical phone
connection timing, network transitions and installed peer compatibility remain
separate acceptance work.

## Hosted browser local route

The browser adapter probes when authenticated `server_info` provides a new pinned
LAN route while the current connection uses relay, and retries every 15 seconds. The
working relay remains available during the encrypted handshake, with a ten-second
probe budget so the browser can present its local-network permission prompt.
Successful probing drains accepted writes and asks the existing daemon client to
reconnect; that connection tries the cached LAN route first and resumes with the
same client identity and saved credential. No new pairing or grant is created.
The picker continues to show the actual selected route through HostRuntime.

Blocked or unreachable LAN leaves relay usable. Repeated announcements of the same
route do not trigger immediate repeated probes, canceled/late probes close their sockets, and
identity or mandatory encryption-update denials retain their existing failure
behavior. Native and Electron use the shared `watchOwnerRouteUpgrade` lifecycle
and `probeOwnerDirectRoute` to check saved LAN, Tailscale and discovered routes.
They send no admission credential on a probe and keep the working relay until a
direct handshake succeeds. Checks coalesce and stop when the transport closes.
The transition uses normal reconnect recovery: pending RPC responses can become
unknown and are not replayed. Running agents remain owned by the host.

`browser-client.test.ts` covers relay-to-LAN reconnection through the real daemon
client, stable identity/admission, route reporting, blocked LAN and repeated status
announcements. `browser-route-upgrade.test.ts` covers pinning, deadlines, aborts,
late socket cleanup and encryption-update denial. These source tests and the picker
browser test are separate from acceptance on the deployed hosted browser.
