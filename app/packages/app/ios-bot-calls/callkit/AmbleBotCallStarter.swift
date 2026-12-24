import AVFAudio
import CallKit
import Foundation
import StoreKit

// The CallKit build of Call a Bot (AMBLE_BOT_CALLKIT=1, off by default): the Amble voice call is
// also a system call, with the system call screen and an entry in Phone Recents. Portions
// Copyright (c) 2026 kaishi00 (MIT).
// See legal/third-party-notices.txt.
//
// CallKit is not offered in China's App Store storefront. Not built here: tapping a Recents
// entry opens Amble but does not start the call, and the system Mute button is refused.

enum AmbleBotCallStarter {
  @MainActor
  static func start(botId: String, name: String) async {
    var request: [String: Any] = [
      "botId": botId, "requestedAt": Date().timeIntervalSince1970 * 1000,
    ]
    if let call = await AmbleBotCallKit.shared.start(botId: botId, name: name) {
      request["callId"] = call.uuidString
    }
    UserDefaults.standard.set(request, forKey: AmbleBotCallKeys.request)
  }
}

/// Shared with the app's JavaScript through its own defaults. Each value is a call id.
private enum CallState {
  /// The system activated the call's audio.
  static let audio = "amble.botCall.audio"
  /// The app's voice call started.
  static let started = "amble.botCall.voiceStarted"
  /// The app's voice call ended, or never started.
  static let appEnded = "amble.botCall.voiceEnded"
  /// The person ended the call from the system call screen.
  static let systemEnded = "amble.botCall.callEnded"
}

final class AmbleBotCallKit: NSObject, CXProviderDelegate {
  static let shared = AmbleBotCallKit()
  /// A call whose voice never starts is ended after this long.
  private static let startWithin: TimeInterval = 25

  private let provider: CXProvider
  private let controller = CXCallController()
  private var current: UUID?
  private var observer: NSObjectProtocol?

  override private init() {
    let configuration = CXProviderConfiguration()
    configuration.supportsVideo = false
    configuration.maximumCallGroups = 1
    configuration.maximumCallsPerCallGroup = 1
    configuration.supportedHandleTypes = [.generic]
    configuration.includesCallsInRecents = true
    provider = CXProvider(configuration: configuration)
    super.init()
    provider.setDelegate(self, queue: .main)
    observer = NotificationCenter.default.addObserver(
      forName: UserDefaults.didChangeNotification, object: UserDefaults.standard, queue: .main
    ) { [weak self] _ in self?.endIfVoiceEnded() }
  }

  /// The new call's id, or nil where CallKit is not offered, a call is already on, or the
  /// system refused it. Amble's own voice call still starts in that case.
  @MainActor
  func start(botId: String, name: String) async -> UUID? {
    guard await Storefront.current?.countryCode != "CHN", current == nil else { return nil }
    let id = UUID()
    let action = CXStartCallAction(call: id, handle: CXHandle(type: .generic, value: botId))
    action.isVideo = false
    current = id
    do {
      try await controller.request(CXTransaction(action: action))
    } catch {
      current = nil
      return nil
    }
    let update = CXCallUpdate()
    update.localizedCallerName = name
    update.hasVideo = false
    update.supportsHolding = false
    update.supportsGrouping = false
    update.supportsUngrouping = false
    update.supportsDTMF = false
    provider.reportCall(with: id, updated: update)
    DispatchQueue.main.asyncAfter(deadline: .now() + Self.startWithin) { [weak self] in
      guard let self, self.current == id,
            UserDefaults.standard.string(forKey: CallState.started) != id.uuidString else { return }
      self.finish(id, reason: .failed)
    }
    return id
  }

  private func endIfVoiceEnded() {
    guard let id = current,
          UserDefaults.standard.string(forKey: CallState.appEnded) == id.uuidString else { return }
    finish(id, reason: .remoteEnded)
  }

  private func finish(_ id: UUID, reason: CXCallEndedReason) {
    current = nil
    provider.reportCall(with: id, endedAt: Date(), reason: reason)
  }

  func providerDidReset(_ provider: CXProvider) {
    guard let id = current else { return }
    current = nil
    UserDefaults.standard.set(id.uuidString, forKey: CallState.systemEnded)
  }

  func provider(_ provider: CXProvider, perform action: CXStartCallAction) {
    provider.reportOutgoingCall(with: action.callUUID, startedConnectingAt: Date())
    action.fulfill()
  }

  func provider(_ provider: CXProvider, perform action: CXEndCallAction) {
    current = nil
    UserDefaults.standard.set(action.callUUID.uuidString, forKey: CallState.systemEnded)
    action.fulfill()
  }

  func provider(_ provider: CXProvider, perform action: CXSetMutedCallAction) {
    // Refused: showing "muted" while Amble's microphone stays on would be untrue.
    action.fail()
  }

  func provider(_ provider: CXProvider, didActivate audioSession: AVAudioSession) {
    guard let id = current else { return }
    UserDefaults.standard.set(id.uuidString, forKey: CallState.audio)
    provider.reportOutgoingCall(with: id, connectedAt: Date())
  }
}
