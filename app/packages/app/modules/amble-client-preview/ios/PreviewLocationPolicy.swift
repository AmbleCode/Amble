import Foundation

/// Ask-first location for exactly one viewer. Amble never persists the answer and WebKit is
/// not asked to retain it; this value lives only as long as the document that prompted.
struct PreviewLocationPolicy {
  static let deny = -1
  static let reuse = 0
  private let origin: URL
  private var generation = 0
  private var pending = false
  private var granted = false

  init(origin: URL) { self.origin = origin }

  var hasGrantedLocation: Bool { granted }

  /// `reuse` answers a page this viewer already allowed. A positive token needs a new consent
  /// prompt, which requires an interactive viewer.
  mutating func begin(candidate: URL, canPrompt: Bool, canReuse: Bool) -> Int {
    guard Self.sameOrigin(origin, candidate) else { return Self.deny }
    if granted { return canReuse ? Self.reuse : Self.deny }
    guard canPrompt, !pending else { return Self.deny }
    pending = true
    generation += 1
    return generation
  }

  func current(_ token: Int, active: Bool) -> Bool { active && pending && token == generation }

  mutating func grant(_ token: Int, allowed: Bool, active: Bool) -> Bool {
    guard allowed, current(token, active: active) else { return false }
    pending = false
    granted = true
    return true
  }

  mutating func cancel() { generation += 1; pending = false }

  /// Same exact-origin rule as camera and microphone: no scheme downgrade, credentials,
  /// path, query or fragment, and no URL enough to reach another viewer.
  static func sameOrigin(_ expected: URL, _ candidate: URL) -> Bool {
    candidate.absoluteString.utf8.count <= 2048 && expected.scheme == "https" && candidate.scheme == "https"
      && candidate.host != nil && candidate.host == expected.host && candidate.port == expected.port
      && candidate.user == nil && candidate.password == nil && candidate.query == nil && candidate.fragment == nil
      && (candidate.path.isEmpty || candidate.path == "/")
  }
}
