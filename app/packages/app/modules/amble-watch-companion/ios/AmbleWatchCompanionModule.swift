import ExpoModulesCore
import Foundation
import UIKit
import WatchConnectivity

/// Takes the watch link at launch, so a message that started the app is not lost while React
/// Native loads. Only builds that ship the watch app declare the key.
public class AmbleWatchLaunchSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    if Bundle.main.object(forInfoDictionaryKey: "AmbleWatchLaunch") as? Bool == true,
       WCSession.isSupported() {
      PhoneWatchSession.shared.listen()
    }
    return true
  }
}

// WCSession callbacks arrive off-main. One main queue owns requests, the problem log and disposal.
public class AmbleWatchCompanionModule: Module {
  private var bridge: PhoneWatchSession?

  public func definition() -> ModuleDefinition {
    Name("AmbleWatchCompanion")
    Events("onRequest", "onStatus")
    AsyncFunction("start") {
      guard WCSession.isSupported() else { return }
      self.bridge = PhoneWatchSession.shared
      self.bridge?.attach(
        receive: { [weak self] id, request in
          self?.sendEvent("onRequest", ["requestId": id, "request": request])
        },
        status: { [weak self] value in self?.sendEvent("onStatus", value) }
      )
    }.runOnQueue(.main)
    AsyncFunction("publish") { (snapshot: String) in self.bridge?.publish(snapshot) }
      .runOnQueue(.main)
    AsyncFunction("ring") { (payload: String) in self.bridge?.ring(payload) }.runOnQueue(.main)
    AsyncFunction("holdForPending") { (pending: Bool) in self.bridge?.holdForPending(pending) }
      .runOnQueue(.main)
    AsyncFunction("reply") { (id: String, response: String) in self.bridge?.reply(id, response) }
      .runOnQueue(.main)
    AsyncFunction("stop") {
      self.bridge?.stop()
      self.bridge = nil
    }.runOnQueue(.main)
    AsyncFunction("getStatus") { () -> [String: Any] in self.bridge?.currentStatus ?? PhoneWatchStatus.stopped }
      .runOnQueue(.main)
    AsyncFunction("getProblemLog") { () -> String in PhoneWatchProblemLog.shared.preview() }
      .runOnQueue(.main)
    AsyncFunction("exportProblemLog") { () -> String? in PhoneWatchProblemLog.shared.export() }
      .runOnQueue(.main)
    AsyncFunction("clearProblemLog") { PhoneWatchProblemLog.shared.clear() }.runOnQueue(.main)
    OnDestroy {
      DispatchQueue.main.async {
        self.bridge?.stop()
        self.bridge = nil
      }
    }
  }
}

private enum PhoneWatchStatus {
  static var stopped: [String: Any] {
    ["supported": WCSession.isSupported(), "paired": false, "installed": false,
     "reachable": false, "lastSnapshotAt": 0]
  }
}

/// Metadata-only watch problem log. The watch sends JSON lines; the phone keeps at most 4 MB.
/// An error-shaped field is never accepted: only event kind, code, counts and durations.
final class PhoneWatchProblemLog {
  static let shared = PhoneWatchProblemLog()
  static let maxBytes = 4_194_304
  static let maxBatchBytes = 60_000
  private let directory: URL
  private let file: URL
  private var cache: String?

  private init() {
    let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)
      .first ?? URL(fileURLWithPath: NSTemporaryDirectory())
    directory = base.appendingPathComponent("AmbleWatch", isDirectory: true)
    file = directory.appendingPathComponent("problem-log.jsonl")
    try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
  }

  func append(_ batch: String) {
    guard batch.utf8.count <= Self.maxBatchBytes else { return }
    var text = load()
    for line in batch.split(whereSeparator: \.isNewline) where !line.isEmpty {
      text += line + "\n"
      if text.utf8.count > Self.maxBytes { text = Self.trim(text) }
    }
    cache = text
    try? text.data(using: .utf8)?.write(to: file, options: .atomic)
  }

  func preview(limit: Int = 60_000) -> String {
    let text = load()
    guard text.utf8.count > limit else { return text }
    let suffix = text.suffix(limit)
    // Start on a line boundary so a cut JSON line cannot hide the tail.
    guard let newline = suffix.firstIndex(of: "\n") else { return "" }
    return String(suffix[suffix.index(after: newline)...])
  }

  func export() -> String? {
    let text = load()
    guard !text.isEmpty else { return nil }
    let exports = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)
      .first ?? URL(fileURLWithPath: NSTemporaryDirectory())
    let target = exports.appendingPathComponent("amble-watch-problem-log.jsonl")
    do {
      try text.data(using: .utf8)?.write(to: target, options: .atomic)
      return target.absoluteString
    } catch { return nil }
  }

  func clear() {
    cache = ""
    try? "".data(using: .utf8)?.write(to: file, options: .atomic)
  }

  private func load() -> String {
    if let cache { return cache }
    let text = (try? String(contentsOf: file, encoding: .utf8)) ?? ""
    cache = text
    return text
  }

  private static func trim(_ text: String) -> String {
    let data = Data(text.utf8)
    guard data.count > maxBytes else { return text }
    let slice = data.suffix(maxBytes)
    let tail = String(decoding: slice, as: UTF8.self)
    guard let newline = tail.firstIndex(of: "\n") else { return "" }
    return String(tail[tail.index(after: newline)...])
  }
}

