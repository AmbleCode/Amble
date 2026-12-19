import AppIntents

// Siri, Shortcuts and the Action button open Amble on its agent list. They start no
// work and send nothing: a note still needs review and an explicit Send in the app, and a
// permission request needs its own confirmation. (App-only: the widget extension has no provider.)
struct OpenAmbleAgentsIntent: AppIntent {
  static let title: LocalizedStringResource = "Check Amble agents"
  static let description = IntentDescription("Opens Amble on your watch to see which agents need you.")

  @available(watchOS, deprecated: 26.0, message: "Use supportedModes on watchOS 26+; retained for watchOS 10–25.")
  static let openAppWhenRun: Bool = true

  @available(watchOS 26.0, *)
  static var supportedModes: IntentModes { .foreground(.immediate) }

  @MainActor
  func perform() async throws -> some IntentResult { .result() }
}

struct AmbleWatchShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: OpenAmbleAgentsIntent(),
      phrases: ["Check agents in \(.applicationName)", "Open \(.applicationName) agents"],
      shortTitle: "Check agents",
      systemImageName: "bubble.left.and.text.bubble.right"
    )
    AppShortcut(
      intent: TalkToAmbleIntent(),
      phrases: ["Talk to \(.applicationName)", "Start a call in \(.applicationName)"],
      shortTitle: "Talk to Amble",
      systemImageName: "waveform"
    )
  }
}

/// Siri or the Shortcuts app asks for a call with the first agent. Like the call on open, the
/// call still needs a current connection and permission to act; nothing is sent by the intent.
struct TalkToAmbleIntent: AppIntent {
  static let title: LocalizedStringResource = "Talk to Amble"
  static let description = IntentDescription("Starts a call with your assistant in Amble.")

  @available(watchOS, deprecated: 26.0, message: "Use supportedModes on watchOS 26+; retained for watchOS 10–25.")
  static let openAppWhenRun: Bool = true

  @available(watchOS 26.0, *)
  static var supportedModes: IntentModes { .foreground(.immediate) }

  @MainActor
  func perform() async throws -> some IntentResult {
    WatchCallRequests.handler?("intent")
    return .result()
  }
}
