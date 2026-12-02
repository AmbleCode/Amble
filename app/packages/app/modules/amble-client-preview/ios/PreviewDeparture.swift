import Foundation

/// One bounded departure that the viewer itself started: a system picker, the camera or an OS
/// permission prompt. It may take the app inactive. Backgrounding never waits for it.
struct PreviewDeparture {
  static let limit: TimeInterval = 180
  private var deadline: Date?

  var pending: Bool { deadline != nil }

  mutating func begin(now: Date) -> Bool {
    guard deadline == nil else { return false }
    deadline = now.addingTimeInterval(Self.limit)
    return true
  }

  func active(now: Date) -> Bool { deadline.map { now < $0 } == true }

  mutating func end() { deadline = nil }
}
