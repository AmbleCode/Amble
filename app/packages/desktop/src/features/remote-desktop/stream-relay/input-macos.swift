// Amble-owned macOS whole-desktop input helper. Uses public Quartz and Accessibility APIs.
import Foundation
import ApplicationServices
import Darwin

// Every mutable value below is guarded by `stateLock`. The focus poller runs on
// its own queue while stdin is read on this thread, so each command runs as one
// critical section and the poller runs inside the same lock. That is what keeps
// a focus-loss release from interleaving with a bind or a press.
let stateLock = NSRecursiveLock()

struct ScreenRect { let x: Double; let y: Double; let width: Double; let height: Double }
// Physical key code -> sessions holding it, and button -> sessions. OS input is
// global, so a release goes out only when the last owner lets go; otherwise one
// session's unbind would lift a key or button another session still holds.
var heldKeys: [Int: Set<String>] = [:]
var heldButtons: [String: Set<String>] = [:]
var lastPoints: [String: CGPoint] = [:]
// Quartz does not count clicks for posted events. Without a click state on each
// event, two quick presses reach macOS apps as two single clicks.
var clickCounts: [String: Int64] = [:]
var lastPress: (button: String, point: CGPoint, at: TimeInterval)?
var screens: [String: ScreenRect] = [:]
let source = CGEventSource(stateID: .hidSystemState)

func locked<T>(_ body: () -> T) -> T {
  stateLock.lock()
  defer { stateLock.unlock() }
  return body()
}

let keys: [String: CGKeyCode] = [
  "Enter": 36, "Tab": 48, "Escape": 53, "Backspace": 51, "Delete": 117,
  "Space": 49, "ArrowUp": 126, "ArrowDown": 125, "ArrowLeft": 123,
  "ArrowRight": 124, "Shift": 56, "Control": 59, "Alt": 58, "Meta": 55,
  "Home": 115, "End": 119, "PageUp": 116, "PageDown": 121, "Insert": 114,
  "CapsLock": 57, "ContextMenu": 110,
  "NumpadAdd": 69, "NumpadSubtract": 78, "NumpadMultiply": 67,
  "NumpadDivide": 75, "NumpadDecimal": 65, "NumpadEnter": 76,
  "F1": 122, "F2": 120, "F3": 99, "F4": 118, "F5": 96, "F6": 97, "F7": 98,
  "F8": 100, "F9": 101, "F10": 109, "F11": 103, "F12": 111,
  " ": 49,
]
// Physical `KeyboardEvent.code` positions, as CGEvent virtual key codes from the
// Carbon HIToolbox `kVK_ANSI_*` constants. The keypad digits are 0x52-0x59 with
// 0x5B and 0x5C for 8 and 9; the keypad operators keep their own values
// (KeypadDecimal 0x41, KeypadMultiply 0x43), so a digit and an operator are
// different keys here. A position Apple does not define is absent, so the code
// falls through to the key-name table rather than being guessed at.
let codes: [String: CGKeyCode] = [
  "KeyA": 0, "KeyB": 11, "KeyC": 8, "KeyD": 2, "KeyE": 14, "KeyF": 3, "KeyG": 5,
  "KeyH": 4, "KeyI": 34, "KeyJ": 38, "KeyK": 40, "KeyL": 37, "KeyM": 46,
  "KeyN": 45, "KeyO": 31, "KeyP": 35, "KeyQ": 12, "KeyR": 15, "KeyS": 1,
  "KeyT": 17, "KeyU": 32, "KeyV": 9, "KeyW": 13, "KeyX": 7, "KeyY": 16, "KeyZ": 6,
  "Digit0": 29, "Digit1": 18, "Digit2": 19, "Digit3": 20, "Digit4": 21,
  "Digit5": 23, "Digit6": 22, "Digit7": 26, "Digit8": 28, "Digit9": 25,
  "Numpad0": 82, "Numpad1": 83, "Numpad2": 84, "Numpad3": 85, "Numpad4": 86,
  "Numpad5": 87, "Numpad6": 88, "Numpad7": 89, "Numpad8": 91, "Numpad9": 92,
  "ShiftLeft": 56, "ShiftRight": 60, "ControlLeft": 59, "ControlRight": 62,
  "AltLeft": 58, "AltRight": 61, "MetaLeft": 55, "MetaRight": 54,
  "CapsLock": 57, "Space": 49, "Tab": 48, "Enter": 36, "NumpadEnter": 76,
  "Escape": 53, "Backspace": 51, "Delete": 117, "Home": 115, "End": 119,
  "PageUp": 116, "PageDown": 121, "Insert": 114, "ContextMenu": 110,
  "ArrowUp": 126, "ArrowDown": 125, "ArrowLeft": 123, "ArrowRight": 124,
  "F1": 122, "F2": 120, "F3": 99, "F4": 118, "F5": 96, "F6": 97, "F7": 98,
  "F8": 100, "F9": 101, "F10": 109, "F11": 103, "F12": 111,
  "NumpadAdd": 69, "NumpadSubtract": 78, "NumpadMultiply": 67,
  "NumpadDivide": 75, "NumpadDecimal": 65,
  // Punctuation: `kVK_ANSI_*`, and `kVK_ISO_Section` for IntlBackslash.
  "Period": 47, "Slash": 44, "Comma": 43, "Semicolon": 41, "Quote": 39,
  "BracketLeft": 33, "BracketRight": 30, "Backslash": 42, "Minus": 27,
  "Equal": 24, "Backquote": 50, "IntlBackslash": 10,
]
// US-layout physical positions used by games that poll key state.
let gameKeys: [Character: CGKeyCode] = [
  "a": 0, "b": 11, "c": 8, "d": 2, "e": 14, "f": 3, "g": 5,
  "h": 4, "i": 34, "j": 38, "k": 40, "l": 37, "m": 46,
  "n": 45, "o": 31, "p": 35, "q": 12, "r": 15, "s": 1,
  "t": 17, "u": 32, "v": 9, "w": 13, "x": 7, "y": 16, "z": 6,
  "0": 29, "1": 18, "2": 19, "3": 20, "4": 21,
  "5": 23, "6": 22, "7": 26, "8": 28, "9": 25,
]
// The US-layout key for each symbol, shifted ones included, for a sender that
// reports only the character. The character itself is attached to the event.
let symbolKeys: [Character: CGKeyCode] = [
  ".": 47, ">": 47, "/": 44, "?": 44, ",": 43, "<": 43, ";": 41, ":": 41,
  "'": 39, "\"": 39, "[": 33, "{": 33, "]": 30, "}": 30, "\\": 42, "|": 42,
  "-": 27, "_": 27, "=": 24, "+": 24, "`": 50, "~": 50,
  "!": 18, "@": 19, "#": 20, "$": 21, "%": 23, "^": 22, "&": 26, "*": 28,
  "(": 25, ")": 29,
]
func string(_ value: Any?) -> String? { value as? String }
func number(_ value: Any?) -> Double? { (value as? NSNumber)?.doubleValue }

