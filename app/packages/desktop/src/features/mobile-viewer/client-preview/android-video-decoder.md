# Android encoded native video decoder candidate

`android-video-decoder.ts` supplies a private, injectable WebCodecs runtime for the
trusted Electron RTC peer. It accepts the complete Annex-B access units produced by
the server's existing `startAndroidNativeVideoAccessUnits`, plus the daemon-admitted
opaque source ID and RTC session ID. It receives no emulator serial or authority to
choose a target. Its function has no external runtime references and can be embedded
in the authored peer page after TypeScript compilation using its `toString()`.

The RTC owner supplies `createDecoder` and `createChunk` using Chromium's
`VideoDecoder` and `EncodedVideoChunk`. It supplies `paint` to draw the decoded frame
onto the existing peer canvas, attach the existing capture track, and request a
frame. The paint callback must check the supplied `current()` guard before drawing
and after any awaited operation. A successful `submit` resolves only after the
decoded dimensions and timestamp match, paint completes, and the VideoFrame closes.
That result can acknowledge the exact source ID and submitted sequence to the main
process. Source close, peer close and revocation must call `close()` and detach the
canvas track through the existing RTC owner.

There is one pending decode/paint operation and no waiting queue. Input bytes are
copied, capped at 4 MiB and restricted to the admitted viewport and canvas pixel
budget. First frame, a sequence gap, discontinuity or configuration change requires
a keyframe. Replay, invalid metadata, decoded dimension changes, duplicate outputs
and decoder errors fail closed. Late frames are closed without painting; obsolete
decoder errors cannot close a replacement. A five-second timeout closes a decoder
which supplies no output. No per-frame flush is used, since that would require the
next submission to start again with a keyframe.

| Existing capability                                      | Owner after this candidate               | Evidence                                                                           |
| -------------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------- |
| Exact leased Android capture and live grant checks       | Existing server Android source           | Unchanged; runtime has no target selection                                         |
| Native RTC admission and source/sequence acknowledgement | Existing native media and RTC owners     | Integrated behind the disabled native video gate; focused exact-source tests pass  |
| PNG capture/input and recovery                           | Existing native channel                  | Unchanged; no existing files modified                                              |
| Canvas/WebRTC encoding                                   | Existing Electron peer canvas and sender | Peer-page command fixture passes; real Chromium/emulator qualification outstanding |

The focused tests cover bounded submission, byte snapshotting, source/session
substitution denial, viewport/bounds/configuration denial, decoded frame mismatch,
stale callbacks, cancellation while painting, timeout cleanup and serialized factory
execution. These are injected decoder tests, not installed emulator or browser
decode evidence. The AU-to-decoder-to-RTC command path is integrated; installed H264
profile support, static-screen AU boundary timing, rotation, reconnect, remote
pixels/input and live revocation remain acceptance work. Host-arrival timestamps
are not guest capture timestamps. Production native video remains disabled.
