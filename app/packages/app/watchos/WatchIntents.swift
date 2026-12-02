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
  }
}
