import AVFAudio
import CallKit
import Foundation
import PushKit
import StoreKit

/// A Bot ringing a closed phone: the relay's VoIP push becomes a system incoming call, and
/// answering hands the existing voice-call path a request in the same shape Siri uses.
///
/// Built only into a `LYRE_BOT_CALL_PUSH=1` build. App Review 2.5.4: a build without the flag
/// never registers, never reports and declares no `voip` background mode.
///
/// Main queue only: PushKit and CallKit callbacks are delivered there, and the CallKit provider
/// and registry are created there.
/// Portions Copyright (c) 2026 kaishi00 (MIT). See legal/third-party-notices.txt.
final class AmbleVoIPPush: NSObject {
  /// The keys the JavaScript call path already reads (`phone-calls/model.ts`).
  private enum Keys {
    static let request = "amble.botCall.request"
    static let audio = "amble.botCall.audio"
    static let started = "amble.botCall.voiceStarted"
    static let appEnded = "amble.botCall.voiceEnded"
    static let systemEnded = "amble.botCall.callEnded"
    static let voipToken = "amble.botCall.voipToken"
  }

  /// How long a call rings before it counts as missed.
  private static let ringFor: TimeInterval = 45
  /// A push older than this no longer rings.
  private static let lateAfter: TimeInterval = 90

  private let enabled: Bool
  private var registry: PKPushRegistry?
  private var provider: CXProvider?
  private var current: Ringing?
  private var timeout: DispatchWorkItem?
  private var voiceObserver: NSObjectProtocol?

  var onEvent: ((String, [String: Any]) -> Void)?
  var onRingingChanged: ((Bool) -> Void)?

  /// The PushKit token, kept in user defaults so a relaunch knows it before PushKit answers.
  var token: String? { UserDefaults.standard.string(forKey: Keys.voipToken) }

  private struct Ringing {
    let id: UUID
    let botId: String
    let agentId: String
    let requestId: String
    var answered = false
  }

  private struct IncomingCall {
    let requestId: String
    let botId: String
    let agentId: String
    let name: String
    let expiresAt: Date?
    let sentAt: Date?

    static func parse(_ raw: [AnyHashable: Any]) -> IncomingCall? {
      let payload = (raw["data"] as? [AnyHashable: Any]) ?? raw
      guard
        let requestId = payload["requestId"] as? String,
        requestId.count >= 8, requestId.count <= 64,
        requestId.allSatisfy({ $0.isLetter || $0.isNumber || $0 == "-" }),
        let botId = payload["botId"] as? String,
        !botId.isEmpty, botId.count <= 200,
        let agentId = payload["agentId"] as? String,
        !agentId.isEmpty, agentId.count <= 200
      else { return nil }
      let name = (payload["name"] as? String).flatMap { value -> String? in
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty || trimmed.count > 80 ? nil : trimmed
      }
      return IncomingCall(
        requestId: requestId, botId: botId, agentId: agentId, name: name ?? "Amble",
        expiresAt: (payload["expiresAt"] as? Double).map { Date(timeIntervalSince1970: $0 / 1000) },
        sentAt: (payload["sentAt"] as? Double).map { Date(timeIntervalSince1970: $0 / 1000) })
    }

    func rings(at now: Date) -> Bool {
      if let sentAt, now.timeIntervalSince(sentAt) > AmbleVoIPPush.lateAfter { return false }
      if let expiresAt, expiresAt <= now { return false }
      return true
    }
  }

  init(enabled: Bool) {
    self.enabled = enabled
    super.init()
    guard enabled else { return }
    let configuration = CXProviderConfiguration()
    configuration.supportsVideo = false
    configuration.maximumCallGroups = 1
    configuration.maximumCallsPerCallGroup = 1
    configuration.supportedHandleTypes = [.generic]
    configuration.includesCallsInRecents = true
    let provider = CXProvider(configuration: configuration)
    provider.setDelegate(self, queue: .main)
    self.provider = provider
    voiceObserver = NotificationCenter.default.addObserver(
      forName: UserDefaults.didChangeNotification, object: UserDefaults.standard, queue: .main
    ) { [weak self] _ in
      self?.endIfVoiceEnded()
    }
  }

