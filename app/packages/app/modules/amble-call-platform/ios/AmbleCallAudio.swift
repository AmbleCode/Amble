import AVFAudio
import Foundation

/// Keeps a call's audio session alive while a call is up, so locking the screen does not suspend
/// Amble mid-call. Built only into a `AMBLE_CALL_BACKGROUND_AUDIO=1` build (audio background
/// mode); in every other build `enabled` is false and every method returns at once.
///
/// It is deliberately not a player: it renders a silent buffer through its own engine, so the
/// voice call's own two-way audio keeps ownership of the microphone and the route.
///
/// Main queue only (the module calls it there, and interruption notices arrive there).
final class AmbleCallAudio {
  private let enabled: Bool
  private var engine: AVAudioEngine?
  private var player: AVAudioPlayerNode?
  private var interruption: NSObjectProtocol?

  init(enabled: Bool) {
    self.enabled = enabled
  }

  func start() {
    guard enabled, engine == nil else { return }
    do {
      let session = AVAudioSession.sharedInstance()
      // A call policy: the same category and mode the two-way audio engine uses, so switching
      // between recording a turn and staying alive does not change the route.
      try session.setCategory(
        .playAndRecord, mode: .voiceChat,
        options: [.allowBluetooth, .defaultToSpeaker])
      try session.setActive(true)

      let engine = AVAudioEngine()
      let player = AVAudioPlayerNode()
      guard let format = AVAudioFormat(standardFormatWithSampleRate: 16_000, channels: 1)
      else { return }
      engine.attach(player)
      engine.connect(player, to: engine.mainMixerNode, format: format)
      // The buffer is silent; the muted mixer guarantees it even if a buffer comes back non-zero.
      engine.mainMixerNode.outputVolume = 0
      guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 1_600) else { return }
      buffer.frameLength = 1_600  // Zeroed: silence.
      engine.prepare()
      try engine.start()
      player.scheduleBuffer(buffer, at: nil, options: .loops, completionHandler: nil)
      player.play()

      self.engine = engine
      self.player = player
      observeInterruptions()
    } catch {
      // A failed keepalive leaves the call working while the app stays open; it only means a
      // locked screen may pause it. Never fail the call itself for this.
      stop()
    }
  }

  func stop() {
    player?.stop()
    engine?.stop()
    if let interruption {
      NotificationCenter.default.removeObserver(interruption)
      self.interruption = nil
    }
    if engine != nil {
      try? AVAudioSession.sharedInstance().setActive(
        false, options: .notifyOthersOnDeactivation)
    }
    player = nil
    engine = nil
  }

  /// Another app's call or an alarm pauses the session. Restart only if this call is still up.
  private func observeInterruptions() {
    interruption = NotificationCenter.default.addObserver(
      forName: AVAudioSession.interruptionNotification, object: nil, queue: .main
    ) { [weak self] note in
      guard
        let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
        AVAudioSession.InterruptionType(rawValue: raw) == .ended
      else { return }
      guard let self, self.engine != nil else { return }
      try? AVAudioSession.sharedInstance().setActive(true)
      try? self.engine?.start()
      self.player?.play()
    }
  }
}
