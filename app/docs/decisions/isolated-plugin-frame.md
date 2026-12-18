# Isolated preview frame for plugins

Status: proposed, approved by the owner for a draft change on 2026-12-14. A WebRTC leak in the
first version of this frame was accepted by the owner on 2026-12-15 as a limitation of that version,
with a fix to follow in a separate change. This is that fix; what it blocks and what is not proved
are below.

## Context

The packaged desktop app serves its page with a content policy that admits no inline script except
a few fixed, hashed ones. A `srcdoc` or `blob:` frame inherits that policy, so a plugin cannot show
a document with scripts of its own: an HTML preview, a prototype, an interactive chart. `HtmlFrame`
is affected too. Adding hashes cannot help, because the scripts are the person's own.

## Decision

The desktop's protocol handler serves a registered document at
`paseo://app/isolated-frame/<random id>` under its own policy, and a small host page for it at
`paseo://app/isolated-frame-host/<random id>`. **The app's own page never frames either.** The app
shows the host page in a separate web view (an Electron `<webview>` guest) that has:

- an in-memory session of its own: `amble-isolated-frame-closed` for a document with no network,
  `amble-isolated-frame-network` for one with the internet. Neither shares storage, cookies or
  permissions with the app or with each other;
- only the host page's preload (`guest-preload.ts`), in the web view's main frame. It carries
  messages between the document and the app as JSON text and tells the app when the document has
  loaded. The document runs in a sandboxed frame inside the host page, where no preload runs and
  the relay is another origin;
- sandbox, context isolation, no node integration anywhere in it (including subframes), no
  popups, no downloads, no further web views, and every permission refused;
- WebRTC switched off, and a tunnel proxy as its only way out (see below).

The app's policy is unchanged. The main window's `will-attach-webview` accepts a web view only for a
document that same window registered, in the session for that document's mode, and replaces every
setting the page asked for. The default session no longer serves frame documents at all.

Every response's policy starts with:

- `sandbox allow-scripts allow-forms`: an opaque origin, whatever the frame element says. No
  parent page, storage or cookies; no popups, downloads or top navigation.
- `object-src 'none'`, `form-action 'none'`, `frame-ancestors 'self'`.
- `treat-as-public-address`, so that Chromium's own private-network checks apply to the page.
- Inline script, `eval`, WebAssembly, and `data:`/`blob:` resources are allowed.

The host page has its own policy: one hashed script, no other source, and only the document
frame. Its `frame-src` is wide on purpose: a navigation the policy blocks replaces the document
with an error page, while one the main process cancels leaves the document as it was.

**Closed by default.** No source list names a network scheme (`default-src 'none'`), so nothing can
be requested. `frame-src`, `worker-src` and `base-uri` are `'none'`.

**With the internet**, when the registration says `network: true`: `https:` for scripts, styles,
images, fonts, media, frames, workers and requests, and `wss:` for sockets. No plain `http:` or
`ws:`.

The declaration is what a plugin says about its own previews, not a permission boundary against the
plugin: plugin code already runs in the app with more access than this frame has. It keeps a
document closed unless its plugin meant otherwise. `HtmlFrame` declares it when the plugin passes
`csp` domains, and the document's own policy then still limits it to those domains. Amble Design
passes it directly.

### Why a separate web view (WebRTC)

Chromium takes its WebRTC address policy per web contents, for every frame in it. Nothing narrower
than a web contents can have a different one, and no content policy or request filter sees the
sockets WebRTC opens (STUN, TURN and ICE are opened by the network service, not requested). Measured
on Windows with Electron 44.11.6 (Chromium 152), against a UDP and a TCP listener on this
computer's own network address, a page asking for STUN, TURN and ICE servers there:

| What was tried                                                        | Result                                                                                                          |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| CSP `webrtc 'block'`                                                  | Not a directive in this Chromium ("Unrecognized Content-Security-Policy directive"). Datagrams arrive. Removed. |
| `default_public_interface_only`                                       | Limits which candidates are gathered; datagrams still arrive.                                                   |
| `disable_non_proxied_udp` on the web view, set when it is created     | UDP: none. But TURN and STUN over TCP still connect.                                                            |
| the same, set in `did-attach-webview`                                 | The web view has already begun to load: the first datagrams leave.                                              |
| the same, with the session sent through a proxy that bypasses nothing | UDP none, TCP none.                                                                                             |
| `disable_non_proxied_udp` on the whole app window                     | Would stop the app's own remote desktop and calls. Not used.                                                    |

So the web view has both: the policy, set from `web-contents-created` so it is in force before its
first navigation, and a session that sends everything through a proxy, with Chromium's implicit
bypass of loopback and link-local addresses removed (`<-loopback>`; without it those addresses are
reached directly). Both are set by the main process and neither depends on the page.

### The tunnel proxy

One per session, listening on a loopback port the system chooses, and answering only a challenge for
a random credential the main process gives that session. It speaks `CONNECT` only.

- The closed session's proxy refuses every tunnel.
- The network session's proxy opens a tunnel only to a name whose every address is public and
  outside this computer's own subnets, and connects to **an address it checked itself**. Loopback,
  private, link-local, carrier-grade NAT, multicast, unique-local, IPv4-mapped and the other reserved
  ranges are refused, as are `localhost`, `.local`, `.internal` and `.home.arpa`.