  deinit {
    if let voiceObserver { NotificationCenter.default.removeObserver(voiceObserver) }
  }

  var isRinging: Bool { current != nil }

  /// Registers for VoIP pushes. CallKit is not offered in China's App Store storefront, so there
  /// the phone never registers and calls keep arriving as ordinary notifications.
  func startIfEnabled() {
    guard enabled, registry == nil else { return }
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      Task { @MainActor in
        let country = await Storefront.current?.countryCode
        guard country?.uppercased() != "CHN" else { return }
        DispatchQueue.main.async { self.register() }
      }
    }
  }

  private func register() {
    guard registry == nil else { return }
    let registry = PKPushRegistry(queue: .main)
    registry.delegate = self
    registry.desiredPushTypes = [.voIP]
    self.registry = registry
  }

  /// Ends the system call because Amble's own voice call ended (or CarPlay asked).
  func endCallFromApp() {
    guard let call = current else { return }
    finish(call.id, reason: .remoteEnded)
  }

  private func endIfVoiceEnded() {
    guard let call = current,
          UserDefaults.standard.string(forKey: Keys.appEnded) == call.id.uuidString
    else { return }
    finish(call.id, reason: .remoteEnded)
  }

  private func finish(_ id: UUID, reason: CXCallEndedReason) {
    guard current?.id == id else { return }
    timeout?.cancel()
    timeout = nil
    current = nil
    onRingingChanged?(false)
    provider?.reportCall(with: id, endedAt: Date(), reason: reason)
    onEvent?("onCallEnded", ["callId": id.uuidString])
  }

  /// Reports one incoming call; every VoIP push must report one, or iOS stops delivering them.
  private func report(_ call: IncomingCall, completion: @escaping () -> Void) {
    guard let provider else {
      completion()
      return
    }
    let id = UUID()
    let update = CXCallUpdate()
    update.localizedCallerName = call.name
    update.hasVideo = false
    update.supportsHolding = false
    update.supportsGrouping = false
    update.supportsUngrouping = false
    update.supportsDTMF = false
    update.remoteHandle = CXHandle(type: .generic, value: call.botId)
    provider.reportNewIncomingCall(with: id, update: update) { [weak self] error in
      completion()
      DispatchQueue.main.async {
        guard let self, error == nil else { return }
        guard self.current == nil else {
          // A second push while one rings is a busy call, not a second ring.
          self.finish(id, reason: .unanswered)
          return
        }
        self.current = Ringing(
          id: id, botId: call.botId, agentId: call.agentId, requestId: call.requestId)
        self.onRingingChanged?(true)
        let timeout = DispatchWorkItem { [weak self] in
          guard let self, self.current?.id == id, self.current?.answered == false else { return }
          self.finish(id, reason: .unanswered)
        }
        self.timeout = timeout
        DispatchQueue.main.asyncAfter(deadline: .now() + AmbleVoIPPush.ringFor, execute: timeout)
      }
    }
  }

  /// A push that cannot ring still reports, then ends at once.
  private func reportAndEnd(_ call: IncomingCall) {
    guard let provider else { return }
    let id = UUID()
    let update = CXCallUpdate()
    update.localizedCallerName = call.name
    update.hasVideo = false
    update.supportsHolding = false
    update.supportsGrouping = false
    update.supportsUngrouping = false
    update.supportsDTMF = false
    provider.reportNewIncomingCall(with: id, update: update) { _ in
      provider.reportCall(with: id, endedAt: Date(), reason: .unanswered)
    }
  }
}