func postKey(_ code: CGKeyCode, down: Bool) {
  guard let event = CGEvent(keyboardEventSource: source, virtualKey: code, keyDown: down) else { return }
  event.post(tap: .cghidEventTap)
}

/** 1 for a single click, 2 for the second press of a double click, and so on. */
func clickState(_ button: String, _ point: CGPoint, down: Bool) -> Int64 {
  guard down else { return clickCounts[button] ?? 1 }
  let now = ProcessInfo.processInfo.systemUptime
  let interval =
    UserDefaults.standard.object(forKey: "com.apple.mouse.doubleClickThreshold") as? Double ?? 0.5
  var count: Int64 = 1
  if let last = lastPress, last.button == button, now - last.at <= interval,
    abs(last.point.x - point.x) <= 5, abs(last.point.y - point.y) <= 5 {
    count = (clickCounts[button] ?? 1) + 1
  }
  lastPress = (button: button, point: point, at: now)
  clickCounts[button] = count
  return count
}

func postMouse(button: String, down: Bool) {
  let cgButton: CGMouseButton = button == "right" ? .right : button == "middle" ? .center : .left
  let type: CGEventType
  if cgButton == .right { type = down ? .rightMouseDown : .rightMouseUp }
  else if cgButton == .center { type = down ? .otherMouseDown : .otherMouseUp }
  else { type = down ? .leftMouseDown : .leftMouseUp }
  // A release uses the last known point, so the remote button lifts where the
  // pointer actually is rather than at the screen origin.
  let point = lastPoints[button] ?? CGPoint(x: 0, y: 0)
  guard let event = CGEvent(mouseEventSource: source, mouseType: type, mouseCursorPosition: point, mouseButton: cgButton) else { return }
  event.setIntegerValueField(.mouseEventClickState, value: clickState(button, point, down: down))
  event.post(tap: .cghidEventTap)
}

