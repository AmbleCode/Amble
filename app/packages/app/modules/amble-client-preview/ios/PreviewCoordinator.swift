import Foundation
import UIKit

/// Main-thread viewer ownership, native expiry/watchdogs and fresh authorization before resuming.
final class PreviewCoordinator {
  typealias Event = ([String: Any]) -> Void
  private let preparationQueue = DispatchQueue(label: "net.lyrestudio.preview.identity")
  private let event: Event
  private var viewer: String?
  private var statusOwner: String?
  private var state = "disconnected"
  private var code: String? = "PREVIEW_VIEWER_CLOSED"
  private var controller: PreviewViewController?
  private var gateway: PreviewGateway?
  private var opening: ((Result<[String: Any], Error>) -> Void)?
  private var timer: Timer?
  private var observers: [NSObjectProtocol] = []
  private var expiry = Date.distantPast
  private var pendingStatus: (id: Int, time: Date)?
  private var sequence = 0
  private var resumeGeneration = 0
  private var suspended = false
  private var awaitingResume = false
  private var visible = false
  private var recoveryDeadline: Date?
  private var diagnosticCount = 0
  // Lost-contact retention and owned departures (ADR-0019 addendum 2026-11-25).
  private var hold = PreviewContactHold()
  private var holdAllowed = false
  private var departureGeneration = 0

