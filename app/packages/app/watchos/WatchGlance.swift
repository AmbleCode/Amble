import Foundation

/// What the watch face may show: counts and when they were read. No title, reply, project or
/// computer name is ever stored where the widget process can read it. A Bot's name and picture
/// are shared only when the person turns that on, and are kept apart in `WatchGlanceFace`.
struct WatchGlance: Codable, Equatable {
  /// Counts older than this are not shown. A watch face must not present old work as current.
  static let currentForMilliseconds: Double = 30 * 60 * 1000
  /// More than the phone can share, so a larger number means the payload is not ours.
  static let maxCount = 10_000

  let needsInput: Int
  let ready: Int
  let working: Int
  let attention: Int
  /// Milliseconds since 1970, from the iPhone. A `Double`: `Int` is 32 bits on many watches.
  let updatedAt: Double
  /// How many Bots need the person. Nil from an older iPhone app or with no Bots.
  var botsNeedYou: Int? = nil

  var isValid: Bool {
    [needsInput, ready, working, attention, botsNeedYou ?? 0].allSatisfy { $0 >= 0 && $0 <= Self.maxCount }
      && updatedAt.isFinite && updatedAt >= 0
  }

  /// The empty value a phone sends when it removes what it shared.
  var isCleared: Bool { updatedAt == 0 }

  var expiresAt: Date {
    Date(timeIntervalSince1970: (updatedAt + Self.currentForMilliseconds) / 1000)
  }

  func isCurrent(at date: Date = Date()) -> Bool {
    let now = date.timeIntervalSince1970 * 1000
    return isValid && !isCleared && updatedAt <= now + 5000
      && now - updatedAt < Self.currentForMilliseconds
  }

  func hasSameCounts(as other: WatchGlance) -> Bool {
    needsInput == other.needsInput && ready == other.ready && working == other.working
      && attention == other.attention && botsNeedYou == other.botsNeedYou
  }

  /// The one number a small face shows, most urgent first, or nil when nothing is happening.
  var headline: (symbol: String, count: Int, words: String)? {
    // With Bots, the face says only how many of them need the person.
    if let bots = botsNeedYou {
      return bots > 0 ? ("exclamationmark.bubble.fill", bots, bots == 1 ? "needs you" : "need you") : nil
    }
    if needsInput > 0 {
      return ("exclamationmark.bubble.fill", needsInput, needsInput == 1 ? "needs you" : "need you")
    }
    if attention > 0 { return ("exclamationmark.triangle.fill", attention, "to check") }
    if ready > 0 { return ("checkmark.circle.fill", ready, "ready") }
    if working > 0 { return ("ellipsis.circle.fill", working, "working") }
    return nil
  }

  /// Two counts at most, for the wider faces.
  var summary: String {
    if let bots = botsNeedYou {
      return bots == 0 ? "Nothing waiting" : bots == 1 ? "1 Bot needs you" : "\(bots) Bots need you"
    }
    var parts: [String] = []
    if needsInput > 0 { parts.append("\(needsInput) \(needsInput == 1 ? "needs you" : "need you")") }
    if attention > 0 { parts.append("\(attention) to check") }
    if ready > 0 { parts.append("\(ready) ready") }
    if working > 0 { parts.append("\(working) working") }
    return parts.isEmpty ? "Nothing waiting" : parts.prefix(2).joined(separator: " · ")
  }

  static func decode(_ json: String) -> WatchGlance? {
    guard json.utf8.count <= 2_000, let data = json.data(using: .utf8),
          let value = try? JSONDecoder().decode(WatchGlance.self, from: data),
          value.isValid else { return nil }
    return value
  }
}

/// The one Bot shown on the watch face when the person turned that on.
struct WatchGlanceFace: Codable, Equatable {
  /// A picture larger than this can show as blank on a watch face.
  static let maxPixels = 112.0
  static let maxImageBytes = 64 * 1024

  let name: String
  /// How many Bots needed the person when this was saved. Shown only while that still holds.
  let count: Int
  var image: Data? = nil

  func matches(_ glance: WatchGlance) -> Bool { count > 0 && glance.botsNeedYou == count }

  /// The line under the name.
  var rest: String { count > 1 ? "\(count - 1) more waiting" : "Waiting for you" }
}

/// The counts shared between the watch app and its widget extension through an app group.
struct WatchGlanceStore {
  static let key = "amble.watch.glance.v1"
  static let faceKey = "amble.watch.glance.face.v1"
  /// A confirmed but unchanged count refreshes the face this often, before it would expire.
  static let reconfirmMilliseconds: Double = 5 * 60 * 1000

  let defaults: UserDefaults

  /// `group.<watch app bundle id>`, from either the app's or the widget's bundle id.
  static func appGroup(for bundleIdentifier: String) -> String? {
    var base = bundleIdentifier
    if base.hasSuffix(".widgets") { base = String(base.dropLast(".widgets".count)) }
    guard base.hasSuffix(".watchkitapp") else { return nil }
    return "group.\(base)"
  }

  /// Nil when this build carries no shared app group, so the face shows no counts.
  static func shared(bundle: Bundle = .main) -> WatchGlanceStore? {
    guard let identifier = bundle.bundleIdentifier, let group = appGroup(for: identifier),
          FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) != nil,
          let defaults = UserDefaults(suiteName: group) else { return nil }
    return WatchGlanceStore(defaults: defaults)
  }

  private func stored() -> WatchGlance? {
    guard let data = defaults.data(forKey: Self.key),
          let value = try? JSONDecoder().decode(WatchGlance.self, from: data),
          value.isValid else { return nil }
    return value
  }

  func read(at date: Date = Date()) -> WatchGlance? {
    stored().flatMap { $0.isCurrent(at: date) ? $0 : nil }
  }

  /// Saves newer counts. Returns true when the face should be redrawn.
  @discardableResult
  func write(_ value: WatchGlance) -> Bool {
    if value.isCleared { return clear() }
    guard value.isValid else { return false }
    let old = stored()
    if let old, old.updatedAt > value.updatedAt { return false }
    guard let data = try? JSONEncoder().encode(value) else { return false }
    guard let old, old.hasSameCounts(as: value),
          value.updatedAt - old.updatedAt < Self.reconfirmMilliseconds else {
      defaults.set(data, forKey: Self.key)
      return true
    }
    // Keep the older time, so the next reconfirmation is measured from the last redraw.
    return false
  }

  func face(for glance: WatchGlance) -> WatchGlanceFace? {
    guard let data = defaults.data(forKey: Self.faceKey),
          let face = try? JSONDecoder().decode(WatchGlanceFace.self, from: data),
          face.matches(glance) else { return nil }
    return face
  }

  /// Saves or removes the Bot shown on the face. Returns true when the face should be redrawn.
  @discardableResult
  func writeFace(_ face: WatchGlanceFace?) -> Bool {
    let old = defaults.data(forKey: Self.faceKey)
      .flatMap { try? JSONDecoder().decode(WatchGlanceFace.self, from: $0) }
    guard let face, (face.image?.count ?? 0) <= WatchGlanceFace.maxImageBytes,
          let data = try? JSONEncoder().encode(face) else {
      guard defaults.data(forKey: Self.faceKey) != nil else { return false }
      defaults.removeObject(forKey: Self.faceKey)
      return true
    }
    guard face != old else { return false }
    defaults.set(data, forKey: Self.faceKey)
    return true
  }

  @discardableResult
  func clear() -> Bool {
    let hadFace = writeFace(nil)
    guard defaults.data(forKey: Self.key) != nil else { return hadFace }
    defaults.removeObject(forKey: Self.key)
    return true
  }
}
