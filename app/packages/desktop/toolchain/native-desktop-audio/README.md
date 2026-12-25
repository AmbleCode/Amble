# Bundled macOS system audio

`source/amble-audio.swift` captures the selected display's system audio with
ScreenCaptureKit. It registers only `.audio`, never screen or microphone output.
The Electron capture feature owns authorization, process lifetime, framing and
WebRTC delivery. macOS owns recording consent; screen preflight is not proof that
audio can start. The runtime does not store PCM or print raw OS errors.

The helper takes one positive decimal CGDirectDisplayID. It emits fixed stderr
status tokens and stdout packets consisting of a four-byte little-endian payload
length followed by interleaved stereo Float32 LE PCM at 48 kHz. A payload is at
most 38,400 bytes and contains whole stereo frames. Native conversion reads
validated mono, planar or interleaved buffers, bounds each sample batch to 4,800
frames, and uses distinct left/right channels. The main bridge additionally
rejects non-finite samples and waits for actual PCM before advertising audio.

Run from the repository root on a Mac with Xcode selected:

```sh
node -e 'require("./app/packages/desktop/scripts/build-native-desktop-audio.cjs").buildNativeDesktopAudio("universal")'
node -e 'require("./app/packages/desktop/scripts/build-native-desktop-audio.cjs").buildNativeDesktopAudioConversionTests("/tmp/amble-audio-conversion-test")'
/tmp/amble-audio-conversion-test
node app/packages/desktop/toolchain/native-desktop-audio/amble-audio-contract.node-test.mjs
```

The contract script explicitly captures the main display (`1`) briefly with
existing OS consent; its counters describe packet geometry, not audible content.
For another display, update/use the selected display for native qualification.
No PCM is persisted. The pure conversion executable is a test output and is not
copied into the installed application. The Mac packaging hook builds the runtime
for the requested arm64, x64 or universal target with a macOS 13 deployment floor,
checks its ad-hoc signature, and leaves release-identity signing/notarization to
the release producer. `extraResources.filter` admits only `amble-audio`.

For local native media qualification, compile the desktop through its existing
TypeScript build, then use an installed Electron binary to run:

```sh
AMBLE_AUDIO_TEST_DISPLAY_ID=1 app/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron app/packages/desktop/toolchain/native-desktop-audio/electron-loopback-check.cjs
```

The authored-page test uses an isolated temporary profile, exact display binding,
the real capture factory and helper, the real bounded PCM/ACK path and an actual
WebRTC receiver. It requires positive audio RTP bytes, one audio and one video
track, decoded video and real PCM acknowledgements, then kills the helper to
require capture retirement. It neither starts a daemon nor injects OS input. Its
viewer is muted, so it does not prove audible output on client speakers.

See the [dated source/native record](../../../../../docs/releases/history/2026-09-29-desktop-system-audio.md)
for what passed and the separate installed, cross-version and paired-device gates.
