# Screen privacy curtain helper

## Source

Curtain, https://github.com/acamarata/curtain, commit
`0b2295fc15f5a0e3f2ad8ffd36684f8d7c4809a8`, licensed under the MIT License,
Copyright (c) 2026 Aric Camarata. The licence text is in
`legal/licenses/curtain-MIT.txt`.

## What was adapted

`privacy-curtain-macos.swift` adapts two files:

- `Sources/CurtainCore/HostBlackout.swift`: the way a display is darkened. The display's gamma
  table is set to black, which dims the monitor while screen capture, which reads the framebuffer
  before the gamma stage, is unchanged. macOS restores the gamma when the process exits or crashes.
- `Sources/CurtainCore/EmergencyHotkey.swift`: the Control, Option, Command and U key that lifts
  the cover at the machine, registered as a Carbon hotkey so it needs no Accessibility permission.

## What Amble changed

- No Screen Sharing detection, password box, input filter, settings or menu bar item.
- The helper covers every active display and only when asked: its parent process sends nothing
  but `release`, and the cover also lifts when the parent's input closes, on a quit signal, or
  when the hotkey is pressed. The helper refuses to cover when it cannot register the hotkey.
- Display changes and wake re-apply the blackout once a second and on the system notifications.

## Not adopted

Curtain also blocks physical keyboard and mouse input. Amble does not: its own input helper posts
events from the same HID system source as real hardware, so a filter based on that source would
also block the person controlling the computer. Local input is therefore not blocked while the
screen is hidden. Displays that are not darkened by gamma (for example some DisplayLink adapters)
stay visible.
