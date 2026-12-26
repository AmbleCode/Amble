# Remote Desktop privacy curtain

Hide this computer's screen while a person controls it from another device. Anyone sitting near
the computer sees black displays; the person remoting in keeps seeing the real screen.

## What it does

- **macOS hosts only.** A Windows or Linux host never advertises the capability, so no control
  appears for it anywhere.
- **Off by default**, for every connection including relay sessions. The person turns it on per
  computer in Settings > Remote Desktop with the *Hide this computer's screen* switch. The switch
  is read and written only by the local owner at that computer, and appears only where the computer
  can hide its screen.
- **Session control.** While a session holds desktop control and the setting is on, the session
  menu offers *Hide this computer's screen* and *Show this computer's screen*.
- **Person only.** No agent tool, agent session or agent request path can engage it.
- **The local owner can always show the screen again** at the computer with Control, Option,
  Command and U. The viewer notices within a few seconds.
- **The cover lifts, never sticks.** It lifts when the session ends, access is revoked or control is
  withdrawn, the source screen is lost, the setting is switched off, the desktop app or its engine
  bridge goes away, or the daemon stops renewing it. The helper that holds the cover also lifts it
  when its input closes, on a quit signal, and macOS restores the displays if it crashes.

## Wire shape (all additive and optional)

| Piece | Where |
| --- | --- |
| `privacyCurtain: true` in the desktop availability | `protocol/src/whole-desktop.ts` |
| `stream.desktop.privacy-curtain.request` / `.response`, actions `engage`, `release`, `status` | same file, registered in `messages.ts` |
| `privacyCurtain: true` host capability | `protocol/src/remote-desktop.ts` |
| `stream.engine.privacy-curtain.request` / `.response` (daemon to host engine, no session) | `protocol/src/stream-engine.ts` |

Old hosts omit the capability, so an updated viewer shows nothing. Old viewers never send the
request. No existing field changes or is removed.

## Where the code is

- Authority and lifecycle: `server/src/features/remote-desktop/whole-desktop/service.ts`
  (`privacyCurtain`, renewal every 5 s, release in `retire`, `close` and `reconcilePrivacyCurtain`).
- Engine request plumbing: `server/src/features/remote-desktop/stream-relay/privacy-curtain-requests.ts`.
- Host controller with a 15 s lease: `desktop/src/features/remote-desktop/stream-relay/privacy-curtain.ts`.
- macOS helper: `.../stream-relay/privacy-curtain-macos.swift`, built by
  `desktop/scripts/build-native-privacy-curtain.cjs` and packaged as `native-privacy-curtain/amble-curtain`.
- Setting: `daemon.remoteDesktopPrivacyCurtain.enabled`, saved through the computer-use owner route
  `/api/computer-use/privacy-curtain`.
- Viewer: `app/src/features/remote-desktop/whole-desktop/privacy-curtain/`.

## Source and licence

The helper adapts the display blackout and emergency hotkey of Curtain
(https://github.com/acamarata/curtain, MIT). See
`desktop/src/features/remote-desktop/stream-relay/privacy-curtain-NOTICE.md`,
`legal/licenses/curtain-MIT.txt` and `legal/third-party-notices.txt`.

## Known limits

- **Local input is not blocked.** Someone at the keyboard can still type into the computer while
  its screen is hidden. Curtain's input filter relies on the physical-input source marker, which
  Amble's own input helper shares, so adopting it would block the remote person too.
- **Gamma-based blackout.** A display that ignores gamma (some DisplayLink adapters, some
  HDR modes) stays visible.
- The Mac App Store edition withholds native input and so never offers the curtain.

## UNVERIFIED on a real Mac

The Swift helper has been read and adapted but never compiled or run, and the build script has
only been exercised with fakes. Before shipping, on a Mac with Amble installed and the setting on:

1. `swiftc` builds `privacy-curtain-macos.swift` for arm64 and x86_64 without warnings that matter,
   and `codesign --verify --strict` passes on `amble-curtain`.
2. Start a session with control from a phone or another computer. Choose *Hide this computer's
   screen*: every physical display goes black within a second, the viewer still shows the real
   desktop, and the pointer, typing and clipboard still work.
3. Check a laptop with an external display, then unplug and replug the external display, and sleep
   and wake the Mac: all displays stay black.
4. Press Control, Option, Command and U at the Mac: displays return at once and the viewer menu
   shows the screen again within about five seconds. Confirm the key works without Accessibility.
5. End the session, revoke the paired device, and switch the setting off while covered: each shows
   the screen at once. Quit Amble and force-quit it with `kill -9`: the displays come back.
6. Confirm capture is unchanged under ScreenCaptureKit (the viewer is not black) on the oldest and
   newest macOS Amble supports, on Apple silicon and Intel.
7. Check fast user switching, the lock screen and a locked session with the cover up.
8. With the daemon killed while covered, confirm the screen shows within about 15 seconds.
