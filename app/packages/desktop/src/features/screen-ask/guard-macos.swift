// Amble screen-ask guard: which control has focus, and where password fields are.
// Reads accessibility attributes only. It never reads field values or captures the screen.
//   amble-screen-guard focus
//   amble-screen-guard passwords <pid>...
import AppKit
import ApplicationServices
import Carbon.HIToolbox

func emit(_ object: [String: Any]) {
  guard let data = try? JSONSerialization.data(withJSONObject: object),
    let line = String(data: data, encoding: .utf8)
  else { exit(1) }
  print(line)
  fflush(stdout)
}

func attribute(_ element: AXUIElement, _ name: String) -> CFTypeRef? {
  var value: CFTypeRef?
  return AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success ? value : nil
}

func isSecureField(_ element: AXUIElement) -> Bool {
  (attribute(element, kAXSubroleAttribute as String) as? String)
    == (kAXSecureTextFieldSubrole as String)
}

func frame(_ element: AXUIElement) -> [Int]? {
  guard let position = attribute(element, kAXPositionAttribute as String),
    let size = attribute(element, kAXSizeAttribute as String)
  else { return nil }
  var point = CGPoint.zero
  var extent = CGSize.zero
  guard AXValueGetValue(position as! AXValue, .cgPoint, &point),
    AXValueGetValue(size as! AXValue, .cgSize, &extent)
  else { return nil }
  return [Int(point.x), Int(point.y), Int(extent.width), Int(extent.height)]
}

// Returns nil when the app cannot be read completely, so the caller blacks its windows out.
func passwordFields(_ pid: pid_t) -> [[Int]]? {
  let app = AXUIElementCreateApplication(pid)
  AXUIElementSetMessagingTimeout(app, 1.0)
  // Electron and other Chromium apps build their tree only when asked.
  AXUIElementSetAttributeValue(app, "AXManualAccessibility" as CFString, kCFBooleanTrue)
  guard let windows = attribute(app, kAXWindowsAttribute as String) as? [AXUIElement] else {
    return nil
  }
  var queue = windows
  var found: [[Int]] = []
  var index = 0
  let deadline = Date().addingTimeInterval(5)
  while index < queue.count {
    if index > 20000 || Date() > deadline { return nil }
    let element = queue[index]
    index += 1
    if isSecureField(element) {
      guard let rect = frame(element) else { return nil }
      found.append(rect)
      continue
    }
    if let children = attribute(element, kAXChildrenAttribute as String) as? [AXUIElement] {
      queue.append(contentsOf: children)
    }
  }
  return found
}

let arguments = Array(CommandLine.arguments.dropFirst())
guard AXIsProcessTrusted(), let command = arguments.first else { exit(2) }

if command == "focus" {
  let system = AXUIElementCreateSystemWide()
  AXUIElementSetMessagingTimeout(system, 2.0)
  guard let focused = attribute(system, kAXFocusedUIElementAttribute as String) else { exit(3) }
  let element = focused as! AXUIElement
  var pid: pid_t = 0
  guard AXUIElementGetPid(element, &pid) == .success,
    let name = NSRunningApplication(processIdentifier: pid)?.localizedName
  else { exit(3) }
  emit([
    "pid": Int(pid), "app": name, "password": isSecureField(element),
    "secureInput": IsSecureEventInputEnabled(),
  ])
} else if command == "passwords" {
  for argument in arguments.dropFirst() {
    guard let pid = pid_t(argument) else { continue }
    if let rects = passwordFields(pid) {
      emit(["id": Int(pid), "rects": rects])
    } else {
      emit(["id": Int(pid), "failed": true])
    }
  }
} else {
  exit(2)
}
