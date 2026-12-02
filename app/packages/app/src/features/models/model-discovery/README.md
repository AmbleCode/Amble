# Model server discovery (app)

Lists LAN/loopback model-server candidates the host proposed and hands a chosen candidate to
the existing local-models connect path. It introduces no save path of its own: `connect`
runs the local-models `connect` probe only, and `add` is a separate explicit user action that
mirrors the local-models sheet's existing save.

The controller is dependency-injected with a discovery client and the existing local-models
client, so it is testable without a host connection. Candidates, diagnostics, the
`truncated`/`deadlineReached` bounds and the selected probe result are all exposed as plain
state. The host advertises `server_info.features.modelServerDiscovery`; older hosts simply
do not offer discovery.

`surface.tsx` composes the bounded, opt-in surface into the existing Local Models sheet's
discover step — it is not a new top-level screen. It renders only when the host advertises
`modelServerDiscovery` and the client exposes `discoverModelServers`. The user presses
**Search this network**, which scans with `{ lan, loopback, mdns }`; the surface shows
progress, the empty/error/timeout (deadline) states and each candidate's address, provider,
source, location and reachability evidence. Choosing a candidate calls the existing
local-models `connect` operation for its address and never saves. A local-models test client
without `discoverModelServers` leaves the surface hidden, so older hosts and existing flows
are unchanged.

The network search has one action in the Local Models sheet: **Search this network** before
the first request, disabled **Searching…** with progress during the request, and **Scan again**
after any completed attempt. Retry preserves the existing scan lifecycle and does not save
a server or model. The sheet does not add a second scan button below this section.
If the local catalog refresh fails while network discovery succeeds, the network candidates
remain selectable and the local failure is shown separately; retry runs both operations again.
