import Foundation

/// Main-thread OS prompt completion gate. Inactivity is not permission to start
/// capture; an OS reply waits for foreground activation before the grant owner
/// rechecks its viewer identity and generation. Cancellation remains with it.
final class PreviewMediaSystemPrompt {
  private let active: () -> Bool
  private var result: (() -> Void)?
  private(set) var waiting = false

  init(active: @escaping () -> Bool) { self.active = active }

  func request(operation: (@escaping (Bool) -> Void) -> Void, reply: @escaping (Bool) -> Void) {
    guard !waiting else { reply(false); return }
    waiting = true
    var completed = false
    operation { [weak self] allowed in
      guard let self, !completed else { return }; completed = true
      self.result = { reply(allowed) }
      self.becameActive()
    }
  }

  func becameActive() {
    guard active(), let result else { return }
    self.result = nil; waiting = false
    result()
  }
}
