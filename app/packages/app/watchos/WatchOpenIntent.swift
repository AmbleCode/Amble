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
