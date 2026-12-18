# Remote iOS Simulator workflow

The authenticated native preview path is the product surface for driving an app
running in an iOS Simulator on a Mac host. It composes with the existing paired
host, workspace build/launch owner, target lease and preview grants; it adds no
HTTP route, tunnel, helper daemon or release artifact.

The dev-only Metro `/.sim` service in [development.md](development.md) is
separate. It remains useful on the Mac and is not the authorization boundary for
remote control.

## What the workflow guarantees

| Area                  | Behaviour                                                                                                                                                                                                                                                                                                         |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tap and drag          | The browser and phone responder stream touch `down`, `move` and `up`. The host derives a tap, drag/swipe or press-and-hold from the exact start, end and elapsed time.                                                                                                                                            |
| Long press            | A still press held for at least 500 ms becomes a bounded press-and-hold; no duration can exceed 30 seconds.                                                                                                                                                                                                       |
| Pointer cleanup       | Blur, visibility loss, pointer capture loss/cancel, rotation, a new press, panel teardown and input failure all end an already-started touch. The host discards a held gesture when its viewer session ends.                                                                                                      |
| Unicode text          | Text accepts ASCII, combining marks, CJK and emoji byte-for-byte. The input envelope remains capped at 16 KiB, text to 4096 UTF-16 units and 12 KiB UTF-8, and lone surrogates are refused before dispatch.                                                                                                       |
| Rotation              | Orientation comes from the host reply; the viewer maps pointer events against the displayed frame dimensions and remaps them after rotation. A held press is released on the old grid before an orientation action.                                                                                               |
| Same-app reconnect    | Every viewer reconnects with a fresh admission, session, grant and binding. If a disconnected viewer's pending action retired the XCTest helper, the host re-prepares the helper for the same leased simulator and bundle without relaunching or rebuilding the app. PNG capture restarts at the first new frame. |
| H.264 where supported | Encoded video remains opt-in. A new viewer or discontinuity consumes and acknowledges deltas until the first fresh keyframe, then decodes; it never replays a stale keyframe or paints across a gap. No encoded source is advertised for iOS in this change, so iOS uses PNG.                                     |
| PNG fallback          | Capture and input own separate requests. Media failure, an unsupported decoder, a missing keyframe or a stalled video removes only the video track; PNG capture resumes without restarting the app or dropping input authority.                                                                                   |
| Diagnostics           | Viewer status uses fixed codes from the existing allowlist. Input and helper details stay host-local; the viewer never displays raw helper output, app logs, paths or credentials. Reconnect is offered for transient interruption, not for revocation, expiry or access denial.                                  |

## Implementation ownership

- Input streaming and pointer cleanup: `packages/app/src/features/mobile-viewer/client-preview/native-input-target.ts` and `simulator-view.tsx`.
- Text limits: `packages/protocol/src/native-preview.ts` and `native-input-dispatch.ts`.
- Host gesture completion, helper replacement and same-app helper restoration:
  `packages/server/src/features/app-development/native-app-preview/xctest-input.ts`,
  `xctest-helper.ts` and `ios-runtime.ts`.
- Fresh-keyframe media admission:
  `packages/desktop/src/features/mobile-viewer/client-preview/android-video-decoder.ts`
  and `rtc-engine.ts`.
- Authority remains in `client-preview/host.ts` and
  `native-app-preview/channel.ts`: every open, frame, input and media session is
  checked against the current lease, grant and binding.

### Host capability limits

The XCTest helper uses only Apple's public UI-testing API. That API exposes a
completed press/drag operation, not incremental pointer moves with the finger
still down. The streamed pointer path is therefore ready for a lower-level HID
driver, while the shipped XCTest helper applies the drag when the gesture ends.
A future live-drag backend must keep the same per-frame authority checks and
synthesize an `up` for every held pointer on transfer, disconnect or revocation.

Unicode reaches the app through `typeText` after focus is verified. Real-host
acceptance still needs English and non-English keyboard layouts, emoji, IME
composition, hardware-keyboard settings and long mixed text on the supported
Xcode versions. No real Mac is available in the unit-test environment used for
this change.

## Upstream references

These repositories were read to evaluate patterns; no upstream source files are
vendored by this workflow. If code is later copied from either project, preserve
the corresponding license and copyright notice in the repository's legal
notices.

### EvanBacon/serve-sim

- Pinned commit: `c16223a3e522710310f1ce26d8288d505b920511` (package `0.1.51`).
- License: Apache-2.0 (`LICENSE` and `packages/serve-sim/package.json`).
- Reference files:
  - `packages/serve-sim/Sources/SimNative/H264Encoder.swift`: VideoToolbox encoder lifecycle, bitrate limits and restart on dimension change. Its pooled framebuffer copy depends on simulator surface internals and is not imported.
  - `packages/serve-sim/Sources/SimNativeSupport/FramebufferSurfaceSelector.swift`: active-display selection for that capture path; not used.
  - `packages/serve-sim/src/pasteboard.ts`: stages Unicode text through `devicectl` and verifies exact readback before an HID paste chord. The XCTest path does not need this host clipboard staging; adopting it later would require clipboard privacy and cleanup rules.
  - `packages/serve-sim/src/remote-actions.ts` and `ax-settle.ts`: bounded screenshot/deep-link validation and settle timing. No route or endpoint was added.
- Amble already pins `serve-sim` `0.1.40` as a dev dependency for the Mac-only `/.sim` service; this change does not upgrade it.

### plu/sim-remote

- Pinned commit: `a6267f0c215b507ec2558ad4b0708393fa8e2190`.
- License: MIT, Copyright (c) 2026 Johannes Plunien (`LICENSE`).
- Reference files:
  - `src/server/session/hub.ts` and `arbiter.ts`: one media/HID stream per simulator, SPS/PPS to new viewers, waiting for a fresh keyframe, and releasing a pressed pointer when control transfers or a viewer leaves.
  - `src/client/gestures.ts` and `src/shared/coords.ts`: continuous pointer streaming, clamped coordinate mapping and why pinch must be batched because idb's HID touch carries no finger identifier.
  - `src/server/companion/supervisor.ts` and `src/server/idb/client.ts`: per-simulator `idb_companion` process with a private Unix-domain gRPC socket and client-streaming HID.

#### `idb_companion` decision

`idb_companion` is the only inspected path that would provide true incremental
HID drags and canned pinch without a foreground Simulator window. It is not
adopted in this change:

- It requires a separately installed companion binary (macOS 15+, Xcode 26+ in
  the upstream README) and gRPC/protobuf client dependencies plus protocol
  definitions that Amble does not ship.
- Its HID touch has no finger identifier, so multi-touch pinch must be
  accumulated and emitted once rather than streamed; this cannot be advertised
  as general two-finger control.
- Spawning a host helper from PATH is a new process and provisioning boundary.
  Adopting it requires an owner-approved host capability, exact binary pinning,
  target-lease cleanup and qualification on a real Mac.
- No authorized Mac or `idb_companion` installation was available for
  verification here. Shipping an unqualified helper launch would weaken the
  existing fail-closed input path.

The streamed touch protocol and server gesture consumer are compatible with a
future idb-backed backend. That backend must replace the drag completion step,
not bypass the existing authenticated channel or target lease.
