import UIKit
import WebKit
import AuthenticationServices

/// A single fixed, isolated-world completion predicate; no general generated-app IPC.
@MainActor final class PreviewAuthenticationUi: NSObject, WKScriptMessageHandlerWithReply, ASWebAuthenticationPresentationContextProviding {
  private weak var browser: WKWebView?
  private weak var owner: UIViewController?
  private let origin: URL
  private let active: () -> Bool
  private let granted: () -> Bool
  private let event: (String, String, String?) -> Void
  private let world = WKContentWorld.world(name: "amble.preview-authentication")
  private let permits = PreviewAuthentication()
  private var generation = 0
  private var executionRevision = 0
  private var document: String?
  private var request: String?
  private var attempt: String?
  private var cancelledAttempt: String?
  private var retired = false
  private var execution: String?
  private var promptKey: String?
  private var deadline: Double = 0
  private var departed = false
  private var closed = false
  private var session: ASWebAuthenticationSession?
  private weak var anchor: UIWindow?
  private var dialog: UIAlertController?
  private var now: Double { Date().timeIntervalSince1970 * 1000 }
  var ownedDeparture: Bool { !closed && departed && document != nil && !granted() && now < deadline }
  init(browser: WKWebView, owner: UIViewController, origin: URL, active: @escaping () -> Bool, granted: @escaping () -> Bool, event: @escaping (String, String, String?) -> Void) {
    self.browser = browser; self.owner = owner; self.origin = origin; self.active = active; self.granted = granted; self.event = event
    super.init()
    browser.configuration.userContentController.addScriptMessageHandler(self, contentWorld: world, name: "amblePreviewAuthPermit")
  }
  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
    // Native frame/guest/foreground checks precede bounded payload parsing.
    let exact = !closed && message.webView === browser && message.frameInfo.isMainFrame && active() && !granted() && document != nil && (attempt != nil || cancelledAttempt != nil)
      && message.frameInfo.securityOrigin.protocol == origin.scheme && message.frameInfo.securityOrigin.host == origin.host
      && message.frameInfo.securityOrigin.port == (origin.port ?? 443)
    guard exact, execution != nil, let raw = message.body as? String, raw.utf8.count <= 128 else { replyHandler("", nil); return }
    replyHandler(permits.consume(raw, exactFrame: exact, foreground: active(), granted: granted(), generation: executionRevision, now: now) ? raw : "", nil)
  }
  func intercept(_ url: URL?, mainFrame: Bool) -> Bool {
    guard mainFrame, let url, let intent = PreviewAuthentication.intent(url, origin: origin) else { return false }
    guard !closed, active(), !granted(), let browser else { return true }
    retire(); generation += 1; let captured = generation; request = intent.request
    let script = "const key='__amblePreviewAuthDocument';if(!Object.prototype.hasOwnProperty.call(window,key)){const bytes=crypto.getRandomValues(new Uint8Array(16));Object.defineProperty(window,key,{value:Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join(''),configurable:false});}return window[key];"
    browser.callAsyncJavaScript(script, arguments: [:], in: nil, in: world) { [weak self, weak browser] result in
      guard let self, !self.closed, self.browser === browser, self.generation == captured, self.active(), !self.granted(),
        case .success(let raw) = result, let nonce = raw as? String, PreviewAuthentication.id(nonce) else { return }
      self.document = nonce
      self.installExecution { [weak self] in
        guard let self, let data = try? JSONSerialization.data(withJSONObject: ["providerId": intent.provider, "appAttemptId": intent.request, "documentId": nonce]), let json = String(data: data, encoding: .utf8) else { return }; self.event("authIntent", "", json)
      }
    }
    return true
  }
  private func payload(_ raw: String, bound: Int = 3072) -> [String: Any]? {
    guard raw.utf8.count <= bound, let data = raw.data(using: .utf8), let value = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
      !closed, let document, value["documentId"] as? String == document else { return nil }
    return value
  }
  func prompt(_ raw: String) {
    guard let value = payload(raw, bound: 2048), let phase = value["phase"] as? String else { return }
    if phase == "ready" {
      guard !retired, let id = value["attemptId"] as? String, PreviewAuthentication.id(id), let proposed = value["localDeadlineAt"] as? Double, proposed > now, proposed - now <= 180000 else { return }
      deadline = id == attempt ? min(deadline, proposed) : proposed; attempt = id
    }
    guard active(), phase != "idle", phase != "unavailable", let text = value["message"] as? String, text.utf8.count <= 1024 else { dismiss(); return }
    let hostname = value["hostname"] as? String
    let key = [document ?? "", request ?? "", attempt ?? "", phase, text, hostname ?? ""].joined(separator: "\u{0}")
    if promptKey == key, dialog?.presentingViewController != nil { return }
    dismiss(); promptKey = key
    let alert = UIAlertController(title: "App sign-in", message: text + (hostname.map { "\n" + $0 } ?? ""), preferredStyle: .alert)
    if phase == "ready" { alert.addAction(UIAlertAction(title: "Continue sign-in", style: .default) { [weak self] _ in guard let self, let id = self.attempt else { return }; self.event("authContinue", id, nil) }) }
    if phase == "ready" || phase == "waiting" { alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { [weak self] _ in guard let self, let id = self.attempt else { return }; self.event("authCancel", id, nil) }) }
    else { alert.addAction(UIAlertAction(title: "OK", style: .default)) }
    dialog = alert; owner?.present(alert, animated: true)
  }
  func launch(_ raw: String, completion: @escaping (Bool) -> Void) {
    guard let value = payload(raw), active(), !granted(), let id = attempt, value["attemptId"] as? String == id, now < deadline,
      let rawURL = value["url"] as? String, let url = URL(string: rawURL), PreviewAuthentication.publicLaunch(url), let window = owner?.view.window,
      var components = URLComponents(url: url, resolvingAgainstBaseURL: false) else { completion(false); return }
    components.queryItems = (components.queryItems ?? []).filter { $0.name != "amble_return" } + [URLQueryItem(name: "amble_return", value: "amble://preview-auth/return?attempt=\(id)")]
    guard let target = components.url else { completion(false); return }
    let captured = generation; anchor = window; departed = true
    let session = ASWebAuthenticationSession(url: target, callbackURLScheme: "amble") { [weak self] returned, error in
      DispatchQueue.main.async {
        guard let self, !self.closed, self.generation == captured, self.attempt == id, self.ownedDeparture else { return }
        self.session = nil
        if let returned, PreviewAuthentication.deviceReturn(returned) == id { self.event("authReturn", id, nil) }
        else { self.event("authCancel", id, nil) }
      }
    }
    session.presentationContextProvider = self; self.session = session
    guard session.start() else { self.session = nil; departed = false; completion(false); return }
    completion(true)
  }
  func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor { anchor ?? ASPresentationAnchor() }
  func suspend(retain: Bool) { dismiss(); retireExecution(); if !retain { retire() } }
  func authorized() { if ownedDeparture && active() && !granted() { installExecution { [weak self] in self?.event("authAuthorized", "", nil) } } }
  func complete(_ raw: String, completion done: @escaping (Bool) -> Void) {
    guard let value = payload(raw), active(), !granted(), let id = value["attemptId"] as? String,
      let request, let document, now < deadline, let signal = value["signal"] as? [String: Any], signal["version"] as? Int == 1,
      signal["appAttemptId"] as? String == request, let outcome = signal["outcome"] as? String, ["returned", "cancelled"].contains(outcome),
      id == attempt || (outcome == "cancelled" && id == cancelledAttempt),
      let completion = signal["completion"] as? [String: String], let mode = completion["mode"], ["event", "navigate"].contains(mode), let path = completion["path"], PreviewAuthentication.path(path),
      let proposed = value["localDeadlineAt"] as? Double, proposed > now, proposed - now <= 180000, let browser,
      let data = try? JSONSerialization.data(withJSONObject: signal), let json = String(data: data, encoding: .utf8) else { done(false); return }
    if outcome == "cancelled", id == cancelledAttempt, execution == nil {
      installExecution({ [weak self] in guard let self else { done(false); return }; self.complete(raw, completion: done) }, failure: { done(false) }); return
    }
    guard let execution else { done(false); return }
    deadline = min(deadline, proposed); let captured = generation; let executionId = executionRevision; let ticket = permits.issue(generation: executionRevision, deadline: deadline)
    let effect = mode == "event" ? "window.dispatchEvent(new CustomEvent('amble:preview-auth',{detail:\(json)}));" : "const u=new URL(path,location.origin);u.searchParams.set('request',request);u.searchParams.set('outcome',outcome);location.assign(u.href);"
    let script = "const valid=()=>location.origin===origin&&window.__amblePreviewAuthDocument===document&&window.__amblePreviewAuthExecution?.nonce===execution&&window.__amblePreviewAuthExecution?.generation===generation&&Date.now()<deadline;if(!valid())return false;const accepted=await window.webkit.messageHandlers.amblePreviewAuthPermit.postMessage(ticket);if(accepted!==ticket||!valid())return false;\(effect)return true;"
    browser.callAsyncJavaScript(script, arguments: ["origin": origin.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/")), "document": document, "execution": execution, "generation": executionId, "deadline": deadline, "ticket": ticket, "path": path, "request": request, "outcome": outcome], in: nil, in: world) { [weak self, weak browser] result in
      guard let self, !self.closed, self.browser === browser, self.generation == captured, self.executionRevision == executionId, self.execution == execution, self.active(), self.now < self.deadline, case .success(let raw) = result, let accepted = raw as? Bool else { done(false); return }
      if accepted, id == self.cancelledAttempt { self.cancelledAttempt = nil; self.deadline = 0; self.departed = false; self.retireExecution() }
      done(accepted)
    }
  }
  func documentChanged() { retire(); event("authDocumentChanged", "", nil) }
  private func installExecution(_ ready: @escaping () -> Void, failure: @escaping () -> Void = {}) {
    guard let browser, let document else { failure(); return }; let captured = generation; executionRevision += 1; let executionId = executionRevision; let nonce = UUID().uuidString.replacingOccurrences(of: "-", with: ""); execution = nonce
    let script = "if(window.__amblePreviewAuthDocument!==document)return false;const old=window.__amblePreviewAuthExecution;if(old&&old.generation>generation)return false;window.__amblePreviewAuthExecution={generation,nonce};return true;"
    browser.callAsyncJavaScript(script, arguments: ["document": document, "generation": executionId, "nonce": nonce], in: nil, in: world) { [weak self, weak browser] result in
      guard let self, !self.closed, self.browser === browser, self.generation == captured, self.executionRevision == executionId, self.execution == nonce, self.document == document, self.active(), !self.granted(), case .success(let accepted) = result, accepted as? Bool == true else { failure(); return }; ready()
    }
  }
  private func retireExecution() {
    permits.retire(); executionRevision += 1; if let browser, let document, let execution { browser.callAsyncJavaScript("if(window.__amblePreviewAuthDocument===document&&window.__amblePreviewAuthExecution?.nonce===nonce)window.__amblePreviewAuthExecution.nonce=null;", arguments: ["document": document, "nonce": execution], in: nil, in: world, completionHandler: nil) }; execution = nil
  }
  func retire(_ raw: String) {
    guard let value = payload(raw, bound: 1024), value["appAttemptId"] as? String == request,
      value["attemptId"] == nil || value["attemptId"] as? String == attempt || value["attemptId"] as? String == cancelledAttempt else { return }
    retireExecution(); retired = true
    let notify = value["cancelledNotification"] as? Bool == true && attempt != nil && now < deadline
    cancelledAttempt = notify ? attempt : nil; attempt = nil
    if !notify { deadline = 0; departed = false }
    session?.cancel(); session = nil
  }
  private func dismiss() { dialog?.dismiss(animated: false); dialog = nil; promptKey = nil }
  func retire() { retireExecution(); generation += 1; document = nil; request = nil; attempt = nil; cancelledAttempt = nil; retired = false; deadline = 0; departed = false; session?.cancel(); session = nil; dismiss() }
  func close() { retire(); closed = true; browser?.configuration.userContentController.removeScriptMessageHandler(forName: "amblePreviewAuthPermit", contentWorld: world) }
}
