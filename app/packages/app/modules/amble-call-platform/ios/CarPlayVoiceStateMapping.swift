// Adapted from Hermes Conduit (Conduit/CarPlay/CarPlayVoiceStateMapping.swift) for Amble.
// Portions Copyright (c) 2026 kaishi00 (MIT). See legal/third-party-notices.txt.
//
// Pure mapping from the phone's voice state to the at-most-five states the CarPlay
// CPVoiceControlTemplate displays. CarPlay is a state/control surface, never a mirrored chat
// window: no transcript text, reasoning, or failure detail ever crosses this boundary. The one
// piece of user text is a chat's title in Ready, shortened, which says where Listen talks; a
// live call names the Bot it is talking to.

import Foundation

enum CarPlayVoiceState: String, CaseIterable, Equatable {
  case ready
  case listening
  case processing
  case responding
  case error

  /// Stable identifier used with `CPVoiceControlTemplate.activateVoiceControlState`.
  var identifier: String { rawValue }

  /// Driver-safe title variants. CarPlay picks the longest variant that fits.
  var titleVariants: [String] {
    switch self {
    case .ready: return ["Ready"]
    case .listening: return ["Listening…"]
    case .processing: return ["Thinking…"]
    case .responding: return ["Responding…"]
    case .error: return [
      "Something went wrong. See your iPhone.",
      "Something went wrong",
    ]
    }
  }

  /// The titles for this state on a template built for `controls`. Error names the cause
  /// when the phone knows it; Ready names the chat Listen talks in, if one is picked, and a
  /// live call names the Bot it is talking to.
  func titleVariants(controls: CarPlayVoiceControls) -> [String] {
    if self == .listening, controls.isMicrophoneMuted { return ["Muted"] }
    if self == .error, let error = controls.errorTitleVariants.first {
      return controls.errorTitleVariants
    }
    if self == .ready {
      guard let chatTitle = controls.chatTitle else { return titleVariants }
      let shortened = Self.shortenedChatTitle(chatTitle)
      return ["Ready · \(shortened)"] + titleVariants
    }
    guard let activeBotName = controls.activeBotName else { return titleVariants }
    let name = Self.shortenedBotName(activeBotName)
    switch self {
    case .listening:
      return ["Listening to \(name)…"] + titleVariants
    case .processing:
      if controls.isStartingCall {
        return ["Calling \(name)…", "Calling…"] + titleVariants
      }
      return ["\(name) is thinking…"] + titleVariants
    case .responding:
      return ["\(name) is speaking…"] + titleVariants
    default:
      return titleVariants
    }
  }

  static let maximumChatTitleLength = 28
  static let maximumBotNameLength = 20

  static func shortenedChatTitle(_ title: String) -> String {
    guard title.count > maximumChatTitleLength else { return title }
    let kept = title.prefix(maximumChatTitleLength - 1).trimmingCharacters(in: .whitespaces)
    return kept + "…"
  }

  static func shortenedBotName(_ name: String) -> String {
    let trimmed = name.trimmingCharacters(in: .whitespaces)
    guard trimmed.count > maximumBotNameLength else { return trimmed }
    let kept = trimmed.prefix(maximumBotNameLength - 1).trimmingCharacters(in: .whitespaces)
    return kept + "…"
  }
}

/// Duplicate-suppression policy for CarPlay state activation. The template rate-limits
/// activation internally and ignores rapid changes, so callers must never forward an
/// unchanged state (`.muted` ↔ `.speaking` collapse here).
enum CarPlayVoiceStateActivation {
  static func activationTarget(
    lastActivated: CarPlayVoiceState?,
    newState: CarPlayVoiceState
  ) -> CarPlayVoiceState? {
    guard newState != lastActivated else { return nil }
    return newState
  }
}
