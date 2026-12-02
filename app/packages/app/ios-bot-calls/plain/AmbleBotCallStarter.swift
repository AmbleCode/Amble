import Foundation

/// Hands a Call a Bot request to the app. Without CallKit the call is Amble's own voice call.
enum AmbleBotCallStarter {
  @MainActor
  static func start(botId: String, name _: String) async {
    UserDefaults.standard.set(
      ["botId": botId, "requestedAt": Date().timeIntervalSince1970 * 1000],
      forKey: AmbleBotCallKeys.request
    )
  }
}
