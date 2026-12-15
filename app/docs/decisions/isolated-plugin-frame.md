# Isolated preview frame for plugins

Status: proposed, approved by the owner for a draft change on 2026-12-14.

## Context

The packaged desktop app serves its page with a content policy that admits no inline script except
a few fixed, hashed ones. A `srcdoc` or `blob:` frame inherits that policy, so a plugin cannot show
a document with scripts of its own: an HTML preview, a prototype, an interactive chart. `HtmlFrame`
is affected too. Adding hashes cannot help, because the scripts are the person's own.

## Decision

The desktop's protocol handler serves a registered document at
`paseo://app/isolated-frame/<random id>` under its own policy. The app's policy is unchanged; its
`frame-src 'self'` already admits the address.

The response's policy:

- `sandbox allow-scripts allow-forms`: an opaque origin, whatever the frame element says. No
  parent page, storage or cookies; no popups, downloads or top navigation.
- `default-src 'none'`, and no source list names a network scheme: no requests of any kind.
- Inline script, `eval`, WebAssembly, and `data:`/`blob:` resources are allowed.
- `frame-src 'none'`, `worker-src 'none'`, `object-src 'none'`, `base-uri 'none'`,
  `form-action 'none'`, `frame-ancestors 'self'`.

In the main process:

- A navigation started by the frame, or by a frame inside it, is refused. No content policy can do
  this, and the app's policy admits `http:` and `https:` frames.
- Only an app window's top frame can register or release a document. The window's preload does not
  run in subframes, so the framed page has no bridge at all.
- Documents are held in memory with per-document, total and count limits, and are freed when
  released or when the window reloads or closes.
- The existing permission handlers already refuse requests from subframes.

## What is not enforced

- **WebRTC.** `webrtc 'block'` is sent, but Chromium does not necessarily enforce it. A hostile page
  may be able to send STUN or TURN traffic, which carries a little data to a server it chooses. The
  desktop smoke test reports how many datagrams arrived; read its result rather than this file.
  Closing it would need an app-wide WebRTC setting, which would break remote desktop and calls.
- **Name lookups.** Prefetch is switched off by header, but lookups are not otherwise controlled.
- **Processor and memory use.** A page can busy-loop like any web page.

## Consequences

- No outbound network: web fonts, CDN scripts and remote images in a framed document do not load.
  `HtmlFrame`'s `csp` domains do not apply in the desktop app and are reported through `onError`.
- Browsers and development builds are unchanged: they run `srcdoc`, under `HtmlFrame`'s own policy.
- Opening a network to the frame is a separate decision.