/**
 * Records a press, or releases the key when this session is the last owner.
 *
 * Returns true only when the caller should post the event to the OS: on a press,
 * and on a release by the last owner. An unmatched release, or a release while
 * another session still holds the key, returns false so no key-up goes out — that
 * is what stops one session's release from lifting another's held key.
 */
func holdKey(_ code: CGKeyCode, id: String, down: Bool) -> Bool {
  let slot = Int(code)
  let owners = heldKeys[slot] ?? []
  if down {
    heldKeys[slot] = owners.union([id])
    return true
  }
  guard owners.contains(id) else { return false }
  if owners.count == 1 {
    heldKeys.removeValue(forKey: slot)
    return true
  }
  heldKeys[slot] = owners.subtracting([id])
  return false
}

func holdButton(_ button: String, id: String, down: Bool) -> Bool {
  let owners = heldButtons[button] ?? []
  if down {
    heldButtons[button] = owners.union([id])
    return true
  }
  guard owners.contains(id) else { return false }
  if owners.count == 1 {
    heldButtons.removeValue(forKey: button)
    return true
  }
  heldButtons[button] = owners.subtracting([id])
  return false
}

/**
 * Releases only this session's holds, and only the ones it is the last owner of.
 * A key or button another session still holds is dropped from this session's
 * record without a key-up reaching the OS.
 */
func releaseOwned(_ id: String) {
  for code in heldKeys.keys.sorted() {
    guard let owners = heldKeys[code], owners.contains(id) else { continue }
    if owners.count > 1 {
      heldKeys[code] = owners.subtracting([id])
      continue
    }
    heldKeys[code] = nil
    postKey(CGKeyCode(code), down: false)
  }
  for button in heldButtons.keys.sorted() {
    guard let owners = heldButtons[button], owners.contains(id) else { continue }
    if owners.count > 1 {
      heldButtons[button] = owners.subtracting([id])
      continue
    }
    heldButtons[button] = nil
    postMouse(button: button, down: false)
  }
}

/** Releases every hold, for focus loss and for EOF. */
func releaseAll() {
  for code in heldKeys.keys.sorted() { postKey(CGKeyCode(code), down: false) }
  heldKeys.removeAll()
  for button in heldButtons.keys.sorted() { postMouse(button: button, down: false) }
  heldButtons.removeAll()
}

/**
 * Committed text is characters, not key state: no modifier is held and nothing
 * is tracked for a later release. Each run posts a matched key-down/key-up pair
 * so the target sees one complete character, and a newline posts an explicit
 * Return pair between runs. A Return belongs between two runs, never after the
 * last one, so "abc" types three characters and "a\nb" types a, Return, b.
 */
func text(_ value: [String: Any]) {
  guard let raw = string(value["text"]), !raw.isEmpty, raw.utf16.count <= 256 else { return }
  let runs = raw.split(separator: "\n", omittingEmptySubsequences: false)
  for (index, run) in runs.enumerated() {
    if !run.isEmpty {
      var units = Array(run.utf16)
      guard let down = CGEvent(keyboardEventSource: source, virtualKey: 0, keyDown: true),
        let up = CGEvent(keyboardEventSource: source, virtualKey: 0, keyDown: false) else { return }
      down.keyboardSetUnicodeString(stringLength: units.count, unicodeString: &units)
      up.keyboardSetUnicodeString(stringLength: units.count, unicodeString: &units)
      down.post(tap: .cghidEventTap)
      up.post(tap: .cghidEventTap)
    }
    if index + 1 < runs.count {
      postKey(36, down: true)
      postKey(36, down: false)
    }
  }
}

/** One visible character, as opposed to a key name or a control code. */
func isPrintable(_ name: String) -> Bool {
  name.count == 1 && name.unicodeScalars.allSatisfy { $0.properties.generalCategory != .control }
}

