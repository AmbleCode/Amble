# Isolated preview frame for plugins

Status: proposed, approved by the owner for a draft change on 2026-12-14. One limitation (WebRTC)
is accepted by the owner, 2026-12-15; see "Accepted limitation: WebRTC".

## Context

The packaged desktop app serves its page with a content policy that admits no inline script except
a few fixed, hashed ones. A `srcdoc` or `blob:` frame inherits that policy, so a plugin cannot show
a document with scripts of its own: an HTML preview, a prototype, an interactive chart. `HtmlFrame`
is affected too. Adding hashes cannot help, because the scripts are the person's own.

## Decision

The desktop's protocol handler serves a registered document at
`paseo://app/isolated-frame/<random id>` under its own policy. The app's policy is unchanged; its
`frame-src 'self'` already admits the address.

Every response's policy starts with:

- `sandbox allow-scripts allow-forms`: an opaque origin, whatever the frame element says. No
  parent page, storage or cookies; no popups, downloads or top navigation.
- `object-src 'none'`, `form-action 'none'`, `frame-ancestors 'self'`, `webrtc 'block'`.
- `treat-as-public-address`, so that Chromium's own private-network checks apply to the page.
- Inline script, `eval`, WebAssembly, and `data:`/`blob:` resources are allowed.

**Closed by default.** No source list names a network scheme (`default-src 'none'`), so nothing can
be requested (WebRTC is the exception, below). `frame-src`, `worker-src` and `base-uri` are `'none'`.

**With the internet**, when the registration says `network: true`: `https:` for scripts, styles,
images, fonts, media, frames, workers and requests, and `wss:` for sockets. No plain `http:` or
`ws:`.

The declaration is what a plugin says about its own previews, not a permission boundary against the
plugin: plugin code already runs in the app with more access than this frame has. It keeps a
document closed unless its plugin meant otherwise. `HtmlFrame` declares it when the plugin passes
`csp` domains, and the document's own policy then still limits it to those domains. Amble Design
passes it directly.

In the main process:

- **Address check.** Every request from an isolated frame, or a frame inside it, is cancelled
  unless it is `data:`, `blob:`, or (with the internet) `https:`/`wss:` to a name whose every
  address is public. Loopback, private, link-local, carrier-grade NAT, multicast, unique-local,
  IPv4-mapped and the other reserved ranges are refused, as are `localhost`, `.local`, `.internal`,
  `.home.arpa` and the networks of this computer's own interfaces. Redirects are checked hop by
  hop. This runs in the request handler, not only in the content policy, because this computer runs
  Amble's daemon.
- A navigation started by the frame is refused. No content policy can do this, and the app's
  policy admits `http:` and `https:` frames. With the internet, frames the page embeds may move
  about inside it, under the same address check.
- Only an app window's top frame can register or release a document. The window's preload does not
  run in subframes, so the framed page has no bridge at all.
- Documents are held in memory with per-document, total and count limits, and are freed when
  released or when the window reloads or closes.
- The existing permission handlers already refuse requests from subframes.

## Accepted limitation: WebRTC

Owner decision, 2026-12-15: accepted, and documented here and in the plugin-author guide.

- **What it allows.** A hostile preview can send small WebRTC packets (STUN datagrams) to any
  address it chooses, including this computer's local network, in the closed frame and in the
  internet-enabled frame. Measured by the smoke test on the three systems (CI run 49504323451):
  4 datagrams on Linux, 4 on macOS and 5 on Windows, closed or not. Nothing is received back by
  the page except what a server on that address sends in reply to a STUN request.
- **Why it was accepted.** Upstream Open CoDesign places no network restriction on its preview at
  all, so this is no weaker than upstream. Closing it needs either an app-wide WebRTC setting,
  which would break remote desktop and calls, or showing previews in a separate web view with its
  own setting.
- **What is still blocked.** Every other request type measured (fetch, XHR, images, scripts,
  styles, media, WebSocket, beacons, nested frames, workers) to this computer or its networks.
- **Wording rule (ADR-0005).** No description of the closed frame says "offline" or "no network".
  It says what is blocked (web, WebSocket and local-network requests) and that WebRTC is not.
- **Follow-up.** A fix is tracked in a separate change by another agent, stacked on this one.

## What cannot be blocked

The desktop smoke test (`desktop/e2e/isolated-frame-smoke.js`) measures these; read its result
rather than this file.

- **DNS rebinding, in a narrow window.** The check resolves a name with the same resolver the
  request then uses, so both normally see one cached answer. A server that changes its answer
  between the two can still get one request through. `treat-as-public-address` is a second layer
  whose effect in Electron the test does not isolate. No real rebinding server is tested: the test
  uses fixed public names that resolve to loopback.
- **WebRTC, with or without the internet** (accepted, above). `webrtc 'block'` is sent and Chromium does not enforce
  it: the smoke test's UDP listener on this computer's network address receives the frame's STUN
  datagrams. A hostile page can send small amounts of data to any address it chooses, local ones
  included, even in the closed frame. Closing it needs either an app-wide WebRTC setting, which
  would break remote desktop and calls, or showing previews in a separate web view that has its
  own setting.
- **Preconnect** raises no request for the check to refuse. The smoke test counts its connections
  and saw none on Linux; it does not assert that.
- **This network's public address.** A router that loops its own public address back to the local
  network cannot be told apart from any other public server.
- **A system proxy** resolves names itself, so the check sees this computer's answer, not the
  proxy's.
- **What a public server receives.** With the internet, a previewed document can send anything it
  contains, or is told, to any public server. So can upstream's.
- **Name lookups** happen for refused names, and **processor and memory use** is not limited.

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
7. WebRTC is asked to be blocked (see above). Upstream does not ask.
8. A document may be at most 32 MiB.
9. On a network that reaches the IPv4 internet only through DNS64, public names resolve to
   addresses the check refuses.
10. Amble Design's dev-server preview does not use this frame. For a server on another origin it is
    `allow-forms allow-scripts allow-same-origin`; upstream also has `allow-modals allow-popups`.

## Consequences

- Browsers and development builds are unchanged: they run `srcdoc`, under `HtmlFrame`'s own policy.
