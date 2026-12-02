import AVFoundation

/// Reads an agent reply aloud with the system voice. On-device: no provider, no key and no
/// audio leaves the watch. Foreground only; the caller stops it when the app is not in front.
final class WatchSpeaker: NSObject, AVSpeechSynthesizerDelegate {
  /// Called on the main queue with true when speech starts and false when it ends or is stopped.
  var onChange: ((Bool) -> Void)?
  private let synthesizer = AVSpeechSynthesizer()
  private var speaking = false

  override init() {
    super.init()
    synthesizer.delegate = self
  }

  func speak(_ text: String) {
    stop()
    let spoken = String(text.prefix(600)).trimmingCharacters(in: .whitespacesAndNewlines)
    guard !spoken.isEmpty else { return }
    let session = AVAudioSession.sharedInstance()
    do {
      try session.setWatchVoiceCategory(fallback: .playback, fallbackMode: .spokenAudio)
      try session.setActive(true)
    } catch { return }
    speaking = true
    notify(true)
    synthesizer.speak(AVSpeechUtterance(string: spoken))
  }

  /// Stops at once. This is also how starting a recording talks over the reply.
  func stop() {
    if synthesizer.isSpeaking { synthesizer.stopSpeaking(at: .immediate) }
    finish()
  }

  private func finish() {
    guard speaking else { return }
    speaking = false
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    notify(false)
  }

  private func notify(_ value: Bool) {
    DispatchQueue.main.async { [weak self] in self?.onChange?(value) }
  }

  func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) { finish() }
  func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) { finish() }
}