func key(_ value: [String: Any]) {
  guard let name = string(value["key"]), name.count <= 64 else { return }
  let id = string(value["sessionId"]) ?? ""
  let down = value["down"] as? Bool ?? true
  // A placed physical code wins: it is layout-independent and separates left
  // from right. An unlisted code falls back to the original key-name mapping.
  let placed = codes[string(value["code"]) ?? ""]
  var code = placed ?? keys[name]
  if code == nil && name.count == 1 {
    code = gameKeys[Character(name.lowercased())] ?? symbolKeys[Character(name)]
  }
  // Only a bound session may inject: a retired session, or one whose bind has
  // not landed yet, must never reach the operator's desktop.
  guard !id.isEmpty, screens[id] != nil else { return }
  guard let keyCode = code else {
    // No key to hold for this character, so the press types it and the release
    // has nothing to do.
    if down && isPrintable(name) { text(["text": name]) }
    return
  }
  // A release that is not ours to make is not posted at all.
  guard holdKey(keyCode, id: id, down: down) else { return }
  guard let event = CGEvent(keyboardEventSource: source, virtualKey: keyCode, keyDown: down) else { return }
  // A sender with no physical code has no Shift to go with a capital letter, so
  // the character has to travel with the event.
  if name.count == 1 && keys[name] == nil &&
    (gameKeys[Character(name.lowercased())] == nil || (placed == nil && name != name.lowercased())) {
    var units = Array(name.utf16)
    event.keyboardSetUnicodeString(stringLength: units.count, unicodeString: &units)
  }
  event.post(tap: .cghidEventTap)
}

func mouse(_ value: [String: Any]) {
  guard let id = string(value["sessionId"]), let rect = screens[id],
    let x = number(value["x"]), let y = number(value["y"]),
    x >= 0, x <= 16384, y >= 0, y <= 16384,
    rect.width > 0, rect.height > 0 else { return }
  let point = CGPoint(x: rect.x + x * (rect.width - 1) / 16384,
                      y: rect.y + y * (rect.height - 1) / 16384)
  // A move names no button, so it belongs to whichever button this session holds.
  let held = ["left", "right", "middle"].first { (heldButtons[$0] ?? []).contains(id) }
  let button = string(value["button"]) ?? held ?? "left"
  let action = string(value["action"]) ?? "move"
  let cgButton: CGMouseButton = button == "right" ? .right : button == "middle" ? .center : .left
  let down = action == "down"
  let up = action == "up"
  lastPoints[button] = point
  // Drag is decided by button ownership alone. A held Shift while the pointer
  // moves must not turn a plain move into a drag.
  let owns = (heldButtons[button] ?? []).contains(id)
  var post = true
  if down { post = holdButton(button, id: id, down: true) }
  else if up { post = holdButton(button, id: id, down: false) }
  // An unmatched or multi-owner release posts nothing.
  guard post else { return }
  let dragging = !down && !up && owns
  let type: CGEventType
  if cgButton == .right {
    type = down ? .rightMouseDown : up ? .rightMouseUp : dragging ? .rightMouseDragged : .mouseMoved
  } else if cgButton == .center {
    type = down ? .otherMouseDown : up ? .otherMouseUp : dragging ? .otherMouseDragged : .mouseMoved
  } else {
    type = down ? .leftMouseDown : up ? .leftMouseUp : dragging ? .leftMouseDragged : .mouseMoved
  }
  guard let event = CGEvent(mouseEventSource: source, mouseType: type, mouseCursorPosition: point, mouseButton: cgButton) else { return }
  if down || up || dragging {
    event.setIntegerValueField(.mouseEventClickState, value: clickState(button, point, down: down))
  }
  event.post(tap: .cghidEventTap)
}

/**
 * Relative (captured) mouse: moves the pointer by a delta from where it is now, clamped to this
 * session's screen, and fills the event's delta fields so apps that read raw movement see it.
 * A button change carries no movement. Uses CGEvent only: a nil-source event reports the pointer.
 */
func mouseRelative(_ value: [String: Any]) {
  guard let id = string(value["sessionId"]), let rect = screens[id],
    let dx = number(value["dx"]), let dy = number(value["dy"]),
    dx >= -2048, dx <= 2048, dy >= -2048, dy <= 2048,
    rect.width > 0, rect.height > 0 else { return }
  let action = string(value["action"]) ?? "move"
  let held = ["left", "right", "middle"].first { (heldButtons[$0] ?? []).contains(id) }
  let button = string(value["button"]) ?? held ?? "left"
  let cgButton: CGMouseButton = button == "right" ? .right : button == "middle" ? .center : .left
  let down = action == "down"
  let up = action == "up"
  let current = CGEvent(source: nil)?.location ?? CGPoint(x: rect.x, y: rect.y)
  let point = CGPoint(x: min(max(current.x + dx, rect.x), rect.x + rect.width - 1),
                      y: min(max(current.y + dy, rect.y), rect.y + rect.height - 1))
  lastPoints[button] = point
  let owns = (heldButtons[button] ?? []).contains(id)
  var post = true
  if down { post = holdButton(button, id: id, down: true) }
  else if up { post = holdButton(button, id: id, down: false) }
  guard post else { return }
  let dragging = !down && !up && owns
  let type: CGEventType
  if cgButton == .right {
    type = down ? .rightMouseDown : up ? .rightMouseUp : dragging ? .rightMouseDragged : .mouseMoved
  } else if cgButton == .center {
    type = down ? .otherMouseDown : up ? .otherMouseUp : dragging ? .otherMouseDragged : .mouseMoved
  } else {
    type = down ? .leftMouseDown : up ? .leftMouseUp : dragging ? .leftMouseDragged : .mouseMoved
  }
  guard let event = CGEvent(mouseEventSource: source, mouseType: type, mouseCursorPosition: point, mouseButton: cgButton) else { return }
  if down || up || dragging {
    event.setIntegerValueField(.mouseEventClickState, value: clickState(button, point, down: down))
  }
  event.setIntegerValueField(.mouseEventDeltaX, value: Int64(dx))
  event.setIntegerValueField(.mouseEventDeltaY, value: Int64(dy))
  event.post(tap: .cghidEventTap)
}

