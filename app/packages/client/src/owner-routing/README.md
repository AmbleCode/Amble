# Saved owner connection routes

Relay-paired owner/developer transports on Electron and native clients learn the
host's live private-LAN endpoint from authenticated `server_info` and try it on
the next connection before multicast discovery or relay. The offer is pinned to
the saved host ID and public key, grants no new authority, and is persisted for
both full-owner and project-scoped developer records. An unreachable or stale
offer has the same bounded 1.5-second deadline as other learned direct routes.
Older clients ignore the additive server-info field and retain their existing
discovery/relay behavior.

Nearby discovery remains a second direct-path source. It supplies up to 32
private IPv4 addresses from the existing scan, which resolves immediately when
Electron's passive browser holds a fresh cache and otherwise waits up to six
seconds. Native clients share one 30-second discovery cache with the pairing
screen, so a scan started by either purpose serves the other; an explicit screen
refresh starts a new scan. Discovery never supplies host identity or permission.
Each encrypted LAN handshake uses the original saved host ID and
public-key pin; credentials are sent only on the winning channel. Scans are shared
between concurrent host connections and their results expire after 30 seconds.
The scan has a 6.5-second bound; each candidate LAN handshake has a 1.5-second
deadline within that bounded scan attempt. Native discovery forwards incremental
address results, so a pinned handshake can finish without waiting for the final
scan promise. A joining caller receives the latest update; canceling one caller
removes its subscription without stopping the shared scan for other callers.
Older native binaries and promise-only discovery callers retain final-result
compatibility.
An unavailable scanner, unreachable LAN or incorrect key leaves the saved relay
as fallback. Cancellation and mandatory encryption-update denials do not fall back.
Losing and late sockets are closed. Admission denial never retries another route.

The protected enrollment and original relay remain unchanged. No re-pairing,
account request, listener enablement or new admission message is introduced; the
LAN offer is optional metadata in the existing authenticated `server_info` status.
Selection runs on connection/reconnection. While an admitted connection uses
relay, its transport also checks direct reachability every 15 seconds and after
new authenticated LAN metadata. `probeOwnerDirectRoute` reuses pinned route
selection without opening another relay or sending an admission credential.
Unavailable direct routes leave the live relay intact. A proven route is cached,
accepted writes drain, and the existing daemon client reconnects normally.
The monitor coalesces checks and stops with the transport; late probe sockets close.
For a Nearby pairing whose saved LAN address has changed, a learned relay opens
without sending the credential while discovery tests the host's current LAN
address against the original pin. The unused relay channel closes when a new
direct route wins. If discovery fails, the already opened relay remains usable.

`openDiscoveredOwnerChannel` owns this selection. Platform transports report the
selected route through `getConnectionRoute`; Electron forwards it in its existing
local transport open event. HostRuntime displays that route independently of the
saved profile, including a Nearby pairing that actually fell back to relay.
The host picker retains its existing LAN endpoint and "Encrypted relay" labels.

Hosted browsers retain the host's authenticated LAN offer in a separate,
optional origin-scoped route cache, leaving the saved pairing record readable by
older clients. On reconnection, a browser tries that pinned endpoint before the
relay. Its WebSocket upgrade presents a short-lived HMAC proof derived from the
saved pairing credential hash; the credential itself is not sent in the upgrade.
The host checks the proof against non-revoked owner/developer principals and
requires a secure browser origin and a LAN peer. The existing encrypted host-key
handshake and owner/developer admission remain the authority. Older hosts refuse
the browser upgrade, and a blocked or unreachable browser LAN attempt falls back
to the saved relay. The browser adapter additionally probes a newly learned LAN
offer in the background and retries it on the same periodic monitor. A successful
pinned handshake triggers normal session reconnection, while blocked or unreachable
LAN leaves relay usable. Native and Electron probe learned LAN, overlay and
discovery routes. Chromium can permit private-IP
WebSockets after local-network permission. Safari/WebKit blocks `ws://` from the
hosted HTTPS page, so that browser continues over relay until a secure local
transport is available. The picker must continue to describe the actual route.

Source regression coverage includes discovered-address validation, saved-pin use,
fallback, cancellation, losing/late socket cleanup, admission denial, route IPC
and the browser picker. Installed-device multicast/firewall behavior and physical
network transitions still require separate verification.

The public `@getpaseo/client/internal/owner-routing` entry owns route selection for
the native and Electron owner transports. The protected pairing retains its original
offer and may cache a `relayOffer` learned from an authenticated `lyre.owner.ready`
response. Both host ID and public-key pin must match. Routing grants no permissions
and has no subscription dependency.

Nearby stays preferred, but cannot use up the caller's connection deadline
(`route-race.ts`). Direct routes get 1.5 seconds alone, then the relay handshake
starts beside them with the same pin. An open relay waits two more seconds for a
direct route before it is used; the 15-second monitor above moves to direct later. A
Nearby pairing that has already reached its relay gives discovery two seconds.
Credentials are sent only on the one channel selected, so admission failure cannot
trigger another route. Cancellation closes pending attempts, including an opener that
completes late; a mandatory encryption-update denial from a direct route ends the
selection and does not fall back.

The host advertises its enabled relay through the existing encrypted owner admission
boundary. Explicit `null` withdraws the cached route; absent metadata preserves
compatibility with old hosts. A previously paired client must connect to an updated
host once on its original route to learn the fallback. No default relay is guessed,
listener enabled, pairing replaced, or grant upgraded.

The same authenticated boundary may carry an overlay direct offer
(`amble-owner-overlay-v1`, shared-range `100.64.0.0/10` endpoints only). It is never
transferred by QR, discovery or typed entry. A learned overlay route is pinned to the
saved host ID and public key before use, tried before discovery and relay with the
existing 1.5-second deadline, and falls back to the saved route when unreachable. A
substituted or malformed overlay record fails closed and opens nothing.

Native SecureStore updates serialize with enrollment/removal and compare the current
credential, principal and original offer. Electron applies the same comparison in its
synchronous protected store. Preview metadata and saved-pairing refresh requests also
use the cached route; preview admission retains its separate host-owned Pro gate.

Unit and encrypted LAN tests cover route learning, persistence, LAN timeout,
off-network selection, cancellation, pin substitution, relay withdrawal and revoked
admission. Physical cellular/Wi-Fi transitions with updated installed clients remain
separate acceptance evidence.
