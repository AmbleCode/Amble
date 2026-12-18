// Adapted from Hermes Conduit (Conduit/CarPlay/CarPlayEarcons.swift) for Amble.
// Portions Copyright (c) 2026 kaishi00 (MIT). See legal/third-party-notices.txt.
//
// Short status sounds for the CarPlay voice screen, as Apple recommends for
// voice apps in the car: a soft two-note rise when the driver's turn is
// sent, and a low note when Voice fails. Synthesized, so Amble ships no sound files.

import AVFoundation
import Foundation

enum CarPlayEarcon: Equatable {
  /// The driver's turn went to Amble (Listening -> Thinking).
  case sent
  /// Voice failed.
  case failed

  static func forTransition(
    from old: CarPlayVoiceState?, to new: CarPlayVoiceState
  ) -> CarPlayEarcon? {
    switch (old, new) {
    case (.listening?, .processing): return .sent
    case (let previous, .error) where previous != .error && previous != nil: return .failed
    default: return nil
    }
  }

  var notes: [(Double, Double)] {
    switch self {
    case .sent: return [(660, 0.07), (880, 0.09)]
    case .failed: return [(330, 0.16)]
    }
  }
}

final class CarPlayEarconPlayer {
  static let sampleRate = AmbleSynthesizedTone.sampleRate
  private var players: [CarPlayEarcon: AVAudioPlayer] = [:]

  func play(_ earcon: CarPlayEarcon) {
    guard let player = player(for: earcon) else { return }
    player.currentTime = 0
    player.play()
  }

  private func player(for earcon: CarPlayEarcon) -> AVAudioPlayer? {
    if let cached = players[earcon] { return cached }
    guard let player = try? AVAudioPlayer(data: Self.wav(for: earcon)) else { return nil }
    player.volume = 0.35
    player.prepareToPlay()
    players[earcon] = player
    return player
  }

  static func wav(for earcon: CarPlayEarcon) -> Data {
    AmbleSynthesizedTone.wav(notes: earcon.notes)
  }
}
