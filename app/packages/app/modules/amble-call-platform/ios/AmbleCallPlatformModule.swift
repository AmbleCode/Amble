import AVFAudio
import ExpoModulesCore
import UIKit

/// Reads the build flags the config plugin wrote. A build without them has no key at all: every
/// capability below then stays off and the module does nothing.
public struct AmbleCallPlatformConfig: Equatable {
  public let backgroundAudio: Bool
  public let voipPush: Bool
  public let carplay: Bool

  public static let none = AmbleCallPlatformConfig(
    backgroundAudio: false, voipPush: false, carplay: false)

  public static func read(bundle: Bundle = .main) -> AmbleCallPlatformConfig {
    guard let value = bundle.object(forInfoDictionaryKey: "AmbleCallPlatform") as? [String: Any]
    else { return .none }
    return AmbleCallPlatformConfig(
      backgroundAudio: value["backgroundAudio"] as? Bool ?? false,
      voipPush: value["voipPush"] as? Bool ?? false,
      carplay: value["carplay"] as? Bool ?? false)
  }
}

/// One place that owns the optional native call pieces. The JavaScript side asks it for what the
/// build allows and switches each piece on for a call; nothing here starts by itself.
///
/// Everything that touches CallKit, PushKit, the audio session or CarPlay runs on the main queue.
/// The three flags the JavaScript side reads from another queue are guarded by `stateLock`.
public final class AmbleCallPlatform {
  public static let shared = AmbleCallPlatform(config: .read())

  public let config: AmbleCallPlatformConfig
  private let audio: AmbleCallAudio
  let voip: AmbleVoIPPush
  let carPlay: AmbleCarPlay
  private let stateLock = NSLock()
  private var ringing = false
  private var carPlayConnected = false
  private var eventSink: ((String, [String: Any]) -> Void)?
  private var interruptionObserver: NSObjectProtocol?

  init(config: AmbleCallPlatformConfig) {
    self.config = config
    audio = AmbleCallAudio(enabled: config.backgroundAudio)
    voip = AmbleVoIPPush(enabled: config.voipPush)
    carPlay = AmbleCarPlay(enabled: config.carplay)
    voip.onEvent = { [weak self] name, payload in self?.send(name, payload) }
    voip.onRingingChanged = { [weak self] ringing in self?.setRinging(ringing) }
    carPlay.onEvent = { [weak self] name, payload in self?.send(name, payload) }
    carPlay.onEndCall = { [weak self] in self?.voip.endCallFromApp() }
    carPlay.onConnectedChanged = { [weak self] connected in self?.setCarPlay(connected) }
    if config.carplay {
      interruptionObserver = NotificationCenter.default.addObserver(
        forName: AVAudioSession.interruptionNotification,
        object: AVAudioSession.sharedInstance(),
        queue: .main
      ) { [weak self] note in
        guard
          let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
          let type = AVAudioSession.InterruptionType(rawValue: raw)
        else { return }
        switch type {
        case .began:
          self?.send("onAudioInterruption", ["phase": "began"])
        case .ended:
          let rawOptions = note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0
          let options = AVAudioSession.InterruptionOptions(rawValue: rawOptions)
          self?.send(
            "onAudioInterruption", ["phase": options.contains(.shouldResume) ? "ended" : "blocked"])
        @unknown default:
          break
        }
      }
    }
  }

  deinit {
    if let interruptionObserver { NotificationCenter.default.removeObserver(interruptionObserver) }
  }

  func setEventSink(_ sink: ((String, [String: Any]) -> Void)?) {
    stateLock.lock()
    eventSink = sink
    stateLock.unlock()
  }

  private func send(_ name: String, _ payload: [String: Any]) {
    stateLock.lock()
    let sink = eventSink
    stateLock.unlock()
    sink?(name, payload)
  }

  private func setRinging(_ value: Bool) {
    stateLock.lock()
    ringing = value
    stateLock.unlock()
  }

  private func setCarPlay(_ value: Bool) {
    stateLock.lock()
    carPlayConnected = value
    stateLock.unlock()
  }

  /// Called from the app delegate at launch so a VoIP push can ring before React Native loads.
  public func startFromLaunch() {
    voip.startIfEnabled()
  }

