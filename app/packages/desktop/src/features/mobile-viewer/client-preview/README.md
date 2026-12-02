# Private preview adapters

Visible Electron private-preview websites use `website-permissions/index.ts` for
native camera, microphone and notification consent, scoped to the exact requesting
frame and embedding page. Approval and denial last for that document; navigation
and closure reset them. Lease failure/revocation closes the guest to end media
while retaining the specific denial state for the UI. These are the viewing
computer's devices, not the host's. Hidden `rendered-browser.ts` sources retain
their existing explicit media denial. See the
[desktop security record](../../../../../../docs/security/security-fixes-desktop-2026-10-03.md).

Chromium advertises `SpeechRecognition`/`webkitSpeechRecognition` in Electron, but
Electron ships no hosted recognition service. The browser-keyboard guest preload
removes both constructors before page scripts run. Apps that feature-detect speech
recognition then use their `getUserMedia`/`MediaRecorder` fallback, which captures
the viewing computer's microphone after the existing consent prompt instead of
failing inside a recognition service that cannot answer.

App error overlays and other Copy buttons use the same permission owner's
sanitized clipboard-write support on the viewing computer. Clipboard reads
remain denied. See the [copy regression record](../../../../../../docs/implementation/preview-error-copy-20261006.md).

`index.ts` owns Electron IPC composition; `browser.ts` is the Node-only public entry
used by the plain localhost Metro development server. Both select local IPC only when
the process-selected host's actual IPC offer matches the requested host ID and key;
other hosts use the existing encrypted relay. Host-side project grants, leases, target binding,
expiry and revocation remain authoritative.

`local-simulator.ts` resolves the selected running daemon for the native Electron
viewer. It pins the host ID, public key, OS IPC path and daemon process generation.
`local-channel.ts` opens `/api/native-preview/local-owner` only on that IPC path;
the server rejects TCP and browser Origin requests. Local owner admission permits
only the exact running project/workspace/native target and app script instance.
It carries no agent, filesystem, web preview or desktop-capture operations. The
existing remote paired native channel continues to require its explicit target
grant. Replacing the daemon or stopping the app retires the local viewer.

`rtc-host-ipc.ts` binds rendered-browser replies and RTC callbacks to the initiating
Electron renderer and its lifecycle epoch. Navigation, destruction or replacement
retires pending opens, frames and input; their late success/failure cannot reach a
replacement renderer. Open and operation helpers share the same bounded session
maps and disposal owner. Repeating Start for the current owner is idempotent.

The rendered browser's internal `rendered-keyboard.ts` translates the existing
authorized key events to Chromium editing codes, Enter text and per-viewer
modifier state. Backspace/Enter previously emitted DOM key names without their
editing defaults. The renderer now focuses its input from a preview click/tap;
there is no Keyboard toolbar button. No protocol, grant or OS-input change is
introduced. Run `node --experimental-strip-types
packages/desktop/e2e/rendered-preview-keyboard.e2e.mjs` from `app/` for real
Chromium editing, Shift selection, Tab and form-submit checks. This checks the
host translation, not an installed Electron or physical-phone session.

Same-machine preview remains Free. Relayed preview requires a current host Pro lease;
the request cannot claim to be local or supply its own tier. Local lease identities are
transport-bound and cannot be reused over relay. The Node gateway must use the intended
host profile in its process environment. A browser-supplied offer cannot select an IPC path.

The browser adapter accepts control POSTs only from the exact localhost development
origin, with a custom header, loopback peer and bounded body. It receives the browser's
saved paired credential rather than inheriting desktop owner authority. Credentials are
held only in the local gateway's memory for the viewing lease; app content never receives
them. Eight concurrent viewers and 32 streams per viewer are allowed.

Each lease has a random 192-bit localhost hostname on a separate loopback listener.
Exact Host and Origin checks protect delivery; the hostname is a scoped viewing capability.
The separate origin isolates app storage and scripts from Amble and other viewers. Responses
disable caching/referrers and restrict framing to the owning UI. Service workers are disabled
to prevent content surviving the lease. The iframe cannot navigate the parent. HTTP bodies
and WebSocket upgrades stream through the existing authenticated target transport.

Close, revoked/expired leases, failed status checks, server shutdown and abandoned controls
dispose sockets and streams. Paid denial is retained in terminal viewer state until the
owning UI closes it or its heartbeat expires, including when stream teardown precedes
the status response. UI heartbeats expire after 90 seconds; host expiry is checked
each second. The host independently revokes active streams immediately.

Document requests own load readiness. A failed or cancelled app API/resource request
returns its HTTP failure without closing an otherwise authorized viewer; the app can
display its own error and retry. An app socket refusal leaves the independent lease
check running, so host-confirmed app stops retain `PREVIEW_APP_STOPPED` instead of
becoming transport errors. Lease/status denial still terminates every stream.
See the [status-screen regression record](../../../../../../docs/implementation/preview-status-20261002.md).