### In the main process

- **Request check.** Every request in the web view's session is cancelled unless it is `data:`,
  `blob:`, a frame address, or (with the internet) `https:`/`wss:` to a name whose every address is
  public. Redirects are checked hop by hop. It is the second layer: the proxy is the one that
  connects.
- A navigation the page starts is refused. No content policy can do this without replacing the
  document. With the internet, frames the page embeds may move about inside it, under the same
  checks.
- Only an app window's top frame can register or release a document. The window's preload does not
  run in subframes, and the web view's preload does not run in the document's frame.
- Documents are held in memory with per-document, total and count limits, and are freed when
  released or when the window reloads or closes.

## What is blocked, and how it was measured

The desktop smoke test (`desktop/e2e/isolated-frame-smoke.js`) measures these; read its result
rather than this file. It fails if any of them gets through, closed and with the internet:

- **Peer-to-peer traffic.** A page asking for STUN and TURN over UDP, TURN over TCP and TLS, STUN
  over TCP, relay-only candidates and WebTransport (QUIC), at this computer's network address and at
  loopback: zero datagrams arrive on the UDP listener and zero connections on the TCP listener. The
  app's own page, asking the same, reaches both (the control), and gets a server-reflexive address
  from public STUN servers where this network lets UDP out. The frame gets none: nothing left it.
  The test fails without the policy (40 datagrams arrived) and fails without the proxy (8 TCP
  connections arrived).
- The app's page, bridge, storage, cookies and a way to navigate.
- This computer by literal address, `localhost`, LAN address, public names that resolve to loopback,
  a public redirect, WebSocket, workers, nested frame and more, each with a listener of its own.

## What cannot be blocked, or is not proved

- **Where it has been proved.** The whole smoke test passed in the packaged desktop app on Linux,
  macOS and Windows (CI run 49651991098, at `ee89c6c03`). On each, the app's own page reached the
  UDP and the TCP listener and got a public server-reflexive address, and the frame, closed and with
  the internet, produced zero datagrams, zero connections and no public address. A public redirect
  to loopback was refused on each. Run on Windows in a harness with the same main-process code, the
  test fails when the policy is removed (40 UDP datagrams arrive) and when the proxy is removed (8
  TCP connections arrive).
- **DNS rebinding.** The proxy connects to the address it checked, so the window between a check
  and a connection that existed when only the request check ran is gone for connections made
  through it. A unit test shows the tunnel goes to the address that was checked. No real rebinding
  server is tested.
- **Preconnect** goes through the proxy like any connection, which refuses it. The smoke test
  counts its connections (none were seen) and does not assert them.
- **The redirect case** is tested only where a public server can be found that will redirect to a
  loopback address. The test first follows one itself as the control, and reports
  `redirectNotTested` instead of passing the case when none answers.
- **This network's public address.** A router that loops its own public address back to the local
  network cannot be told apart from any other public server.
- **What a public server receives.** With the internet, a previewed document can send anything it
  contains, or is told, to any public server. So can upstream's. It cannot use WebRTC to do it.
- **Name lookups** happen for names a document with the internet asks for, including refused ones,
  now by the app's own resolver rather than Chromium's. **Processor and memory use** is not
  limited. Local name resolution such as mDNS was not measured.
- **Other Electron versions.** The policy and the proxy are Chromium behaviour. An Electron upgrade
  is safe only if the frame workflow still passes on it.

## Differences from upstream's preview (Open CoDesign)

Upstream's sandboxed preview is `allow-scripts allow-forms` with `form-action 'none'` and no other
restriction. These differences remain in the desktop app:

1. No plain `http:` or `ws:`, including from public servers.
2. Nothing on this computer or its networks is reachable from the frame.
3. A link or script cannot replace the previewed document with another page. Upstream's can.
4. `frame-src` and nested frames take only `https:`, `data:` and `blob:`.
5. `object` and `embed` content is refused.
6. Camera, microphone, location and clipboard reads are refused. Upstream sets no permission
   handler on its window.
7. WebRTC is blocked: no peer-to-peer connection can be opened, over UDP or TCP, with or without
   the internet. Upstream's preview allows it.
8. A document may be at most 32 MiB.
9. On a network that reaches the IPv4 internet only through DNS64, public names resolve to
   addresses the check refuses.
10. The preview runs in its own web view and session. With the internet it connects through the
    app's proxy, directly, not through the computer's system proxy: a computer that reaches the
    internet only through a proxy gets no network in a preview. Names resolve through the operating
    system's resolver.
11. Messages between the page and the app are JSON text, 4 MiB at most each way, carried by a relay
    in the web view; the page's own `parent.postMessage` is unchanged.
12. Amble Design's dev-server preview does not use this frame. For a server on another origin it is
    `allow-forms allow-scripts allow-same-origin`; upstream also has `allow-modals allow-popups`.

## Consequences

- Browsers and development builds are unchanged: they run `srcdoc`, under `HtmlFrame`'s own policy.
- A plugin that managed an `<iframe>` of its own against the first draft of this bridge now gets a
  ticket for a `<webview>` instead of an address (see `docs/plugins.md`). `HtmlFrame` does this
  itself. The first draft was never released.
- A preview costs a web view (a renderer process) while it is shown.
