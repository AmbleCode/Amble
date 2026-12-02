import UIKit
import WebKit
import CoreLocation

/// UI/OS adapter for one private WebView's geolocation request (ADR-0019 addendum
/// 2026-11-25). On iOS 27 WebKit asks Amble first; Amble asks the person before any
/// OS permission. The answer belongs only to this viewer and is never persisted.
final class PreviewLocationPermissions: NSObject, CLLocationManagerDelegate {
  private let origin: URL
  private let label: String
  private let active: () -> Bool
  private let presenter: () -> UIViewController?
  private let changed: () -> Void
  private let denied: () -> Void
  private var policy: PreviewLocationPolicy
  private let systemPrompt = PreviewMediaSystemPrompt(active: { UIApplication.shared.applicationState == .active })
  private let statusReader = CLLocationManager()
  private var manager: CLLocationManager?
  private var osComplete: ((Bool) -> Void)?
  private var alert: UIAlertController?
  private var consentTimeout: DispatchWorkItem?
  private var reply: ((WKPermissionDecision) -> Void)?
  private var token = 0

  var hasGrantedLocation: Bool { policy.hasGrantedLocation }
  var systemPromptPending: Bool { systemPrompt.waiting }

  init(origin: URL, label: String, active: @escaping () -> Bool, presenter: @escaping () -> UIViewController?, changed: @escaping () -> Void, denied: @escaping () -> Void) {
    self.origin = origin; self.label = label; self.active = active; self.presenter = presenter
    self.changed = changed; self.denied = denied
    self.policy = PreviewLocationPolicy(origin: origin)
    super.init()
  }

  func request(origin candidate: WKSecurityOrigin, frame: WKFrameInfo, reply: @escaping (WKPermissionDecision) -> Void) {
    guard let requested = Self.url(candidate), let frameOrigin = Self.url(frame.securityOrigin),
      PreviewLocationPolicy.sameOrigin(origin, frameOrigin) else {
      denied(); reply(.deny); return
    }
    let next = policy.begin(candidate: requested, canPrompt: active() && self.reply == nil, canReuse: active())
    if next == PreviewLocationPolicy.reuse {
      // The viewer already answered. The OS remains the second boundary: if the person
      // revoked location in Settings, this viewer does not silently keep the old answer.
      guard statusReader.authorizationStatus == .authorizedWhenInUse || statusReader.authorizationStatus == .authorizedAlways else {
        denied(); reply(.deny); return
      }
      reply(.grant); return
    }
    guard next > 0 else {
      denied(); reply(.deny); return
    }
    self.reply = reply; token = next
    ask()
  }

  /// Lifecycle withdrawal: dismiss the consent sheet and answer WebKit exactly once. An OS
  /// prompt that is already showing cannot be cancelled, so its late result is ignored.
  func cancel() {
    policy.cancel()
    dismissConsent()
    finish(.deny, diagnose: true)
  }

  func becameActive() { systemPrompt.becameActive() }

  private func ask() {
    guard active(), let host = presenter(), host.presentedViewController == nil else {
      finish(.deny, diagnose: true); return
    }
    let prompt = UIAlertController(
      title: "Allow \(label) to use this device’s location?",
      message: "This preview may use your location until you leave. A lost connection keeps it for up to 60 seconds. Stop device access closes the preview. Navigating, refreshing or backgrounding also resets a preview that used location; unsaved changes may be lost.",
      preferredStyle: .alert
    )
    prompt.addAction(UIAlertAction(title: "Deny", style: .cancel) { [weak self] _ in self?.finish(.deny, diagnose: true) })
    prompt.addAction(UIAlertAction(title: "Allow location", style: .default) { [weak self] _ in self?.authorize() })
    alert = prompt
    let timeout = DispatchWorkItem { [weak self] in self?.finish(.deny, diagnose: true) }
    consentTimeout = timeout
    DispatchQueue.main.asyncAfter(deadline: .now() + 60, execute: timeout)
    host.present(prompt, animated: true)
  }

  private func authorize() {
    dismissConsent()
    guard policy.current(token, active: active()) else { finish(.deny, diagnose: true); return }
    guard Self.hasPurposeString() else { finish(.deny, diagnose: true); return }
    switch statusReader.authorizationStatus {
    case .authorizedWhenInUse, .authorizedAlways:
      grant()
    case .notDetermined:
      guard CLLocationManager.locationServicesEnabled() else { finish(.deny, diagnose: true); return }
      requestSystem()
    case .denied, .restricted:
      finish(.deny, diagnose: true)
    @unknown default:
      finish(.deny, diagnose: true)
    }
  }

  private func requestSystem() {
    let manager = self.manager ?? CLLocationManager()
    manager.delegate = self
    self.manager = manager
    systemPrompt.request(operation: { [weak self] complete in
      self?.osComplete = complete
      manager.requestWhenInUseAuthorization()
    }, reply: { [weak self] allowed in
      guard let self else { return }
      if allowed { self.grant() } else { self.finish(.deny, diagnose: true) }
    })
  }

  private func grant() {
    guard policy.grant(token, allowed: true, active: active()) else { finish(.deny, diagnose: true); return }
    finish(.grant, diagnose: false, changed: true)
  }

  /// Answers WebKit once. A late OS callback after cancellation finds no reply and is ignored.
  private func finish(_ decision: WKPermissionDecision, diagnose: Bool, changed: Bool = false) {
    guard let answer = reply else { return }
    if decision != .grant { policy.cancel() }
    reply = nil
    dismissConsent()
    if diagnose { denied() }
    if changed { self.changed() }
    answer(decision)
  }

  private func dismissConsent() {
    consentTimeout?.cancel(); consentTimeout = nil
    let prompt = alert; alert = nil
    prompt?.dismiss(animated: false)
  }

  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    guard let complete = osComplete else { return }
    switch manager.authorizationStatus {
    case .authorizedWhenInUse, .authorizedAlways:
      osComplete = nil; complete(true)
    case .denied, .restricted:
      osComplete = nil; complete(false)
    case .notDetermined:
      break
    @unknown default:
      osComplete = nil; complete(false)
    }
  }

  private static func hasPurposeString() -> Bool {
    guard let purpose = Bundle.main.object(forInfoDictionaryKey: "NSLocationWhenInUseUsageDescription") as? String else {
      return false
    }
    return !purpose.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
  }

  private static func url(_ origin: WKSecurityOrigin) -> URL? {
    var components = URLComponents()
    components.scheme = origin.protocol; components.host = origin.host
    if origin.port != 0 { components.port = origin.port }
    return components.url
  }
}
