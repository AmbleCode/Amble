import Foundation

/// What the watch face may show: counts and when they were read. No title, reply, project or
/// computer name is ever stored where the widget process can read it.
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

  var isValid: Bool {
    [needsInput, ready, working, attention].allSatisfy { $0 >= 0 && $0 <= Self.maxCount }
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
      && attention == other.attention
  }

  /// The one number a small face shows, most urgent first, or nil when nothing is happening.
  var headline: (symbol: String, count: Int, words: String)? {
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

/// The counts shared between the watch app and its widget extension through an app group.
struct WatchGlanceStore {
  static let key = "amble.watch.glance.v1"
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

  @discardableResult
  func clear() -> Bool {
    guard defaults.data(forKey: Self.key) != nil else { return false }
    defaults.removeObject(forKey: Self.key)
    return true
  }
}
