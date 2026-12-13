import CarPlay
import Foundation
import UIKit

/// Amble in the car: the list of Bots the phone can call, and an end-call row. Built only into a
/// `LYRE_CARPLAY=1` build, which also carries Apple's CarPlay voice-conversation entitlement.
///
/// The car does not start anything by itself. A tap writes the same call request the Siri intent
/// writes, and Amble's existing call path applies its access, consent and voice checks first.
///
/// Main queue only: CarPlay scene delegates run there.
/// Portions Copyright (c) 2026 kaishi00 (MIT). See legal/third-party-notices.txt.
final class AmbleCarPlay {
  private enum Keys {
    static let bots = "amble.botCall.bots"
    static let request = "amble.botCall.request"
    static let started = "amble.botCall.voiceStarted"
    static let appEnded = "amble.botCall.voiceEnded"
    static let systemEnded = "amble.botCall.callEnded"
  }

  /// CarPlay's driving list limit.
  private static let maxRows = 12

  private let enabled: Bool
  private var interfaceController: CPInterfaceController?
  var onEvent: ((String, [String: Any]) -> Void)?
  /// Ends the system call in CallKit too, when the car asks.
  var onEndCall: (() -> Void)?
  var onConnectedChanged: ((Bool) -> Void)?

  private struct CarBot {
    let id: String
    let name: String
  }

  init(enabled: Bool) {
    self.enabled = enabled
  }

  var isConnected: Bool { interfaceController != nil }

  func connect(_ controller: CPInterfaceController) {
    guard enabled else { return }
    interfaceController = controller
    onConnectedChanged?(true)
    refresh()
  }

  func disconnect() {
    interfaceController = nil
    onConnectedChanged?(false)
  }

  /// Rebuilds the list from the Bot names the phone last published for Siri and Shortcuts.
  func refresh() {
    guard let controller = interfaceController else { return }
    let bots = readBots()
    var items: [CPListItem] = bots.map { bot in
      let item = CPListItem(text: bot.name, detailText: "Call")
      item.handler = { [weak self] _, completion in
        self?.startCall(bot)
        completion()
      }
      return item
    }
    if items.isEmpty {
      let empty = CPListItem(text: "No Bots yet", detailText: "Add a Bot in Amble first")
      empty.isEnabled = false
      items.append(empty)
    }
    if let liveCall = liveSystemCall() {
      let end = CPListItem(text: "End call", detailText: "Hang up")
      end.handler = { [weak self] _, completion in
        self?.endCall(liveCall)
        completion()
      }
      items.insert(end, at: 0)
    }
    let section = CPListSection(items: items, header: nil, sectionIndexTitle: nil)
    controller.setRootTemplate(
      CPListTemplate(title: "Amble", sections: [section]), animated: false, completion: nil)
  }

  private func startCall(_ bot: CarBot) {
    UserDefaults.standard.set(
      ["botId": bot.id, "requestedAt": Date().timeIntervalSince1970 * 1000], forKey: Keys.request)
    onEvent?("onCallAnswered", ["botId": bot.id, "carPlay": true])
    // The row shows what the phone is about to do; the phone's check may still refuse.
    guard let controller = interfaceController else { return }
    let status = CPListItem(text: "Calling \(bot.name)", detailText: "Opening on your phone")
    status.isEnabled = false
    controller.pushTemplate(
      CPListTemplate(
        title: bot.name,
        sections: [CPListSection(items: [status], header: nil, sectionIndexTitle: nil)]),
      animated: true, completion: nil)
  }

  private func endCall(_ callId: String) {
    UserDefaults.standard.set(callId, forKey: Keys.systemEnded)
    onEndCall?()
    refresh()
  }

  /// A system call whose voice call has not ended, as the phone recorded it.
  private func liveSystemCall() -> String? {
    guard let started = UserDefaults.standard.string(forKey: Keys.started), !started.isEmpty
    else { return nil }
    return UserDefaults.standard.string(forKey: Keys.appEnded) == started ? nil : started
  }

  private func readBots() -> [CarBot] {
    guard let raw = UserDefaults.standard.string(forKey: Keys.bots),
          let data = raw.data(using: .utf8),
          let rows = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]]
    else { return [] }
    var seen = Set<String>()
    var bots: [CarBot] = []
    for row in rows {
      guard let id = row["id"] as? String, !id.isEmpty, id.count <= 200,
            let name = row["name"] as? String
      else { continue }
      let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
      guard !trimmed.isEmpty, trimmed.count <= 80, !seen.contains(id) else { continue }
      seen.insert(id)
      bots.append(CarBot(id: id, name: trimmed))
      if bots.count == Self.maxRows { break }
    }
    return bots
  }
}

/// Declared in Info.plist as `AmbleCarPlaySceneDelegate`, only in a CarPlay build. The explicit
/// Objective-C name keeps the lookup independent of the pod's module name.
@objc(AmbleCarPlaySceneDelegate)
public final class AmbleCarPlaySceneDelegate: UIResponder, CPTemplateApplicationSceneDelegate {
  public func templateApplicationScene(
    _ templateApplicationScene: CPTemplateApplicationScene,
    didConnect interfaceController: CPInterfaceController
  ) {
    AmbleCallPlatform.shared.carPlay.connect(interfaceController)
  }

  public func templateApplicationScene(
    _ templateApplicationScene: CPTemplateApplicationScene,
    didDisconnectInterfaceController interfaceController: CPInterfaceController
  ) {
    AmbleCallPlatform.shared.carPlay.disconnect()
  }

  public func sceneWillEnterForeground(_ scene: UIScene) {
    AmbleCallPlatform.shared.carPlay.refresh()
  }
}