  public var capabilities: [String: Bool] {
    ["backgroundAudio": config.backgroundAudio, "voipPush": config.voipPush,
     "carplay": config.carplay]
  }

  public var voipToken: String? {
    voip.token
  }

  public var isRinging: Bool {
    stateLock.lock()
    defer { stateLock.unlock() }
    return ringing
  }

  public var isCarPlayConnected: Bool {
    stateLock.lock()
    defer { stateLock.unlock() }
    return carPlayConnected
  }

  public var microphonePermission: String {
    switch AVAudioSession.sharedInstance().recordPermission {
    case .granted: return "granted"
    case .denied: return "denied"
    @unknown default: return "undetermined"
    }
  }

  public var carPlayPreferences: [String: Bool] {
    AmbleCarPlayPreferences.shared.asDictionary
  }

  /// Main queue only (the module calls it there).
  public func setCarPlaySnapshot(_ snapshotJson: String) {
    MainActor.assumeIsolated { carPlay.update(snapshotJson: snapshotJson) }
  }

  /// Main queue only, as above.
  public func showCarPlayNotice(_ message: String) {
    MainActor.assumeIsolated { carPlay.showNotice(String(message.prefix(80))) }
  }

  public func setCarPlayChooseChatFirst(_ enabled: Bool) {
    AmbleCarPlayPreferences.shared.setChoosesChatFirst(enabled)
    MainActor.assumeIsolated { carPlay.preferencesDidChange() }
  }

  public func setCarPlayPlaysSounds(_ enabled: Bool) {
    AmbleCarPlayPreferences.shared.setPlaysSounds(enabled)
  }

  public func startCallAudio() {
    audio.start()
  }

  public func stopCallAudio() {
    audio.stop()
  }

  /// Ends the system call shown for Amble's own voice call, from the app or CarPlay.
  public func endSystemCall() {
    voip.endCallFromApp()
  }
}

/// Takes the call push registration at launch, before the JavaScript app exists.
public class AmbleCallAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    AmbleCallPlatform.shared.startFromLaunch()
    return true
  }
}

public final class AmbleCallPlatformModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AmbleCallPlatform")
    Events(
      "onVoIPToken", "onCallAnswered", "onCallEnded",
      "onCarPlayState", "onCarPlayAction", "onAudioInterruption")

    OnCreate {
      let platform = AmbleCallPlatform.shared
      platform.setEventSink { [weak self] name, payload in
        self?.sendEvent(name, payload)
      }
    }
    OnDestroy {
      AmbleCallPlatform.shared.setEventSink(nil)
    }

    // These read small, lock-guarded values; no UIKit work happens here.
    Function("capabilities") { AmbleCallPlatform.shared.capabilities }
    Function("isRinging") { AmbleCallPlatform.shared.isRinging }
    Function("isCarPlayConnected") { AmbleCallPlatform.shared.isCarPlayConnected }
    Function("voipToken") { AmbleCallPlatform.shared.voipToken }
    Function("microphonePermission") { AmbleCallPlatform.shared.microphonePermission }
    Function("carPlayPreferences") { AmbleCallPlatform.shared.carPlayPreferences }
    AsyncFunction("startCallAudio") {
      AmbleCallPlatform.shared.startCallAudio()
    }.runOnQueue(.main)
    AsyncFunction("stopCallAudio") {
      AmbleCallPlatform.shared.stopCallAudio()
    }.runOnQueue(.main)
    AsyncFunction("endSystemCall") {
      AmbleCallPlatform.shared.endSystemCall()
    }.runOnQueue(.main)
    AsyncFunction("setCarPlaySnapshot") { (snapshotJson: String) in
      AmbleCallPlatform.shared.setCarPlaySnapshot(snapshotJson)
    }.runOnQueue(.main)
    AsyncFunction("showCarPlayNotice") { (message: String) in
      AmbleCallPlatform.shared.showCarPlayNotice(message)
    }.runOnQueue(.main)
    AsyncFunction("setCarPlayChooseChatFirst") { (enabled: Bool) in
      AmbleCallPlatform.shared.setCarPlayChooseChatFirst(enabled)
    }.runOnQueue(.main)
    AsyncFunction("setCarPlayPlaysSounds") { (enabled: Bool) in
      AmbleCallPlatform.shared.setCarPlayPlaysSounds(enabled)
    }.runOnQueue(.main)
  }
}
