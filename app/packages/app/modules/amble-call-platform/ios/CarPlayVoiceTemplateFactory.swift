// Adapted from Hermes Conduit (Conduit/CarPlay/CarPlayVoiceTemplateFactory.swift) for Amble.
// Portions Copyright (c) 2026 kaishi00 (MIT). See legal/third-party-notices.txt.
//
// Builds the CPVoiceControlTemplate that presents Amble's voice conversation on CarPlay,
// taking turns with the home's tabs. Exactly five states (the template's documented maximum),
// each with its state icon. Action buttons (iOS 26.4+, at most two): Listen and Browse at
// Ready/Error, Unmute or Mute next to End while the conversation is active, Stop next to End
// while the assistant speaks. CarPlay draws the buttons' icons without their titles, so each
// button has a shape of its own. A voice state's action buttons are never changed once the
// template is on the car's screen; new controls get a new template built to open on the state
// the car is showing.

import CarPlay
import UIKit

/// Handlers the template's buttons invoke. MainActor-facing; the coordinator wires them to the
/// bridge back to Amble's voice runtime.
@MainActor
struct CarPlayVoiceActionHandlers {
  var startListening: () -> Void
  var showHome: () -> Void
  var toggleMicrophone: () -> Void
  var endConversation: () -> Void
  var stopReply: () -> Void

  init(
    startListening: @escaping () -> Void,
    showHome: @escaping () -> Void = {},
    toggleMicrophone: @escaping () -> Void = {},
    endConversation: @escaping () -> Void,
    stopReply: @escaping () -> Void = {}
  ) {
    self.startListening = startListening
    self.showHome = showHome
    self.toggleMicrophone = toggleMicrophone
    self.endConversation = endConversation
    self.stopReply = stopReply
  }
}

/// An agent's picture file, named by where it is and when it last changed, so a picture replaced
/// under the same name is drawn again. Kept for the copied CarPlay artwork; Amble currently
/// passes a Bot's Pet picture (a PNG the phone writes) and draws the orb when there is none.
struct CarPlayVoicePicture: Hashable {
  let url: URL
  let modified: Date?

  static func at(_ url: URL?) -> CarPlayVoicePicture? {
    guard let url, url.isFileURL,
      let attributes = try? FileManager.default.attributesOfItem(atPath: url.path)
    else { return nil }
    return CarPlayVoicePicture(url: url, modified: attributes[.modificationDate] as? Date)
  }
}

/// What the buttons and titles depend on besides the state. A state's action buttons are fixed
/// once on the car, so the coordinator installs a new template when this changes.
struct CarPlayVoiceControls: Equatable {
  var isMicrophoneMuted: Bool
  var canStopReply: Bool
  var chatTitle: String?
  /// The Bot being called, named in the live call's title the way the phone names it.
  var activeBotName: String? = nil
  /// While the phone places the call, Processing reads "Calling <Bot>…" instead of thinking.
  var isStartingCall: Bool = false
  var errorTitleVariants: [String] = []
  /// The called Bot's Pet picture; nil draws the orb.
  var picture: CarPlayVoicePicture? = nil

  static let initial = CarPlayVoiceControls(
    isMicrophoneMuted: false, canStopReply: false, chatTitle: nil)
}

enum CarPlayVoiceButton: Equatable {
  case listen
  /// Puts the voice screen away, back to the home's tabs.
  case home
  case mute
  case unmute
  /// Stops Amble's spoken reply and listens.
  case stop
  case end

  static func buttons(
    for state: CarPlayVoiceState, controls: CarPlayVoiceControls
  ) -> [CarPlayVoiceButton] {
    switch state {
    case .ready, .error:
      // New voice call is on the home's Talk and Chats tabs.
      return [.listen, .home]
    case .responding where !controls.isMicrophoneMuted && controls.canStopReply:
      // The microphone is closed while Amble speaks in the car, so the useful button is Stop.
      return [.stop, .end]
    case .listening, .processing, .responding:
      guard controls.isMicrophoneMuted else { return [.mute, .end] }
      return [.unmute, .end]
    }
  }

