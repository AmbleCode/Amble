// Amble macOS screen privacy curtain helper.
//
// Adapted from Curtain (https://github.com/acamarata/curtain), MIT License,
// Copyright (c) 2026 Aric Camarata. The display blackout (HostBlackout.swift) and the emergency
// hotkey (EmergencyHotkey.swift) are adapted; the licence text is in legal/licenses/curtain-MIT.txt and the
// notice is in privacy-curtain-NOTICE.md beside this file. What Amble changed: no Screen Sharing detection, no
// password box, no input filter and no settings. One session at a time drives this process over
// stdin and stdout, and the cover is tied to this process's lifetime.
//
// Protocol, one line each way:
//   stdout "covered"  every active display is blanked
//   stdout "denied"   no display could be blanked
//   stdout "lifted"   the person at the machine pressed Control+Option+Command+U
//   stdin  "release"  lift and exit; stdin closing does the same
//
// The cover is each display's gamma table set to black. A display's gamma is applied at the output
// stage, after the framebuffer that screen capture reads, so the monitor goes dark while a capture
// of the same display is unchanged. macOS ties gamma changes to the process: it restores them when
// this process exits or crashes, so a dead helper can never leave a monitor black. The 1 Hz refresh
// re-applies the blackout where macOS reset it (wake, display changes).
//
// NOT VERIFIED ON A MAC. This file has only been read, never compiled or run. See the manual checks
// in app/docs/remote-desktop-privacy-curtain.md before relying on it.
import Foundation
import AppKit
import CoreGraphics
import Carbon.HIToolbox

private let zeros = [CGGammaValue](repeating: 0, count: 256)

private func activeDisplays() -> [CGDirectDisplayID] {
  var count: UInt32 = 0
  guard CGGetActiveDisplayList(0, nil, &count) == .success, count > 0 else { return [] }
  var ids = [CGDirectDisplayID](repeating: 0, count: Int(count))
  guard CGGetActiveDisplayList(count, &ids, &count) == .success else { return [] }
  return Array(ids.prefix(Int(count)))
}

private func isBlack(_ display: CGDirectDisplayID) -> Bool {
  var red = [CGGammaValue](repeating: 1, count: 256)
  var green = red
  var blue = red
  var count: UInt32 = 0
  guard CGGetDisplayTransferByTable(display, 256, &red, &green, &blue, &count) == .success, count > 0
  else { return false }
  let last = Int(count) - 1
  return red[last] <= 0.001 && green[last] <= 0.001 && blue[last] <= 0.001
}

private func say(_ line: String) {
  FileHandle.standardOutput.write(Data((line + "\n").utf8))
}

/// Blanks every active display and keeps it blank. Displays that appear later are blanked too.
final class Blackout {
  private var active = false

  /// Returns true when at least one display is now black.
  func start() -> Bool {
    active = true
    return refresh()
  }

  @discardableResult
  func refresh() -> Bool {
    guard active else { return false }
    var any = false
    for id in activeDisplays() {
      if !isBlack(id) { CGSetDisplayTransferByTable(id, 256, zeros, zeros, zeros) }
      if isBlack(id) { any = true }
    }
    return any
  }

  func restore() {
    active = false
    CGDisplayRestoreColorSyncSettings()
  }
}

let blackout = Blackout()
var finished = false

/// Lifts the cover once and ends the process. Everything that ends the cover comes through here.
func lift(announce: Bool) -> Never {
  if !finished {
    finished = true
    blackout.restore()
    if announce { say("lifted") }
  }
  exit(0)
}

// Emergency unlock: Control+Option+Command+U. A Carbon hotkey needs no Accessibility permission, so
// it works even when nothing else about the machine is usable.
private func emergencyHandler(
  _ next: EventHandlerCallRef?, _ event: EventRef?, _ data: UnsafeMutableRawPointer?
) -> OSStatus {
  DispatchQueue.main.async { lift(announce: true) }
  return noErr
}

func registerEmergencyHotkey() -> Bool {
  var eventType = EventTypeSpec(
    eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
  var handlerRef: EventHandlerRef?
  guard
    InstallEventHandler(
      GetApplicationEventTarget(), emergencyHandler, 1, &eventType, nil, &handlerRef) == noErr
  else { return false }
  var hotKeyRef: EventHotKeyRef?
  let id = EventHotKeyID(signature: 0x414D_424C, id: 1)  // 'AMBL'
  return RegisterEventHotKey(
    32, UInt32(controlKey | optionKey | cmdKey), id, GetApplicationEventTarget(), 0, &hotKeyRef)
    == noErr
}

// Quit signals restore the screen before leaving; a crash is restored by macOS itself.
// The sources must outlive the loop, or the signals would no longer be caught.
var signalSources: [DispatchSourceSignal] = []
for signalNumber in [SIGTERM, SIGINT, SIGHUP] {
  signal(signalNumber, SIG_IGN)
  let source = DispatchSource.makeSignalSource(signal: signalNumber, queue: .main)
  source.setEventHandler { lift(announce: false) }
  source.resume()
  signalSources.append(source)
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)

// A cover that cannot be lifted at the machine must never go up: without the hotkey, refuse.
guard registerEmergencyHotkey() else {
  say("denied")
  exit(0)
}

guard blackout.start() else {
  say("denied")
  exit(0)
}
say("covered")

// macOS resets gamma on wake and on display changes; keep the blackout applied.
let refreshTimer = Timer(timeInterval: 1.0, repeats: true) { _ in blackout.refresh() }
RunLoop.main.add(refreshTimer, forMode: .common)
for name in [NSWorkspace.screensDidWakeNotification, NSWorkspace.didWakeNotification] {
  NSWorkspace.shared.notificationCenter.addObserver(forName: name, object: nil, queue: .main) {
    _ in
    blackout.refresh()
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) { blackout.refresh() }
  }
}
NotificationCenter.default.addObserver(
  forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main
) { _ in blackout.refresh() }

// The daemon-side owner drives this over stdin. Closing stdin (the host quit or crashed) lifts it.
DispatchQueue.global().async {
  while let line = readLine() {
    if line.trimmingCharacters(in: .whitespaces) == "release" { break }
  }
  DispatchQueue.main.async { lift(announce: false) }
}

app.run()
