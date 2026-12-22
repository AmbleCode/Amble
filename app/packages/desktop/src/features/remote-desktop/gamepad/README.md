# Remote desktop gamepad passthrough (ADR-0450 tier 1, Windows host)

Passes a controller on the viewing device to a virtual Xbox 360 pad on a Windows host.
**Built and tested with fakes only. Nothing here has been run against real hardware or a
real ViGEmBus driver.** Do not describe it as working until someone has done that.

Inert until present, like elevated input: a host without the driver shows no trace of it,
and its input path is unchanged.

## What is wired

- Protocol, `packages/protocol/src/desktop-gamepad-channel.ts`: messages on the existing
  direct input channel (`amble-input-v1`), all with a `type` starting `gamepad-`.
  Viewer to host: `gamepad-probe`, `gamepad-connect`, `gamepad-state`, `gamepad-disconnect`.
  Host to viewer: `gamepad-support`, `gamepad-rumble`, `gamepad-released`.
  Strict schemas: slot 0..15 (the host uses at most 4), 16 button bits (the Xbox 360 report
  layout), triggers 0..255, sticks -32768..32767, rumble motors 0..255. A state message is
  a whole-pad snapshot, so a lost or dropped one is repaired by the next, and release is
  all zeros. Older hosts drop these messages (their input schema rejects them); older
  viewers ignore the host's.
- Capture window and engine: the messages share the channel's page check, enabled gate and
  1000-per-second limit (`electron-capture-window.ts`), reach the engine through
  `onGamepad`, and are answered through `sendGamepad`.
- Host link, `host-link.ts`: up to four virtual pads host-wide, mapped from
  `(session, slot)`. Control authority (control grant, device not revoked, daemon lease
  inside one second, local lock check) is asked for **every** state message, again when a
  coalesced state is about to apply, and for connect and probe. A lapse sends every pad of
  the session neutral; a withdrawal, session end, peer loss or `gamepad-disconnect` sends
  neutral then unplugs. Updates per pad are limited to one per 4 ms; faster input keeps
  only the latest snapshot.
- Injector, `vigem-injector.ts` and `vigem-helper-script.ts`: a Windows PowerShell helper
  (compiled C#, P/Invoke to ViGEmClient) behind the narrow `GamepadInjector` interface.
  `available()` is true only when `AMBLE_VIGEM_CLIENT_DLL` names an existing DLL and the
  helper's `vigem_connect` reaches the driver (answer cached 30 s yes / 10 s no).
- Viewer, `app/.../remote-app/gamepad-controller.ts`: polls `navigator.getGamepads()` every
  8 ms, standard mapping only (no remap table), raw values (no deadzone), first four
  pads, hot-plug and hot-unplug, repeats an unchanged state every 500 ms so a host that went
  neutral recovers. It probes the host first and sends nothing else until the host answers.
  Rumble from the host plays through `vibrationActuator` (dual-rumble, capped at 5 s).
- Settings: one item, "Game controllers" (all ten locales), in the viewer's menu, shown only
  after the host answered the probe and only for a control session. Default off. Nothing is
  sent while the viewer is unfocused, hidden, view-only or ended; leaving that state
  disconnects every pad, which releases every button on the host.

## What needs the driver

1. ViGEmBus installed on the host (BSD-3-Clause, archived upstream, and the installer needs
   administrator rights).
2. A dynamic `ViGEmClient.dll` built from the MIT ViGEmClient source, path in
   `AMBLE_VIGEM_CLIENT_DLL`. Amble does not bundle either; the installer and packaging are
   untouched. Upstream builds a static library by default, so the DLL build is on you.

## What is unproven or not built

- Not run against the real driver or any real pad. The C# helper compiles under Windows
  PowerShell 5.1 and reports `unavailable dll` when the DLL is missing (checked by hand);
  the P/Invoke signatures, calling conventions, the `XUSB_REPORT` layout and the rumble
  callback were written from the public API and are unverified.
- Plugging a pad is optimistic: the helper does not confirm per pad, so a failed
  `vigem_target_add` shows as a pad that never reacts, not as `gamepad-released`.
- Rumble is built end to end with fakes but unproven; the Gamepad API's
  `vibrationActuator` is Chromium-only. Trigger rumble, motion, touchpad, LEDs, battery and
  controller types other than Xbox 360 are not built.
- Phone viewers (WebView page) carry no gamepad messages: not built there.
- Non-standard pads (no browser "standard" mapping) are ignored; no SDL database is used.
- Pads are plugged per viewing session. Two viewers share the four slots first come first
  served.
- No driver detection UI or install help; absent means invisible.

## Tests

`packages/protocol/src/desktop-gamepad-channel.test.ts`, this folder's `*.test.ts`
(`gamepad.integration.test.ts` runs the real viewer controller into the real host link with
a fake injector and a fake Gamepad API: connect, press/release, hot-unplug, view-only,
lease loss, flood, old host, no driver), `stream-relay/engine-gamepad.test.ts`,
`stream-relay/direct-input-channel.test.ts`, and `app/.../remote-app/gamepad-controller.test.ts`.

Licences and sources: see `NOTICE.md`.