extension AmbleVoIPPush: PKPushRegistryDelegate {
  func pushRegistry(
    _ registry: PKPushRegistry, didUpdate credentials: PKPushCredentials,
    for type: PKPushType
  ) {
    let token = credentials.token.map { String(format: "%02x", $0) }.joined()
    guard type == .voIP, !token.isEmpty else { return }
    UserDefaults.standard.set(token, forKey: Keys.voipToken)
    onEvent?("onVoIPToken", ["token": token])
  }

  func pushRegistry(
    _ registry: PKPushRegistry, didInvalidatePushTokenFor type: PKPushType
  ) {
    guard type == .voIP else { return }
    UserDefaults.standard.removeObject(forKey: Keys.voipToken)
    onEvent?("onVoIPToken", ["token": NSNull()])
  }

  func pushRegistry(
    _ registry: PKPushRegistry, didReceiveIncomingPushWith payload: PKPushPayload,
    type: PKPushType, completion: @escaping () -> Void
  ) {
    guard type == .voIP else {
      completion()
      return
    }
    guard let call = IncomingCall.parse(payload.dictionaryPayload) else {
      // Unreadable: nothing is reported, because there is no call to name. The relay retries.
      completion()
      return
    }
    guard call.rings(at: Date()) else {
      reportAndEnd(call)
      completion()
      return
    }
    ringUnlessHeld(call, completion: completion)
  }

  /// A Focus filter may hold Bot calls (ios-bot-calls/AmbleFocusFilter.swift). The flag is read
  /// from the system again first, so a Focus that ended unnoticed does not keep holding.
  private func ringUnlessHeld(_ call: IncomingCall, completion: @escaping () -> Void) {
    let key = "amble.focus.holdCalls"
    guard UserDefaults.standard.bool(forKey: key),
          let hold = NSClassFromString("AmbleFocusHold") as? NSObject.Type
    else {
      report(call) { completion() }
      return
    }
    let decide: @convention(block) () -> Void = { [weak self] in
      DispatchQueue.main.async {
        guard let self else { return completion() }
        if UserDefaults.standard.bool(forKey: key) {
          self.reportAndEnd(call)
          completion()
        } else {
          self.report(call) { completion() }
        }
      }
    }
    hold.perform(NSSelectorFromString("refresh:"), with: decide)
  }
}

extension AmbleVoIPPush: CXProviderDelegate {
  func providerDidReset(_ provider: CXProvider) {
    guard let call = current else { return }
    timeout?.cancel()
    timeout = nil
    current = nil
    onRingingChanged?(false)
    UserDefaults.standard.set(call.id.uuidString, forKey: Keys.systemEnded)
  }

  func provider(_ provider: CXProvider, perform action: CXAnswerCallAction) {
    guard var call = current, call.id == action.callUUID else {
      action.fail()
      return
    }
    call.answered = true
    current = call
    timeout?.cancel()
    timeout = nil
    // The same request shape the Siri intent writes; the open app starts the voice call from it.
    UserDefaults.standard.set(
      [
        "botId": call.botId,
        "requestedAt": Date().timeIntervalSince1970 * 1000,
        "callId": call.id.uuidString,
      ], forKey: Keys.request)
    onEvent?("onCallAnswered", ["callId": call.id.uuidString, "botId": call.botId])
    action.fulfill()
  }

  func provider(_ provider: CXProvider, perform action: CXEndCallAction) {
    if let call = current, call.id == action.callUUID, call.answered {
      UserDefaults.standard.set(call.id.uuidString, forKey: Keys.systemEnded)
    }
    finish(action.callUUID, reason: .remoteEnded)
    action.fulfill()
  }

  func provider(_ provider: CXProvider, perform action: CXSetMutedCallAction) {
    // Refused: showing "muted" while Amble's own microphone stays on would be untrue.
    action.fail()
  }

  func provider(_ provider: CXProvider, didActivate audioSession: AVAudioSession) {
    guard let call = current else { return }
    UserDefaults.standard.set(call.id.uuidString, forKey: Keys.audio)
  }
}
