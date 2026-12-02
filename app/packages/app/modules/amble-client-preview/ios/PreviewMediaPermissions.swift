import UIKit
import WebKit
import AVFoundation

/// UI/OS adapter for one private WebView. Amble's scanner and voice permissions are not consent.
final class PreviewMediaPermissions {
  private let origin: URL
  private let label: String
  private let active: () -> Bool
  private let presenter: () -> UIViewController?
  private let changed: () -> Void
  private let denied: () -> Void
  private weak var alert: UIAlertController?
  private var consentTimeout: DispatchWorkItem?
  private let systemPrompt = PreviewMediaSystemPrompt(active: { UIApplication.shared.applicationState == .active })
  var systemPromptPending: Bool { systemPrompt.waiting }
  private lazy var authorization = PreviewMediaAuthorization(origin: origin, ports: .init(
    active: { [weak self] in self?.active() == true },
    consent: { [weak self] resources, reply in self?.ask(resources, reply: reply) },
    cancelConsent: { [weak self] in self?.dismissConsent() },
    systemPermission: { [weak self] resource, reply in self?.requestSystemPermission(resource, reply: reply) },
    granted: { [weak self] in self?.changed() },
    denied: { [weak self] in self?.denied() }
  ))

  init(origin: URL, label: String, active: @escaping () -> Bool, presenter: @escaping () -> UIViewController?, changed: @escaping () -> Void, denied: @escaping () -> Void) {
    self.origin = origin; self.label = label; self.active = active; self.presenter = presenter
    self.changed = changed; self.denied = denied
  }

  var hasGrantedMedia: Bool { authorization.hasGrantedMedia }

  func request(origin: WKSecurityOrigin, frame: WKFrameInfo, type: WKMediaCaptureType, reply: @escaping (WKPermissionDecision) -> Void) {
    let resources: [PreviewMediaResource]
    switch type {
    case .camera: resources = [.camera]
    case .microphone: resources = [.microphone]
    case .cameraAndMicrophone: resources = [.camera, .microphone]
    @unknown default: denied(); reply(.deny); return
    }
    guard let candidate = Self.url(origin), let frameOrigin = Self.url(frame.securityOrigin) else {
      denied(); reply(.deny); return
    }
    authorization.request(origin: candidate, frameOrigin: frameOrigin, resources: resources) {
      reply($0 ? .grant : .deny)
    }
  }

  func cancel() { authorization.cancel() }

  // iOS can complete a permission prompt before reporting didBecomeActive. Never
  // grant WebKit while inactive; the OS prompt is an owned departure, not backgrounding.
  func becameActive() {
    systemPrompt.becameActive()
  }

  private func ask(_ resources: [PreviewMediaResource], reply: @escaping (Bool) -> Void) {
    guard active(), let presenter = presenter(), presenter.presentedViewController == nil else { reply(false); return }
    let names = resources.map(\.rawValue).joined(separator: " and ")
    let prompt = UIAlertController(
      title: "Allow \(label) to use this device’s \(names)?",
      message: "This preview may use these resources until you leave. A lost connection keeps them for up to 60 seconds. Stop device access closes the preview. Navigating, refreshing or backgrounding also resets a preview that used camera or microphone; unsaved changes may be lost.",
      preferredStyle: .alert
    )
    prompt.addAction(UIAlertAction(title: "Deny", style: .cancel) { _ in reply(false) })
    prompt.addAction(UIAlertAction(title: "Allow \(names)", style: .default) { _ in reply(true) })
    alert = prompt
    let timeout = DispatchWorkItem { [weak self] in self?.authorization.cancel() }
    consentTimeout = timeout
    DispatchQueue.main.asyncAfter(deadline: .now() + 60, execute: timeout)
    presenter.present(prompt, animated: true)
  }

  private func dismissConsent() {
    consentTimeout?.cancel(); consentTimeout = nil
    let prompt = alert; alert = nil
    prompt?.dismiss(animated: false)
  }

  private static func url(_ origin: WKSecurityOrigin) -> URL? {
    var components = URLComponents()
    components.scheme = origin.protocol; components.host = origin.host
    if origin.port != 0 { components.port = origin.port }
    return components.url
  }

  private func requestSystemPermission(_ resource: PreviewMediaResource, reply: @escaping (Bool) -> Void) {
    let key = resource == .camera ? "NSCameraUsageDescription" : "NSMicrophoneUsageDescription"
    guard let purpose = Bundle.main.object(forInfoDictionaryKey: key) as? String,
      !purpose.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { reply(false); return }
    let type: AVMediaType = resource == .camera ? .video : .audio
    switch AVCaptureDevice.authorizationStatus(for: type) {
    case .authorized: reply(true)
    case .notDetermined:
      systemPrompt.request(operation: { complete in
        AVCaptureDevice.requestAccess(for: type) { allowed in
          DispatchQueue.main.async { complete(allowed) }
        }
      }, reply: reply)
    case .restricted, .denied: reply(false)
    @unknown default: reply(false)
    }
  }

  /// Playback suspension alone does not stop capture. Use WebKit's native capture-stop APIs.
  static func stopCapture(_ browser: WKWebView) {
    browser.setCameraCaptureState(.none, completionHandler: nil)
    browser.setMicrophoneCaptureState(.none, completionHandler: nil)
  }
}
