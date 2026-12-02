import Foundation

/// Bounded retention of a device-access document after contact with the host is lost
/// (ADR-0019 addendum 2026-11-25). Holding never authorizes anything: host streams stay
/// closed until a fresh host status response restores the exact held generation.
struct PreviewContactHold {
  /// Longest a document may be kept, measured from the first unanswered status check.
  static let limit: TimeInterval = 60
  private(set) var generation: Int?
  private var deadline = Date.distantPast

  var held: Bool { generation != nil }

  /**
   * Only an opted-in, on-screen document with device access, no learned denial and no owned
   * departure is kept. A picker or OS prompt has its own bounded retention and authorization.
   */
  static func eligible(allowed: Bool, deviceAccess: Bool, onScreen: Bool, accessLost: Bool, departing: Bool) -> Bool {
    allowed && deviceAccess && onScreen && !accessLost && !departing
  }

  mutating func begin(generation: Int, lostAt: Date) {
    self.generation = generation
    deadline = lostAt.addingTimeInterval(Self.limit)
  }

  func remaining(now: Date) -> TimeInterval { held ? max(0, deadline.timeIntervalSince(now)) : 0 }

  func expired(now: Date) -> Bool { held && now >= deadline }

  /// Ends the hold only for the current generation, before the deadline.
  mutating func restore(generation candidate: Int, now: Date) -> Bool {
    guard generation == candidate, now < deadline else { return false }
    generation = nil
    return true
  }

  mutating func end() { generation = nil }
}