  init(event: @escaping Event) {
    self.event = event
    observers = [
      NotificationCenter.default.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in
        guard let self else { return }
        // Only a picker or OS prompt the viewer itself opened may wait while inactive,
        // within its limit. Actual backgrounding always suspends below.
        if self.controller?.ownsDeparture == true { self.boundInactiveDeparture() }
        else { self.suspend(authenticationDeparture: true) }
      },
      NotificationCenter.default.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in self?.suspend(authenticationDeparture: true) },
      NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
        guard let self, self.visible else { return }
        self.departureGeneration += 1
        self.controller?.becameActive(); self.requestResume()
      }
    ]
  }
  deinit { timer?.invalidate(); for observer in observers { NotificationCenter.default.removeObserver(observer) }; gateway?.close() }

  func open(id: String, label: String, expiresAt: Double, workspaceTools: Bool, expanded: Bool, initialPath: String = "/", presenter: UIViewController?, completion: @escaping (Result<[String: Any], Error>) -> Void) {
    // Earlier WebKit versions cannot natively deny camera/photo upload panels.
    guard #available(iOS 18.4, *) else { completion(.failure(PreviewFailure("RUNTIME_PROFILE_UNSUPPORTED"))); return }
    guard viewer == nil else { completion(.failure(PreviewFailure("PREVIEW_VIEWER_BUSY"))); return }
    let remaining = expiresAt / 1000 - Date().timeIntervalSince1970
    guard !id.isEmpty, id.utf8.count <= 80, remaining > 0, remaining <= 86400 else {
      completion(.failure(PreviewFailure("PREVIEW_SESSION_EXPIRED"))); return
    }
    guard let presenter, UIApplication.shared.applicationState == .active else {
      completion(.failure(PreviewFailure("PREVIEW_CLIENT_UNAVAILABLE"))); return
    }
    guard PreviewPage.validPath(initialPath), workspaceTools || initialPath == "/" else {
      completion(.failure(PreviewFailure("PREVIEW_ACCESS_DENIED"))); return
    }
    viewer = id; statusOwner = id; state = "loading"; code = nil; opening = completion
    expiry = Date(timeIntervalSince1970: expiresAt / 1000)
    suspended = false; awaitingResume = false; visible = true; pendingStatus = nil; recoveryDeadline = nil; diagnosticCount = 0
    hold.end(); holdAllowed = false
    DispatchQueue.main.asyncAfter(deadline: .now() + 15) { [weak self] in
      if self?.viewer == id && self?.opening != nil { self?.close(id: id, reason: "PREVIEW_CONNECTION_TIMEOUT") }
    }
    preparationQueue.async { [weak self, weak presenter] in
      do {
        let server = try PreviewIdentity(server: true)
        let client = try PreviewIdentity(server: false)
        let gateway = try PreviewGateway(server: server, client: client) { [weak self] kind, stream, bytes in
          DispatchQueue.main.async {
            guard let self, self.viewer == id else { return }
            self.emit(kind, stream: stream, data: bytes?.base64EncodedString())
          }
        }
        DispatchQueue.main.async {
          guard let self, self.viewer == id else { gateway.close(); return }
          self.gateway = gateway
          gateway.start { [weak self, weak presenter] result in
            DispatchQueue.main.async {
              guard let self, self.viewer == id else { gateway.close(); return }
              do {
                let url = try result.get()
                guard let presenter, UIApplication.shared.applicationState == .active else { throw PreviewFailure("PREVIEW_CLIENT_UNAVAILABLE") }
                guard let initialURL = PreviewPage.url(origin: url, path: initialPath) else { throw PreviewFailure("PREVIEW_ACCESS_DENIED") }
                let controller = PreviewViewController(origin: url, initialURL: initialURL, server: server, client: client, label: String(label.prefix(80)), workspaceTools: workspaceTools, expanded: expanded)
                controller.onAction = { [weak self] action in
                  guard let self, self.viewer == id else { return }; self.action(action, workspaceTools: workspaceTools)
                }
                controller.onState = { [weak self] state, code in
                  guard let self, self.viewer == id else { return }; self.state = state; self.code = code
                }
                controller.onDiagnostic = { [weak self] level, code in
                  guard let self, self.viewer == id else { return }; self.diagnostic(level, code)
                }
                controller.onInteraction = { [weak self] in
                  guard let self, self.viewer == id else { return }; self.emit("interaction")
                }
                controller.onKeepRunning = { [weak self] in
                  guard let self, self.viewer == id else { return }; self.emit("keepRunning")
                }
                controller.onQuickAccess = { [weak self] action, detail in
                  guard let self, self.viewer == id else { return }
                  self.emit("quickAccess", stream: action, data: detail)
                }
                self.controller = controller
                controller.onAuthentication = { [weak self, weak controller] type, attempt, data in guard let self, let controller, self.viewer == id, self.controller === controller else { return }; self.emit(type, stream: attempt, data: data) }
                presenter.present(controller, animated: true) { [weak self, weak controller] in
                  guard let self, let controller else { return }
                  // A close/dispose that lands while the presentation animates leaves the
                  // controller presented with no owner left to dismiss it, which blocks every
                  // touch in the app behind it. Dismiss the orphan instead.
                  if self.viewer != id || self.controller !== controller { controller.leave() }
                }
                self.timer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in self?.tick() }
                let callback = self.opening; self.opening = nil
                callback?(.success(["viewerId": id, "url": url.absoluteString, "partition": ""]))
              } catch { self.close(id: id, reason: (error as? PreviewFailure)?.code ?? "PREVIEW_CLIENT_FAILED") }
            }
          }
        }
      } catch {
        DispatchQueue.main.async { self?.close(id: id, reason: (error as? PreviewFailure)?.code ?? "PREVIEW_CLIENT_FAILED") }
      }
    }
  }

  func updateQuickAccess(id: String, json: String) {
    guard id == viewer, let controller else { return }
    controller.updateQuickAccess(json: json)
  }
  func updateIdleDeadline(id: String, deadlineAt: Double) {
    guard id == viewer, let controller else { return }
    controller.updateIdleDeadline(deadlineAt)
  }
  func idleKeepRunningFailed(id: String) {
    guard id == viewer, let controller else { return }
    controller.idleKeepRunningFailed()
  }
  func reportIdleStopFailed(id: String) {
    guard id == viewer, let controller else { return }
    controller.reportIdleStopFailed()
  }

  func present(id: String, expanded: Int, presenter: UIViewController?) throws {
    guard viewer == id, let controller, let presenter else { throw PreviewFailure("PREVIEW_VIEWER_CLOSED") }
    visible = true
    controller.setDestination(.app)
    if expanded != -1 { controller.setExpanded(expanded == 1) }
    if controller.presentingViewController == nil {
      presenter.present(controller, animated: true) { [weak self, weak controller] in
        guard let self, let controller else { return }
        if self.viewer != id || self.controller !== controller { controller.leave() }
      }
    }
    if suspended { requestResume() }
  }
  private func action(_ action: String, workspaceTools: Bool) {
    guard let id = viewer else { return }
    if action == "close" { close(id: id, reason: "PREVIEW_VIEWER_CLOSED"); return }
    if action == "reset" { suspend(); requestResume(); return }
    guard action == "agent" || (workspaceTools && ["library", "tools", "screenshot"].contains(action)) else { return }
    let expanded = controller?.expanded == true
    // Leaving for the tools sheet and the explicit screenshot action both need a
    // snapshot while the viewer is still visible; a suspended viewer cannot render one.
    guard workspaceTools, action == "tools" || action == "screenshot", let controller else {
      visible = false; suspend(preserveDocument: workspaceTools && action == "agent")
      controller?.leave { [weak self] in
        if workspaceTools, self?.viewer == id { self?.emit("workspace", stream: action, data: String(expanded)) }
      }
      return
    }
    controller.captureViewport { [weak self, weak controller] dataUrl in
      guard let self, let controller, self.viewer == id, self.controller === controller,
        self.visible, !self.suspended, UIApplication.shared.applicationState == .active else { return }
      if action == "screenshot", dataUrl == nil { self.controller?.reportCaptureFailure(); return }
      self.visible = false; self.suspend()
      let departureGeneration = self.resumeGeneration
      controller.leave { [weak self, weak controller] in
        guard let self, let controller, self.viewer == id, self.controller === controller,
          self.resumeGeneration == departureGeneration, self.suspended, !self.visible,
          UIApplication.shared.applicationState == .active else { return }
        if action == "screenshot" {
          if let dataUrl { self.emit("workspace", stream: "screenshot", data: dataUrl) }
          return
        }
        // Tools: hand the visible-viewport capture to the sheet before opening it.
        if let dataUrl { self.emit("workspace", stream: "capture", data: dataUrl) }
        self.emit("workspace", stream: "tools", data: String(expanded))
      }
    }
  }
  private func emit(_ type: String, stream: String = "", data: String? = nil) {
    guard let viewer else { return }
    var value: [String: Any] = ["type": type, "viewerId": viewer, "streamId": stream]
    if let data { value["data"] = data }; event(value)
  }
  private func diagnostic(_ level: String, _ code: String) {
    guard let viewer, diagnosticCount < 128 else { return }; diagnosticCount += 1
    event(["type": "diagnostic", "viewerId": viewer, "streamId": "", "source": "amble-mobile", "level": level, "code": code])
  }
  private func suspend(preserveDocument: Bool = false, authenticationDeparture: Bool = false) {
    guard viewer != nil else { return }
    let authDeparture = authenticationDeparture && controller?.authenticationDeparture == true
    suspended = true; awaitingResume = false; pendingStatus = nil; recoveryDeadline = nil
    hold.end()
    resumeGeneration += 1
    controller?.setSuspended(true, preserveDocument: preserveDocument, authDeparture: authDeparture); gateway?.suspend()
    emit(authDeparture ? "authSuspended" : "suspended", stream: String(resumeGeneration))
  }
  private func requestResume() {
    guard viewer != nil, suspended, visible, UIApplication.shared.applicationState == .active else { return }
    awaitingResume = true
    if recoveryDeadline == nil { recoveryDeadline = Date().addingTimeInterval(60); resumeGeneration += 1 }
    emit(controller?.authenticationDeparture == true ? "authResume" : "reconnect", stream: String(resumeGeneration))
  }
  /// This app build understands lost-contact holds and reports learned access denials.
  func allowContactHold(id: String) { if id == viewer { holdAllowed = true } }

  /// The app learned that the host denied access: this is never treated as a connection drop.
  func accessDenied(id: String) {
    guard id == viewer, let controller else { return }
    // Discard device access at once; ordinary recovery then asks the host again.
    if controller.holdsDeviceAccess || hold.held { suspend(); requestResume() }
    else { controller.loseAccess() }
  }

  /// Keep an on-screen document with device access for a bounded time after contact is lost.
  private func beginHold(id: String, lostAt: Date) -> Bool {
    guard let controller, PreviewContactHold.eligible(
      allowed: holdAllowed, deviceAccess: controller.holdsDeviceAccess,
      onScreen: visible && !suspended && UIApplication.shared.applicationState != .background,
      accessLost: controller.accessLost, departing: controller.ownsDeparture) else { return false }
    pendingStatus = nil; resumeGeneration += 1
    let generation = resumeGeneration
    hold.begin(generation: generation, lostAt: lostAt)
    gateway?.suspend(); controller.setContactHeld(true)
    emit("hold", stream: String(generation))
    DispatchQueue.main.asyncAfter(deadline: .now() + hold.remaining(now: Date())) { [weak self] in
      guard let self, self.viewer == id, self.hold.generation == generation else { return }
      self.close(id: id, reason: "PREVIEW_DISCONNECTED")
    }
    return true
  }

  private func boundInactiveDeparture() {
    departureGeneration += 1
    let token = departureGeneration
    DispatchQueue.main.asyncAfter(deadline: .now() + PreviewDeparture.limit) { [weak self] in
      guard let self, self.departureGeneration == token, UIApplication.shared.applicationState != .active else { return }
      self.diagnostic("error", "RUNTIME_CAPABILITY_DENIED"); self.suspend()
    }
  }

  func resume(id: String, generation: Int) {
    if id == viewer, hold.held {
      // Only a fresh authorization for this exact hold, inside its limit, reopens host streams.
      guard UIApplication.shared.applicationState != .background, Date() < expiry,
        hold.restore(generation: generation, now: Date()) else { return }
      pendingStatus = nil; gateway?.resume(); controller?.setContactHeld(false)
      return
    }
    guard id == viewer, generation == resumeGeneration, suspended, awaitingResume, visible,
      UIApplication.shared.applicationState == .active, Date() < expiry else { return }
    suspended = false; awaitingResume = false; pendingStatus = nil; recoveryDeadline = nil
    gateway?.resume(); controller?.setSuspended(false)
  }
  func statusFresh(id: String, generation: Int) {
    if id == viewer, !suspended, pendingStatus?.id == generation { pendingStatus = nil; controller?.restoreAccess() }
  }
  func updateLeaseExpiry(id: String, expiresAt: Double) {
    let now = Date()
    let remaining = expiresAt / 1000 - now.timeIntervalSince1970
    guard id == viewer, now < expiry, expiresAt.isFinite, remaining > 0, remaining <= 86400 else { return }
    expiry = Date(timeIntervalSince1970: expiresAt / 1000)
  }
  func authPrompt(id: String, json: String) { if id == viewer { controller?.authPrompt(json) } }
  func authRetire(id: String, scope: String) { if id == viewer { controller?.authRetire(scope) } }
  func authLaunch(id: String, json: String, completion: @escaping (Bool) -> Void) { guard id == viewer, !suspended, !hold.held, let controller else { completion(false); return }; controller.authLaunch(json, completion: completion) }
  func authComplete(id: String, json: String, completion: @escaping (Bool) -> Void) { guard id == viewer, !suspended, !hold.held, let controller else { completion(false); return }; controller.authComplete(json, completion: completion) }
  private func tick() {
    guard let id = viewer else { return }
    if Date() >= expiry { close(id: id, reason: "PREVIEW_SESSION_EXPIRED"); return }
    if hold.held {
      // Repeated ticks drive the app's status retries for the held generation.
      if hold.expired(now: Date()) { close(id: id, reason: "PREVIEW_DISCONNECTED") }
      else { emit("resume", stream: String(resumeGeneration)) }
      return
    }
    if let deadline = recoveryDeadline, Date() >= deadline { close(id: id, reason: "PREVIEW_DISCONNECTED"); return }
    if suspended { if awaitingResume { requestResume() }; return }
    if let pending = pendingStatus {
      if Date().timeIntervalSince(pending.time) >= 10, !beginHold(id: id, lostAt: pending.time) { suspend(); requestResume() }
      return
    }
    sequence += 1; pendingStatus = (sequence, Date()); emit("status", stream: String(sequence))
  }
  func close(id: String, reason: String) {
    guard id == viewer else { return }
    state = reason == "PREVIEW_ACCESS_REVOKED" ? "revoked" : "disconnected"; code = reason
    timer?.invalidate(); timer = nil
    hold.end(); departureGeneration += 1
    gateway?.close(); gateway = nil; controller?.stop(); controller = nil
    emit("closedViewer"); viewer = nil; visible = false
    let callback = opening; opening = nil; callback?(.failure(PreviewFailure(reason)))
  }
  func dispose() { if let id = viewer { close(id: id, reason: "PREVIEW_DISCONNECTED") } }
  func viewerState(id: String) -> [String: Any] {
    guard id == statusOwner else { return ["state": "disconnected", "code": "PREVIEW_VIEWER_CLOSED"] }
    var result: [String: Any] = ["state": state]; if let code { result["code"] = code }; return result
  }
  func startStream(_ id: String) { gateway?.startStream(id) }
  func credit(_ id: String, _ bytes: Int) { gateway?.credit(id, bytes) }
  func closeStream(_ id: String) { gateway?.closeStream(id) }
  func write(_ id: String, _ data: String, completion: @escaping (Result<Void, Error>) -> Void) {
    guard let gateway else { completion(.failure(PreviewFailure("PREVIEW_VIEWER_CLOSED"))); return }
    gateway.write(id, data, completion: completion)
  }
}