private final class PhoneWatchSession: NSObject, WCSessionDelegate {
  static let shared = PhoneWatchSession()
  /// The app delegate starts React Native when it hears this and no screen has done so.
  static let needsRuntime = Notification.Name("AmbleWatchNeedsRuntime")
  private let session = WCSession.default
  private var receive: ((String, String) -> Void)?
  private var status: (([String: Any]) -> Void)?
  /// Requests that arrived before React Native could take them. They have not been acted on.
  private var held: [(id: String, request: String)] = []
  private var active = false
  private var snapshot: String?
  private var lastSnapshotAt = 0
  private var pending: [String: ([String: Any]) -> Void] = [:]
  private var deadlines: [String: DispatchWorkItem] = [:]
  /// Background time held while a watch request is answered.
  private var assertions: [String: UIBackgroundTaskIdentifier] = [:]
  /// Background time held while a note waits for its chat.
  private var waiting: UIBackgroundTaskIdentifier = .invalid
  /// The last counts sent for the watch face, so an unchanged count spends no transfer.
  private var lastGlance: String?
  private let unavailable = "{\"ok\":false,\"code\":\"WATCH_PHONE_UNAVAILABLE\"}"

  var currentStatus: [String: Any] {
    guard WCSession.isSupported() else { return PhoneWatchStatus.stopped }
    return [
      "supported": true,
      "paired": session.isPaired,
      "installed": session.isWatchAppInstalled,
      "reachable": session.isReachable,
      "lastSnapshotAt": lastSnapshotAt,
    ]
  }

  private func emitStatus() {
    status?(currentStatus)
  }

  /// Accepts watch messages. Safe to call again.
  func listen() {
    active = true
    session.delegate = self
    session.activate()
  }

  /// React Native is ready: hand over what waited for it.
  func attach(receive: @escaping (String, String) -> Void,
              status: @escaping ([String: Any]) -> Void) {
    self.receive = receive
    self.status = status
    listen()
    let waiting = held
    held = []
    for entry in waiting { receive(entry.id, entry.request) }
    emitStatus()
  }

  /// No answer in time. A request still held never reached Amble, so nothing was done with it.
  private func giveUp(_ id: String) {
    let neverTaken = held.contains { $0.id == id }
    held.removeAll { $0.id == id }
    reply(id, neverTaken ? unavailable : "{\"ok\":false,\"code\":\"WATCH_DELIVERY_UNKNOWN\"}")
  }

  func publish(_ value: String) {
    guard active, value.utf8.count <= 48_000 else { return }
    snapshot = value
    lastSnapshotAt = Int(Date().timeIntervalSince1970 * 1000)
    flush()
    emitStatus()
  }

  private func flush() {
    guard session.activationState == .activated, session.isPaired, session.isWatchAppInstalled,
          let snapshot else { return }
    // Context replaces the old snapshot rather than creating a background queue.
    try? session.updateApplicationContext(["ambleWatchSnapshot": snapshot])
    sendGlance(snapshot)
  }

  /// Counts only, for a watch face that shows Amble. watchOS gives these transfers priority
  /// and a daily budget, so one is sent only when a count changes.
  private func sendGlance(_ snapshot: String) {
    guard session.isComplicationEnabled, session.remainingComplicationUserInfoTransfers > 0,
          let data = snapshot.data(using: .utf8),
          let value = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
          let updatedAt = value["updatedAt"] as? NSNumber,
          let agents = value["agents"] as? [[String: Any]] else { return }
    func count(_ status: String) -> Int { agents.filter { $0["status"] as? String == status }.count }
    let counts = [count("needsInput"), count("ready"), count("working"), count("error")]
    // With Bots, the face counts the Bots that need the person. A count only, never which.
    let bots = value["bots"] as? [[String: Any]] ?? []
    let needYou = bots.isEmpty ? nil : bots.filter { $0["state"] as? String == "needsYou" }.count
    let key = counts.map(String.init).joined(separator: ",") + (needYou.map { ",\($0)" } ?? "")
      + (updatedAt.int64Value == 0 ? ":cleared" : "")
    guard key != lastGlance else { return }
    var glance: [String: Any] = [
      "needsInput": counts[0], "ready": counts[1], "working": counts[2], "attention": counts[3],
      "updatedAt": updatedAt,
    ]
    if let needYou { glance["botsNeedYou"] = needYou }
    guard let encoded = try? JSONSerialization.data(withJSONObject: glance),
          let text = String(data: encoded, encoding: .utf8) else { return }
    lastGlance = key
    _ = session.transferCurrentComplicationUserInfo(["ambleWatchGlance": text])
  }

