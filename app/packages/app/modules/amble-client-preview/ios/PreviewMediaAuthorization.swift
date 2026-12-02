import Foundation

enum PreviewMediaResource: String, CaseIterable {
  case camera, microphone
}

/// Browser operations declare their requested resources at WebKit's native boundary.
/// This owner has no host credential, JS bridge, shared grant cache or device-global grant.
final class PreviewMediaAuthorization {
  struct Ports {
    let active: () -> Bool
    let consent: ([PreviewMediaResource], @escaping (Bool) -> Void) -> Void
    let cancelConsent: () -> Void
    let systemPermission: (PreviewMediaResource, @escaping (Bool) -> Void) -> Void
    let granted: () -> Void
    let denied: () -> Void
  }

  private let origin: URL
  private let ports: Ports
  private var generation = 0
  private var pending: ((Bool) -> Void)?
  private var systemPending = false
  private(set) var hasGrantedMedia = false

  init(origin: URL, ports: Ports) { self.origin = origin; self.ports = ports }

  func request(origin candidate: URL, frameOrigin: URL, resources: [PreviewMediaResource], reply: @escaping (Bool) -> Void) {
    guard ports.active(), pending == nil, !systemPending,
      Self.sameOrigin(origin, candidate), Self.sameOrigin(origin, frameOrigin),
      !resources.isEmpty, resources.count <= PreviewMediaResource.allCases.count,
      Set(resources).count == resources.count else {
      ports.denied(); reply(false); return
    }
    generation += 1
    let token = generation
    pending = reply
    ports.consent(resources) { [weak self] allowed in
      guard let self, self.current(token) else { return }
      guard allowed else { self.finish(token, allowed: false); return }
      self.authorize(resources, index: 0, token: token)
    }
  }

  func cancel() {
    generation += 1
    let reply = pending; pending = nil
    ports.cancelConsent()
    if let reply { ports.denied(); reply(false) }
    // Keep the OS-request gate until its callback: cancelling our prompt cannot cancel iOS's.
  }

  private func current(_ token: Int) -> Bool {
    guard token == generation, pending != nil else { return false }
    guard ports.active() else { finish(token, allowed: false); return false }
    return true
  }

  private func authorize(_ resources: [PreviewMediaResource], index: Int, token: Int) {
    guard current(token) else { return }
    guard index < resources.count else { finish(token, allowed: true); return }
    systemPending = true
    ports.systemPermission(resources[index]) { [weak self] allowed in
      guard let self else { return }
      self.systemPending = false
      guard self.current(token) else { return }
      guard allowed else { self.finish(token, allowed: false); return }
      self.authorize(resources, index: index + 1, token: token)
    }
  }

  private func finish(_ token: Int, allowed: Bool) {
    guard token == generation, let reply = pending else { return }
    let accepted = allowed && ports.active()
    pending = nil
    ports.cancelConsent()
    if accepted { hasGrantedMedia = true; ports.granted() }
    else { ports.denied() }
    reply(accepted)
  }

  private static func sameOrigin(_ expected: URL, _ candidate: URL) -> Bool {
    candidate.absoluteString.utf8.count <= 2048 && expected.scheme == "https" && candidate.scheme == "https"
      && candidate.host != nil && candidate.host == expected.host && candidate.port == expected.port
      && candidate.user == nil && candidate.password == nil && candidate.query == nil && candidate.fragment == nil
      && (candidate.path.isEmpty || candidate.path == "/")
  }
}
