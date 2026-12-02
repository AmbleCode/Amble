import Foundation

/// The same credit-v1 limits as the shared preview transport; all access is queue-confined.
struct PreviewFlowControl {
  static let window = 262144
  static let frame = 65536
  private(set) var started = false
  private(set) var outstanding = 0
  private(set) var queued = 0
  private var frames: [Int] = []
  var allowance: Int { started && frames.count < 64 ? min(Self.frame, Self.window - outstanding) : 0 }
  mutating func start() throws {
    guard !started else { throw PreviewFailure("PREVIEW_CREDIT_DENIED") }
    started = true
  }
  mutating func received(_ count: Int) throws {
    guard count > 0, count <= allowance else { throw PreviewFailure("PREVIEW_BUFFER_LIMIT") }
    outstanding += count
    frames.append(count)
  }
  mutating func credit(_ count: Int) throws {
    guard count > 0, count <= outstanding else { throw PreviewFailure("PREVIEW_CREDIT_DENIED") }
    outstanding -= count
    var remaining = count
    while remaining > 0 {
      let amount = min(remaining, frames[0])
      frames[0] -= amount
      remaining -= amount
      if frames[0] == 0 { frames.removeFirst() }
    }
  }
  mutating func enqueue(_ count: Int) throws {
    guard started, count > 0, count <= Self.frame, queued + count <= Self.window else {
      throw PreviewFailure("PREVIEW_BUFFER_LIMIT")
    }
    queued += count
  }
  mutating func written(_ count: Int) { queued -= count }
}
