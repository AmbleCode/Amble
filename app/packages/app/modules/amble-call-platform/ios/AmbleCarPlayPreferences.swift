import Foundation

/// On-device CarPlay settings, edited in Amble Settings > General on the phone:
/// whether the car opens on the chat list and whether the voice screen plays
/// its status sounds. Device-wide, like the car itself.
///
/// Portions Copyright (c) 2026 kaishi00 (MIT). See legal/third-party-notices.txt.
final class AmbleCarPlayPreferences {
  static let shared = AmbleCarPlayPreferences()
  static let soundsKey = "amble.carplay.sounds.v1"
  static let chooseChatFirstKey = "amble.carplay.chooseChatFirst.v1"

  private let defaults: UserDefaults

  init(defaults: UserDefaults = .standard) {
    self.defaults = defaults
  }

  var playsSounds: Bool {
    defaults.object(forKey: Self.soundsKey) as? Bool ?? true
  }

  /// CarPlay opens on the chat list (New voice call, pinned, recent) instead of starting
  /// Voice at once. Off unless the driver turns it on: Apple wants a voice app to open voice
  /// first, and the voice screen's Browse button reaches the list in one tap.
  var choosesChatFirst: Bool {
    defaults.object(forKey: Self.chooseChatFirstKey) as? Bool ?? false
  }

  func setPlaysSounds(_ enabled: Bool) {
    defaults.set(enabled, forKey: Self.soundsKey)
  }

  func setChoosesChatFirst(_ enabled: Bool) {
    defaults.set(enabled, forKey: Self.chooseChatFirstKey)
  }

  var asDictionary: [String: Bool] {
    ["chooseChatFirst": choosesChatFirst, "playsSounds": playsSounds]
  }
}
