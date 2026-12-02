# Model server discovery (LAN, opt-in)

Proposes OpenAI-compatible model servers a user already runs on this machine or its private
LAN, so the local-models connect path can be reached without typing an address. Discovery
only proposes: it has no config-store dependency, saves no provider, grants no access,
starts no server and stores no credential.

`integrations/model-server-discovery` owns the bounded scan. Its `ModelServerDiscoveryEnvironment`
injects the private-IPv4 interface list, `.local` resolution, the existing local-models HTTP
probe (`connectLocalModels`, reused for provider evidence) and an optional mDNS browser.

- `enumerateLanHosts` derives hosts from RFC 1918 interfaces only, excludes the machine,
  network and broadcast addresses, and is capped by `maxHosts`. Public ranges are never scanned.
- Probes run with bounded concurrency, a per-probe timeout capped by the remaining total
  deadline, and a candidate cap. Each candidate carries provider, model summary and
  reachability evidence, plus `truncated`/`deadlineReached`/`scannedHosts`.
- `.local` host names are resolved only when the caller opts in. The mDNS browser
  (`_ollama._tcp.local`, `_llm._tcp.local`, `_llm._tcp`) is **off by default** and injected.
  The bundled `createDnsSdBrowser` default socket factory uses `node:dgram`: it binds 5353,
  joins `224.0.0.251`, sends one bounded PTR question per type and parses bounded responses
  under a total deadline. Datagrams over 1500 bytes, malformed sections and excess records
  are rejected or capped without unbounded allocation. Tests inject the socket; live
  multicast is a device-only capability.
- TLS follows the existing local-models posture: `http` and `https` are accepted, with no
  certificate pinning added.

The host performs the scan through `server/session.ts` -> `features/models/model-discovery/session.ts`.
The RPC pair `modelserver.discovery.request` / `modelserver.discovery.response` requires
`daemon.manage`; the host advertises `server_info.features.modelServerDiscovery`. A response
carries candidates only. Choosing one hands its address to the existing
`localmodel.catalog.request` connect/add path, where the user's explicit connect action is
still what saves anything.

Server lifecycle, GPU drivers, quantization, model licenses and any server credential stay
with the operator. Off-LAN relay, a live mDNS multicast acceptance and real multi-machine
acceptance are not part of this slice.
