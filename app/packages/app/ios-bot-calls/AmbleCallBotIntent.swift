import AppIntents
import Foundation

// "Call a Bot": Siri and Shortcuts open Amble and start a voice call with one Bot. Portions
// Copyright (c) 2026 kaishi00 (MIT).
// See legal/third-party-notices.txt.
//
// The intent starts nothing by itself. It needs an unlocked iPhone, records which Bot was asked
// for, and opens Amble, where the age gate, third-party AI consent, the voice readiness check
// and the computer's own permissions apply before any audio starts. No title or description may
// name Apple or a device (App Store Connect rejects it).

/// The values shared with the app through its own defaults. Nothing else can write them.
enum AmbleBotCallKeys {
  /// `[{"id", "name"}]`, the Bots that can be called, written by the app.
  static let bots = "amble.botCall.bots"
  /// `{"botId", "requestedAt" (ms), "callId"?}`, read once by the app.
  static let request = "amble.botCall.request"
}

@available(iOS 16.0, *)
struct AmbleBotEntity: AppEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Bot"
  static let defaultQuery = AmbleBotQuery()

  let id: String
  let name: String

  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }
}

@available(iOS 16.0, *)
struct AmbleBotQuery: EntityStringQuery {
  func entities(for identifiers: [String]) async throws -> [AmbleBotEntity] {
    all().filter { identifiers.contains($0.id) }
  }

  func entities(matching string: String) async throws -> [AmbleBotEntity] {
    all().filter { $0.name.localizedCaseInsensitiveContains(string) }
  }

  func suggestedEntities() async throws -> [AmbleBotEntity] { all() }

  private func all() -> [AmbleBotEntity] {
    let saved = UserDefaults.standard.array(forKey: AmbleBotCallKeys.bots) as? [[String: Any]]
    return (saved ?? []).compactMap { entry in
      guard let id = entry["id"] as? String, let name = entry["name"] as? String else { return nil }
      return AmbleBotEntity(id: id, name: name)
    }
  }
}

@available(iOS 16.0, *)
enum AmbleCallBotError: Error, CustomLocalizedStringResourceConvertible {
  case unavailableOnMac

  var localizedStringResource: LocalizedStringResource {
    "Calling a Bot from a shortcut is not available on this computer. Use the call button in Amble."
  }
}

@available(iOS 16.0, *)
struct AmbleCallBotIntent: AppIntent {
  static let title: LocalizedStringResource = "Call a Bot"
  static let description = IntentDescription("Opens Amble and starts a voice call with a Bot.")
  /// Calling a Bot can direct work on your computer, so a locked phone must be unlocked first.
  static let authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

  @available(iOS, deprecated: 26.0, message: "Use supportedModes on iOS 26+; retained for iOS 16 to 25.")
  static let openAppWhenRun: Bool = true

  @available(iOS 26.0, *)
  static var supportedModes: IntentModes { .foreground(.immediate) }

  @Parameter(title: "Bot", requestValueDialog: "Which Bot should Amble call?")
  var bot: AmbleBotEntity

  static var parameterSummary: some ParameterSummary {
    Summary("Call \(\.$bot)")
  }

  @MainActor
  func perform() async throws -> some IntentResult {
    // On a Mac with Apple silicon an agent with computer use could run this shortcut and start the
    // microphone with nobody there, so the call is only for an iPhone or iPad in the person's hand.
    guard !ProcessInfo.processInfo.isiOSAppOnMac else { throw AmbleCallBotError.unavailableOnMac }
    await AmbleBotCallStarter.start(botId: bot.id, name: bot.name)
    return .result()
  }
}

@available(iOS 16.0, *)
struct AmbleBotCallShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: AmbleCallBotIntent(),
      phrases: [
        "Call a Bot in \(.applicationName)",
        "Call my \(.applicationName) Bot",
        "Ask \(.applicationName)",
        "Ask \(.applicationName) a question",
      ],
      shortTitle: "Call a Bot",
      systemImageName: "phone"
    )
  }
}