Build this desktop package before running plain `expo start --web --localhost` so the
Metro adapter can import its compiled public Node entry. This enables owner/developer
Studio on `http://localhost:<port>`. Static hosted web deployments, browser app-only
invitation enrollment and iOS viewing are not supplied by this localhost adapter.

`node scripts/verify-browser-preview.mjs` from the repository root exercises the adapter
in Chromium with an isolated transport fixture: HTML interaction, API requests, WebSocket
traffic, separate origins, owner storage/control denial, Host checks and revocation.

## Admitted rendered video candidate

`rendered-browser.ts` now exposes bounded full-frame offscreen paint subscriptions
at 30 Hz. `rtc-engine.ts` pre-negotiates an empty send-only video transceiver;
`bindVideo(sessionId, browser)` attaches its canvas capture track only after the
host's exact lease/session admission. One pending raw frame and one latest frame
bound IPC pressure; a missing paint acknowledgement retires the peer after five
seconds. `unbindVideo(browser)` detaches the track before a rendered lease closes.
The untrusted app retains its sandbox and isolated, nonpersistent origin. No
screen capture API, desktop source or system input enters this peer.

The browser uses a received video MediaStream with muted inline playback. It
retains JPEG polling until video actually plays, then pauses image capture, and
resumes it after track loss, stopped tracks or video failure. A two-second
sender heartbeat and bounded browser frame-progress check also recover a
stalled track after playback began. A first frame timeout uses the same JPEG
recovery. Scoped, serialized input keeps its existing owner.

This sender/receiver candidate requires the daemon-issued video binding and a
new-peer feature gate. Existing hosts and non-RTC relay routes retain JPEG. Unit
and Chromium canvas-track checks establish source behavior; installed host,
physical device, off-network transport and latency acceptance remain required.

## Experimental native media sender

`preview.native.engine.*` messages enter through the same trusted local-owner IPC
and renderer epoch checks. `bindNativeVideo` requires a peer created with a native
binding; a web session cannot accept native pixels. The daemon supplies the opaque
source ID and exact viewport. Each `nativeVideoFrame` validates source, increasing
sequence, bounded PNG bytes and decoded dimensions before converting a full bitmap.
One pending frame awaits its exact source/sequence paint acknowledgement. Source
closure cancels pending work and detaches the media track; late replies cannot reach
a replacement renderer. Portrait dimensions fit the existing overall pixel budget.

The independent native session/grant owner admits capture. This adapter never
receives a client serial, chooses a simulator window, or grants system input.
The source pump's ten-frame-per-second rate and native revocation remain host-owned.
Android can instead send exact-source H.264 access units through the trusted local
engine; the authored peer decodes them with WebCodecs and paints the same canvas
track. One unit awaits an exact source/sequence paint ACK, and a decoder loss
returns the browser to its separately owned PNG viewer. Source-level fixtures
cover command dispatch and bounded decoder behavior. Native capability
advertisement remains disabled pending real emulator, paired-browser, TURN,
revocation and latency acceptance. iOS still uses the PNG source.
Encoded admission accepts common 1080×2400 Android viewports within a
four-million-pixel source cap. The peer scales the outgoing canvas to at most
2,073,600 pixels with no side above 1920, while keeping the source viewport for exact frame and input
binding. A bounded API 36 recording decoded in Chromium; paired delivery and
latency still need qualification.

## Large remote bundle delivery (October 11 source correction)

Desktop streams negotiate the existing credit-v1 window and retain a bounded
legacy fallback on the same route/credential/lease/target. The internal
credit-stream adapter returns credit as the raw HTTP consumer reads bytes,
retaining downstream HTTP backpressure and all frame/window/denial limits.
This prevents a slow reader from truncating a large app bundle. A random
127.0.0.1 port is the viewing computer's private gateway, not a host service URL.
The host EOF correction and installed-client limits are recorded in
[the fix record](../../../../../../docs/implementation/remote-preview-bundle-20261011.md).

### Flowing-consumer correction (October 11 final source integration)

Node can deliver a pushed Buffer directly to a flowing consumer without calling
the public read method. The adapter now returns credit after ordinary data-event
dispatch, covering explicit reads and continuous HTTP consumers without adding a
listener that drains a paused reader. The 256 KiB window, 64 KiB frame, legacy
fallback, authorization, revocation and disposal owners are unchanged.

An inert source witness reproduces the previous flowing stall at 256 KiB; the
correction completes three windows in both consumer modes. Seventy-two selected
stream, HTTP, denial and cleanup cases, Desktop types and configured style pass
at the final receiving bytes. Independent source review is accepted. Current
installed Windows/laptop delivery, full app rendering, interaction, reconnect and
performance remain separate gates. See the dated remote-bundle record and ledger.