/** Text belongs to a bound session too; an unbound one inserts nothing. */
func textForBoundSession(_ value: [String: Any]) {
  let id = string(value["sessionId"]) ?? ""
  guard !id.isEmpty, screens[id] != nil else { return }
  text(value)
}

// The app asks macOS for Accessibility consent when a control session starts.
// The helper repeats the genuine system check; it never attempts to bypass it.
let prompt = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
guard AXIsProcessTrustedWithOptions(prompt) else { print("denied"); fflush(stdout); exit(2) }
print("ready")
fflush(stdout)

// When the frontmost application changes, the host has lost the window it was
// driving, so anything this helper holds must be let go. The poller runs on its
// own queue and takes the same lock as the stdin loop below.
func frontmostApplication() -> Int32 {
  guard let info = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID)
    as? [[String: Any]], let first = info.first,
    let owner = first[kCGWindowOwnerPID as String] as? NSNumber else { return -1 }
  return owner.int32Value
}
let focusWatch = DispatchSource.makeTimerSource(queue: DispatchQueue(label: "amble.input.focus"))
focusWatch.schedule(deadline: .now() + 0.5, repeating: 0.5)
// The last frontmost application this helper saw. It is compared against the next
// observation and updated on every change, so a stable foreground app never
// releases input: only a real switch does. Comparing every poll against the
// launch-time app instead would release each new press forever after one switch.
var observedFocus = frontmostApplication()
focusWatch.setEventHandler {
  let current = frontmostApplication()
  locked {
    if current == observedFocus { return }
    observedFocus = current
    releaseAll()
  }
}
focusWatch.resume()

while let line = readLine() {
  guard line.utf8.count <= 8192,
    let raw = line.data(using: .utf8),
    let value = (try? JSONSerialization.jsonObject(with: raw)) as? [String: Any],
    let kind = string(value["kind"]) else { continue }
  // One command is one critical section, so a command that arrives after an
  // unbind can never see a binding that has already been retired.
  locked {
    if kind == "bind-screen", let id = string(value["sessionId"]),
      let x = number(value["x"]), let y = number(value["y"]),
      let width = number(value["width"]), let height = number(value["height"]),
      width > 0, height > 0 { screens[id] = ScreenRect(x: x, y: y, width: width, height: height) }
    else if kind == "unbind", let id = string(value["sessionId"]) {
      // Release before unbinding: the held keys and buttons belong to this
      // session until it goes, and no other session's holds are touched.
      releaseOwned(id)
      screens.removeValue(forKey: id)
    }
    else if kind == "release", let id = string(value["sessionId"]) { releaseOwned(id) }
    else if kind == "release-all" { releaseAll() }
    else if kind == "key" { key(value) }
    else if kind == "text" { textForBoundSession(value) }
    else if kind == "mouse" { mouse(value) }
    else if kind == "mouse-relative" { mouseRelative(value) }
    else if kind == "wheel", let dx = number(value["dx"]), let dy = number(value["dy"]) {
      CGEvent(scrollWheelEvent2Source: source, units: .line, wheelCount: 2,
              wheel1: Int32(max(-4, min(4, dy))),
              wheel2: Int32(max(-4, min(4, dx))), wheel3: 0)?.post(tap: .cghidEventTap)
    }
  }
}
// EOF is the host going away: everything still held must be let go.
locked { releaseAll() }
focusWatch.cancel()
fflush(stdout)