  func reply(_ id: String, _ value: String) {
    deadlines.removeValue(forKey: id)?.cancel()
    let handler = pending.removeValue(forKey: id)
    handler?(["ambleWatchReply": value.utf8.count <= 48_000 ? value : unavailable])
    endAssertion(id)
  }

  /// A watch message wakes a suspended app only briefly. Ask for the time to answer it.
  private func beginAssertion(_ id: String) {
    assertions[id] = UIApplication.shared.beginBackgroundTask(withName: "amble.watch.request") { [weak self] in
      // Expiry runs on the main thread and must end the task before returning.
      self?.giveUp(id)
    }
  }

  private func endAssertion(_ id: String) {
    guard let task = assertions.removeValue(forKey: id), task != .invalid else { return }
    UIApplication.shared.endBackgroundTask(task)
  }

  /// A ring or call-state event. A reachable watch gets it at once; otherwise
  /// `transferUserInfo` keeps it for a suspended watch app. The watch itself decides whether
  /// background ringing is allowed.
  func ring(_ value: String) {
    guard active, value.utf8.count <= 8_000 else { return }
    // A ring taken back travels under its own name, so a watch app that does not know it ignores
    // it rather than showing it as a call. Quotes in a title are escaped and cannot match.
    let ended = value.contains("\"state\":\"ended\"")
    let event = [ended ? "ambleWatchCallEnded" : "ambleWatchCall": value]
    guard session.isReachable else {
      _ = session.transferUserInfo(event)
      return
    }
    session.sendMessage(event, replyHandler: nil) { [weak self] _ in
      DispatchQueue.main.async { _ = self?.session.transferUserInfo(event) }
    }
  }

  /// iOS allows only a short time after the app leaves the front. A note still waiting then is
  /// tried again when the watch wakes the app or Amble is opened, until it expires.
  func holdForPending(_ pending: Bool) {
    guard pending, active else {
      endWaiting()
      return
    }
    guard waiting == .invalid else { return }
    waiting = UIApplication.shared.beginBackgroundTask(withName: "amble.watch.queue") { [weak self] in
      self?.endWaiting()
    }
  }

  private func endWaiting() {
    guard waiting != .invalid else { return }
    UIApplication.shared.endBackgroundTask(waiting)
    waiting = .invalid
  }

  func stop() {
    endWaiting()
    active = false
    // Remove previously transferred agent content on a clean phone teardown.
    snapshot = "{\"version\":1,\"sessionId\":\"00000000-0000-4000-8000-000000000000\",\"updatedAt\":0,\"expiresAt\":0,\"total\":0,\"agents\":[]}"
    flush()
    for id in Array(pending.keys) { giveUp(id) }
    receive = nil
    status = nil
    if session.delegate === self { session.delegate = nil }
  }

  func session(_ session: WCSession, didReceiveMessage message: [String: Any],
               replyHandler: @escaping ([String: Any]) -> Void) {
    DispatchQueue.main.async { [weak self] in
      guard let self, self.active, self.pending.count < 8,
            let request = message["ambleWatchRequest"] as? String, request.utf8.count <= 48_000 else {
        replyHandler(["ambleWatchReply": "{\"ok\":false,\"code\":\"WATCH_PHONE_UNAVAILABLE\"}"])
        return
      }
      let id = UUID().uuidString
      self.pending[id] = replyHandler
      let deadline = DispatchWorkItem { [weak self] in self?.giveUp(id) }
      self.deadlines[id] = deadline
      DispatchQueue.main.asyncAfter(deadline: .now() + 20, execute: deadline)
      self.beginAssertion(id)
      if let receive = self.receive {
        receive(id, request)
      } else {
        self.held.append((id: id, request: request))
        NotificationCenter.default.post(name: Self.needsRuntime, object: nil)
      }
    }
  }

  /// A metadata-only log batch. The batch survives watch suspension; the phone caps the store.
  func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any]) {
    DispatchQueue.main.async { [weak self] in
      guard let self, self.active, let batch = userInfo["ambleWatchLog"] as? String else { return }
      PhoneWatchProblemLog.shared.append(batch)
    }
  }

  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
    DispatchQueue.main.async { [weak self] in
      self?.flush()
      self?.emitStatus()
    }
  }
  func sessionWatchStateDidChange(_ session: WCSession) {
    DispatchQueue.main.async { [weak self] in
      self?.flush()
      self?.emitStatus()
    }
  }
  func sessionReachabilityDidChange(_ session: WCSession) {
    DispatchQueue.main.async { [weak self] in self?.emitStatus() }
  }
  func sessionDidBecomeInactive(_ session: WCSession) {}
  func sessionDidDeactivate(_ session: WCSession) {
    DispatchQueue.main.async { [weak self] in
      // Watch switching retires in-flight requests instead of replying to a new watch.
      guard let self else { return }
      for id in Array(self.pending.keys) { self.reply(id, "{\"ok\":false,\"code\":\"WATCH_DELIVERY_UNKNOWN\"}") }
      self.snapshot = nil
      self.lastGlance = nil
      if self.active { session.activate() }
      self.emitStatus()
    }
  }
}