  var title: String {
    switch self {
    case .listen: return "Listen"
    case .home: return "Browse"
    case .mute: return "Mute"
    case .unmute: return "Unmute"
    case .stop: return "Stop"
    case .end: return "End"
    }
  }

  /// CarPlay draws no title beside the button, so each button has a shape of its own.
  var symbol: String {
    switch self {
    case .listen: return "mic.fill"
    case .home: return "house.fill"
    case .mute: return "mic.slash.fill"
    case .unmute: return "mic.fill"
    case .stop: return "stop.fill"
    case .end: return "phone.down.fill"
    }
  }
}

/// Runs a CarPlay template handler on the main thread. CarPlay can call handlers from its
/// connection's queue rather than the main thread: the voice template's End came on a dispatch
/// worker on iOS 26 (Hermes Conduit #1733). Counting and queueing are one step under the lock,
/// so taps keep the order they came in.
enum CarPlayMainThread {
  private static let lock = NSLock()
  private static var queued = 0

  nonisolated static func run(_ action: @escaping @MainActor () -> Void) {
    lock.lock()
    if Thread.isMainThread, queued == 0 {
      lock.unlock()
      MainActor.assumeIsolated { action() }
      return
    }
    queued += 1
    lock.unlock()
    DispatchQueue.main.async {
      lock.lock()
      queued -= 1
      lock.unlock()
      MainActor.assumeIsolated { action() }
    }
  }
}

@MainActor
enum CarPlayVoiceTemplateFactory {
  static func makeVoiceControlState(
    for state: CarPlayVoiceState,
    controls: CarPlayVoiceControls = .initial,
    scale: CGFloat = CarPlayVoiceArtwork.defaultScale,
    handlers: CarPlayVoiceActionHandlers
  ) -> CPVoiceControlState {
    let voiceControlState = CPVoiceControlState(
      identifier: state.identifier,
      titleVariants: state.titleVariants(controls: controls),
      image: CarPlayVoiceArtwork.image(for: state, scale: scale, picture: controls.picture),
      repeats: CarPlayVoiceArtwork.isAnimated(state)
    )
    if #available(iOS 26.4, *) {
      voiceControlState.actionButtons = actionButtons(
        for: state, controls: controls, handlers: handlers)
    }
    return voiceControlState
  }

  /// The template, opening on `initialState`: the template presents its first state, so that
  /// state goes first and a replacement template shows the conversation where it is.
  static func makeTemplate(
    controls: CarPlayVoiceControls = .initial,
    presenting initialState: CarPlayVoiceState = .ready,
    scale: CGFloat = CarPlayVoiceArtwork.defaultScale,
    handlers: CarPlayVoiceActionHandlers
  ) -> CPVoiceControlTemplate {
    let ordered = [initialState] + CarPlayVoiceState.allCases.filter { $0 != initialState }
    let states = ordered.map {
      makeVoiceControlState(for: $0, controls: controls, scale: scale, handlers: handlers)
    }
    return CPVoiceControlTemplate(voiceControlStates: states)
  }

  private static func actionButtons(
    for state: CarPlayVoiceState,
    controls: CarPlayVoiceControls,
    handlers: CarPlayVoiceActionHandlers
  ) -> [CPButton] {
    CarPlayVoiceButton.buttons(for: state, controls: controls).map { button in
      makeButton(title: button.title, symbol: button.symbol) { _ in
        switch button {
        case .listen: handlers.startListening()
        case .home: handlers.showHome()
        case .mute, .unmute: handlers.toggleMicrophone()
        case .stop: handlers.stopReply()
        case .end: handlers.endConversation()
        }
      }
    }
  }

  private static func makeButton(
    title: String,
    symbol: String,
    handler: @escaping (CPButton) -> Void
  ) -> CPButton {
    let button = CPButton(
      image: UIImage(systemName: symbol) ?? UIImage(systemName: "circle.fill") ?? UIImage(),
      handler: { button in CarPlayMainThread.run { handler(button) } }
    )
    button.title = title
    return button
  }
}
