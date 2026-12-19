import AppIntents

/// What the complication and control open: the agent list. Compiled into the watch app and its
/// widget extension. It starts no work and sends nothing.
enum AmbleOpenTarget: String, AppEnum {
  case agents

  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Amble"
  static let caseDisplayRepresentations: [AmbleOpenTarget: DisplayRepresentation] = [.agents: "Agents"]
}

/// An `OpenIntent` is how a control opens its app; `perform()` runs in the app, not the extension.
struct OpenAmbleIntent: OpenIntent {
  static let title: LocalizedStringResource = "Open Amble agents"
  static let description = IntentDescription("Opens Amble on your watch to see which agents need you.")
  static let isDiscoverable: Bool = false

  // WidgetKit builds a control's intent with no user input and asserts when a parameter has no
  // declared default. Setting it only in init() was not enough; the widget extension crashed.
  @Parameter(title: "Open", default: .agents)
  var target: AmbleOpenTarget

  init() { target = .agents }

  @MainActor
  func perform() async throws -> some IntentResult { .result() }
}

/// Where a call asked for from outside the app goes: Siri, a shortcut, a control or the
/// complication. The watch app sets the handler at launch; the widget extension has none.
enum WatchCallRequests {
  @MainActor static var handler: (@MainActor (String) -> Void)?
}

/// What the call control asks for: one call with the first agent.
enum AmbleTalkTarget: String, AppEnum {
  case call

  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Amble"
  static let caseDisplayRepresentations: [AmbleTalkTarget: DisplayRepresentation] = [.call: "Call"]
}

/// Control for opening Amble straight into a call. `perform()` runs in the app, not the
/// extension, so it asks the app's call requester before the call screen opens.
struct OpenAmbleTalkIntent: OpenIntent {
  static let title: LocalizedStringResource = "Talk to Amble"
  static let description = IntentDescription("Starts a call with your assistant in Amble.")
  static let isDiscoverable: Bool = false

  @Parameter(title: "Talk to Amble", default: .call)
  var target: AmbleTalkTarget

  init() { target = .call }

  @MainActor
  func perform() async throws -> some IntentResult {
    WatchCallRequests.handler?("control")
    return .result()
  }
}
