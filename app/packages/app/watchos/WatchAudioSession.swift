import AVFoundation

// The headset route includes MIT-licensed work, Copyright (c) 2026 kaishi00,
// adapted to Amble's separate
// recording and reply playback. See legal/third-party-notices.txt.

extension AVAudioSession {
  /// Recording and spoken replies use one session, so both take the same route: a headset
  /// connected to the watch (AirPods) when one is on, otherwise the watch's own microphone and
  /// speaker. Switching between play-only and record-only would leave replies on the speaker.
  /// watchOS 10 has no headset option, and a refused route is the same: both use `fallback`.
  func setWatchVoiceCategory(fallback: AVAudioSession.Category,
                             fallbackMode: AVAudioSession.Mode = .default) throws {
    if #available(watchOS 11, *) {
      do {
        try setCategory(.playAndRecord, mode: .default, policy: .default,
                        options: [.allowBluetoothHFP])
        return
      } catch {
        // The watch's own microphone or speaker below.
      }
    }
    try setCategory(fallback, mode: fallbackMode)
  }
}

/// Watches the system audio session for interruptions and route changes. Foreground only; the
/// caller owns stopping speech or recording and never resumes a recording automatically.
final class WatchAudioObserver {
  var onChange: ((WatchAudioEvent) -> Void)?
  private var tokens: [NSObjectProtocol] = []

  init(center: NotificationCenter = .default) {
    let session = AVAudioSession.sharedInstance()
    tokens.append(
      center.addObserver(forName: AVAudioSession.interruptionNotification,
                         object: session, queue: .main) { [weak self] note in
        guard let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
        if type == .began {
          self?.onChange?(.interrupted)
        } else {
          let options = note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0
          let shouldResume = AVAudioSession.InterruptionOptions(rawValue: options)
            .contains(.shouldResume)
          self?.onChange?(.interruptionEnded(shouldResume: shouldResume))
        }
      }
    )
    tokens.append(
      center.addObserver(forName: AVAudioSession.routeChangeNotification,
                         object: session, queue: .main) { [weak self] note in
        guard let raw = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
              let reason = AVAudioSession.RouteChangeReason(rawValue: raw) else { return }
        switch reason {
        case .oldDeviceUnavailable, .override:
          self?.onChange?(.routeLost)
        case .newDeviceAvailable, .routeConfigurationChange:
          self?.onChange?(.routeRestored)
        default:
          break
        }
      }
    )
  }

  deinit {
    let center = NotificationCenter.default
    for token in tokens { center.removeObserver(token) }
  }
}
