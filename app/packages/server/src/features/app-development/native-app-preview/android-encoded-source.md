# Android encoded source adapter candidate

`NativePreviewResolvedTarget.startEncodedVideo` is an optional internal source
interface. `NativeWorkspaceDriver.launch` retains it and the existing Expo wrapper
preserves it through its running-target spread. Android composes the existing
`startAndroidNativeVideoAccessUnits` using the exact leased emulator, resolved SDK
ADB executable, project working directory, environment and admitted viewport.
iOS supplies no implementation. The video channel returns `null` for an unsupported
target; PNG capture and scoped input keep their existing owners.

The local channel method resolves only its WeakMap-attached lease and passes that
lease's exact `NativeInteractionSession`. It checks live frame authority before
startup and before/after each awaited delivery. Delivery accepts bounded, increasing
H264 AU metadata for the admitted viewport. One source per attached lease and one
recorder per running Android target bound process pressure. Media cancellation,
session revocation and host stop cancel the source. Recorder completion is tracked
before startup resolves so host teardown waits before releasing its emulator.

| Retained behavior                              | Destination                                      | Verification                                                                                  |
| ---------------------------------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| PNG native capture and input                   | Existing channel methods                         | Existing channel and workspace-host tests; unsupported/cancelled-video PNG test               |
| Exact emulator ownership and command execution | Existing Android target, AU producer and runtime | Runtime fixture checks exact serial, SDK ADB, environment, cwd, viewport and session identity |
| Native grant/revocation                        | Attached interaction session                     | Pre/post delivery authorization and revocation tests                                          |
| Android process cleanup                        | Existing AU producer plus runtime stop barrier   | Existing source tests and runtime stop fixture                                                |
| Unsupported iOS encoded source                 | Optional method absent, channel returns null     | Unsupported source fixture; no desktop capture fallback                                       |

38 focused tests across seven files pass. Architecture and billing boundary checks
pass; the architecture command's legacy protocol build cannot find `tsc` because
the isolated worktree has no legacy root dependency install. Server typecheck is
blocked by linked dependency/protocol build drift and missing packages (including
native-video exports, `openai`, `node-pty`, and differing cache types); it reports no
errors in these adapter files. The dependency junction was reused for reading/running
tests; no install or shared compiled output was changed.

This is source composition, not installed Android or browser media evidence. No
emulator, native build or heavy packaging was run. Downstream media bridge/RTC
wiring, continuous/static encoder timing, remote pixels/input, rotation, reconnect
and live revocation acceptance remain required. The production video gate stays
disabled and host-arrival timestamps do not establish capture latency.
