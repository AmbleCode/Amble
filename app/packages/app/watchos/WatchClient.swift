import Combine
import Foundation
import AVFoundation
import WatchConnectivity
import WatchKit
import WidgetKit
import UIKit

/// Where the watch app is. Wrist down leaves it `inactive`: still the frontmost app.
enum WatchSceneState {
  case active
  case inactive
  case background
}

/// How soon watchOS is asked to refresh again. It decides when, and may wait much longer.
private let watchRefreshInterval: TimeInterval = 15 * 60

final class WatchClient: NSObject, ObservableObject, WCSessionDelegate {
  /// The app's one client: the screens and watchOS background tasks share it.
  static let shared = WatchClient()

  @Published private(set) var snapshot: WatchSnapshot?
  @Published private(set) var reachable = false
  /// Requests answered from this watch, and those being answered.
  @Published private(set) var askOutcomes: [String: WatchAskOutcome] = [:]
  @Published private(set) var askSending: Set<String> = []
  @Published private(set) var askFeedback: [String: String] = [:]
  /// Routines of the Bots opened this session, by Bot key, and the ones opened by id.
  @Published private(set) var routines: [String: [WatchRoutine]] = [:]
  @Published private(set) var routineDetails: [String: WatchRoutineDetail] = [:]
  @Published private(set) var routineRunning: Set<String> = []
  @Published private(set) var routineUnconfirmed: Set<String> = []
  @Published private(set) var routineFeedback: [String: String] = [:]
  /// Pet pictures kept in Caches. The count changes when one arrives, so faces redraw.
  let pictures = BotPictures()
  @Published private(set) var picturesVersion = 0
  private var fetchingPicture = false
  /// Latest replies of the Bots that were opened, by Bot key.
  @Published private(set) var botDetails: [String: WatchBotDetail] = [:]
  /// The iPhone took back what it shared and has not shared again.
  @Published private(set) var contentHidden = false
  @Published private(set) var refreshing = false
  @Published private(set) var sending: Set<String> = []
  @Published private(set) var feedback: [String: String] = [:]
  /** Conversations whose last Send was refused because the chat was busy. */
  @Published private(set) var canQueue: Set<String> = []
  @Published private(set) var refreshError: String?
  @Published private(set) var answering: Set<String> = []
  @Published private(set) var lockedApprovals: Set<String> = []
  @Published private(set) var approvalFeedback: [String: String] = [:]
  private var approvalMessages: [String: String] = [:]
  @Published private(set) var voiceState: WatchVoiceState = .idle
  @Published private(set) var voiceConversation: String?
  @Published private(set) var failure: WatchFailureState?
  @Published private(set) var audioNotice: String?
  @Published private(set) var call: WatchCallInfo? {
    didSet { if let id = call?.id { defaults.set(id, forKey: Self.openCallKey) } }
  }
  /// The last call the iPhone has not confirmed as ended. It outlives the app being closed.
  private static let openCallKey = "amble.watch.call.v1"
  private var endingCalls: Set<String> = []
  @Published private(set) var incomingCall: WatchCallInfo?
  @Published private(set) var endedCall: WatchEndedCall?
  /// What was said during the call, from the note the person sent and the newest Bot replies.
  /// In memory only; no audio or transcript is stored.
  @Published private(set) var callTurns: [WatchCallTurn] = []
  /// Why a call asked for could not start, shown on the home screen until the next request.
  @Published private(set) var callNotice: String?
  private var callReplyBaseline: String?
  /// The app has been in front since launch, so Call on open runs at most once.
  private var hasBeenActive = false
  private var pendingCallOnOpen = false
  private var pendingCallRequest: (source: String, at: Date)?
  private var onScreen = false
  private var refreshWaiters: [() -> Void] = []
  private var connectivityTasks: [WKWatchConnectivityRefreshBackgroundTask] = []
  private var logTimer: DispatchWorkItem?
  /// Nil in a build without the shared app group: the watch face then only opens Amble.
  private let glances = WatchGlanceStore.shared()
  private let recorder = WatchVoiceRecorder()
  private let problems = WatchProblemLog()
  private let callHistory = WatchProblemLog.callHistory()
  private let audio = WatchAudioObserver()
  private var voice: VoiceRun?
  private var foreground = false
  private var voiceStartedAt: Date?
  /// The system microphone prompt is on screen, which makes the app inactive.
  private var askingMicrophone = false
  private var problemBatches: Set<String> = []
  private var awaitedQueue: Set<String> = []
  /// The call being placed and the one that failed, for the call screen.
  @Published private(set) var connectingCall: WatchCallAttempt?
  @Published private(set) var failedCall: WatchCallAttempt?
  /// The call screen is put away while the call goes on.
  @Published var callHidden = false
  @Published private(set) var callConversation: String?
  private var ringExpiry: DispatchWorkItem?

  private struct VoiceRun {
    let id = UUID().uuidString
    let conversation: String
    let agentId: String
    let sessionId: String
    var queue: [Data] = []
    var seq = 0
    var inFlight = false
    var finishing = false
    var dead = false
  }
  @Published private var drafts: [String: WatchDraft]
  private let session: WCSession
  private let defaults: UserDefaults
  private var started = false

  init(session: WCSession = .default, defaults: UserDefaults = .standard) {
    self.session = session
    self.defaults = defaults
    drafts = defaults.data(forKey: "lyre.watch.drafts.v1")
      .flatMap { try? JSONDecoder().decode([String: WatchDraft].self, from: $0) } ?? [:]
    talkMode = defaults.bool(forKey: "amble.watch.talk.v1")
    backgroundEnabled = defaults.bool(forKey: "amble.watch.background.v1")
    startsOnOpen = defaults.bool(forKey: "amble.watch.callonopen.v1")
    super.init()
    speaker.onChange = { [weak self] value in self?.speaking = value }
    audio.onChange = { [weak self] event in self?.handleAudio(event) }
  }

  // MARK: Talk mode
  // Replies are read aloud with the on-device voice while the app is in front, and double tap
  // chains record, stop and send. Send stays an explicit gesture; nothing is sent by speech alone.

  @Published var talkMode: Bool {
    didSet { defaults.set(talkMode, forKey: "amble.watch.talk.v1"); if !talkMode { stopTalking() } }
  }
  /// Off by default. When on, the watch may refresh status, update the watch face, receive
  /// calls and deliver log batches while it is not in front. Turning it off stops that work at
  /// once. Recording and speech stay foreground-only.
  @Published var backgroundEnabled: Bool {
    didSet {
      defaults.set(backgroundEnabled, forKey: "amble.watch.background.v1")
      problems.record("background", code: backgroundEnabled ? "ENABLED" : "DISABLED")
      if backgroundEnabled {
        if let snapshot, snapshot.isRetained() { updateGlance(WatchGlance(snapshot)) }
        scheduleBackgroundRefresh()
        flushProblems()
      } else {
        audioNotice = nil
        clearGlance()
      }
    }
  }

  /// Off by default. When on, opening the watch app starts a call with the first agent once
  /// the watch has a current snapshot and may act. Turning it off leaves every call to a tap.
  @Published var startsOnOpen: Bool {
    didSet { defaults.set(startsOnOpen, forKey: "amble.watch.callonopen.v1") }
  }

  /// Whether this build can show counts on the watch face.
  var watchFaceCountsAvailable: Bool { glances != nil }
  /// Off unless the person turns it on: a Bot's name and picture on the watch face.
  @Published var showsBotOnFace = UserDefaults.standard.bool(forKey: "amble.watch.face.bot.v1") {
    didSet {
      UserDefaults.standard.set(showsBotOnFace, forKey: "amble.watch.face.bot.v1")
      if updateGlanceFace() { WidgetCenter.shared.reloadAllTimelines() }
    }
  }

  private func updateGlanceFace() -> Bool {
    guard let glances else { return false }
    guard showsBotOnFace, backgroundEnabled, !contentHidden,
          let snapshot, snapshot.isRetained(), let bots = snapshot.bots else { return glances.writeFace(nil) }
    let waiting = bots.filter { $0.state == "needsYou" }
    guard let bot = waiting.first else { return glances.writeFace(nil) }
    return glances.writeFace(WatchGlanceFace(name: bot.name, count: waiting.count, image: faceImage(bot)))
  }

  /// The Bot's picture at watch face size. A ball and missing pictures show the name alone.
  private func faceImage(_ bot: WatchBot) -> Data? {
    let pet = watchPictureRev(bot.look.rev).flatMap { BotPictures.image($0) }
    guard bot.look.kind != "orb", let image = pet else { return nil }
    let longest = max(image.size.width, image.size.height)
    guard longest > 0 else { return nil }
    let scale = min(1, WatchGlanceFace.maxPixels / longest)
    let size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
    UIGraphicsBeginImageContextWithOptions(size, false, 1)
    defer { UIGraphicsEndImageContext() }
    image.draw(in: CGRect(origin: .zero, size: size))
    return UIGraphicsGetImageFromCurrentImageContext()?.pngData()
  }
  @Published private(set) var speaking = false
  private let speaker = WatchSpeaker()
  private var awaitingReply: [String: (baseline: String, since: Date)] = [:]

  /// True while a sent message is waiting for its reply, so the app polls faster.
  var isAwaitingReply: Bool { !awaitingReply.isEmpty }

  func stopSpeaking() { speaker.stop() }

  /// Silences speech and stops waiting for replies. Used when the app leaves the foreground.
  func stopTalking() {
    awaitingReply.removeAll()
    speaker.stop()
  }

  /// The app tells the client where it is. Wrist down leaves the app frontmost, so a call and a
  /// recording made during it carry on; outside a call the recording stops and is turned into
  /// text for review. Nothing is sent from here. Leaving the screen ends the call and speech
  /// unless Run in background is on.
  func sceneChanged(_ state: WatchSceneState) {
    foreground = state == .active
    onScreen = state != .background
    if state == .active {
      if !hasBeenActive {
        hasBeenActive = true
        if startsOnOpen { pendingCallOnOpen = true }
      }
      if pendingCallOnOpen || pendingCallRequest != nil { maybeStartPendingCall() }
      flushProblems()
      return
    }
    switch watchVoiceSceneAction(voiceState, background: state == .background,
                                 inCall: call != nil, askingMicrophone: askingMicrophone) {
    case .keep: break
    case .finish: finishVoice()
    case .cancel: cancelVoice()
    }
    guard state == .background else { return }
    if !backgroundEnabled {
      stopTalking()
      audioNotice = nil
      incomingCall = nil
      if call != nil { endCall() }
    }
    flushProblems()
    scheduleBackgroundRefresh()
  }

  private func problem(_ kind: String, code: String? = nil, count: Int? = nil,
                       bytes: Int? = nil, durationMs: Int? = nil) {
    problems.record(kind, code: code, count: count, bytes: bytes, durationMs: durationMs)
    if kind == "call" { callHistory.record(kind, code: code, durationMs: durationMs) }
    if problems.shouldSendNow { flushProblems() } else { sendProblemsLater() }
  }

  /// Events travel in batches, about half a minute after the first one waiting.
  private func sendProblemsLater(after delay: TimeInterval = 30) {
    guard logTimer == nil else { return }
    let work = DispatchWorkItem { [weak self] in
      self?.logTimer = nil
      self?.flushProblems()
    }
    logTimer = work
    DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: work)
  }

  func recentProblems() -> [WatchProblemEvent] { problems.recent(limit: 50) }

  func clearProblems() {
    problemBatches.removeAll()
    problems.clear()
    callHistory.clear()
  }

  /// Batches stay on disk until WatchConnectivity reports the transfer finished.
  private func flushProblems() {
    logTimer?.cancel()
    logTimer = nil
    guard foreground || backgroundEnabled, session.activationState == .activated else { return }
    while problemBatches.count < 4, let batch = problems.nextBatch() {
      problemBatches.insert(batch.id)
      _ = session.transferUserInfo(["ambleWatchLog": batch.text, "ambleWatchLogId": batch.id])
    }
  }

  private func handleAudio(_ event: WatchAudioEvent) {
    switch watchAudioRecovery(for: event) {
    case .stopAndPrompt(let text):
      // A finished recording waiting for its text no longer uses the microphone.
      if voice != nil && voiceState != .sending { abortVoice(code: "AUDIO_INTERRUPTED") } else { speaker.stop() }
      audioNotice = text
      problem("failure", code: "AUDIO_INTERRUPTED")
    case .stop:
      speaker.stop()
    case .none:
      audioNotice = nil
    }
  }

  /// Stops a recording after the system took the audio and keeps a retryable end state.
  private func abortVoice(code: String) {
    let duration = voiceStartedAt.map { Date().timeIntervalSince($0) }
    let conversation = voiceConversation
    failVoice(nil)
    if let conversation {
      failure = WatchFailureState(
        conversation: conversation,
        summary: watchFailureSummary(kind: .recording, duration: duration, code: code)
      )
    }
    haptic(.failure)
    problem("voice", code: code, durationMs: duration.flatMap(watchMilliseconds))
  }

  /// Haptics play only while the person is looking at the app.
  private func haptic(_ type: WKHapticType) {
    guard foreground else { return }
    WKInterfaceDevice.current().play(type)
  }

  /// Try again after a failed recording. It starts a new recording; nothing is resent.
  func retryVoice(for agent: WatchAgent) {
    failure = nil
    startVoice(for: agent)
  }

  /// "Tap to continue" after an interruption clears the notice and offers the mic again.
  func continueTalking(for agent: WatchAgent) {
    audioNotice = nil
    let current = draft(agent.conversationId)
    if !current.attempted && !current.sent { startVoice(for: agent) }
  }

  private func checkReplies() {
    guard let snapshot, snapshot.isFresh() else { return }
    for (conversation, wait) in awaitingReply {
      if Date().timeIntervalSince(wait.since) > 180 { awaitingReply[conversation] = nil; continue }
      guard let agent = snapshot.agents.first(where: { $0.conversationId == conversation }),
            let line = watchSpokenLine(for: agent, baseline: wait.baseline) else { continue }
      awaitingReply[conversation] = nil
      // A call is spoken both ways; outside one, replies are read aloud in talk mode only.
      let inCall = call != nil && callConversation == conversation
      guard talkMode || inCall else { continue }
      // Ready for the next turn: clear the sent note so the mic is available again.
      if draft(conversation).sent { newNote(conversation) }
      if !voiceState.isBusy { speaker.speak(line) }
    }
  }

  func start() {
    guard !started, WCSession.isSupported() else { return }
    started = true
    session.delegate = self
    session.activate()
  }

  func draft(_ conversation: String) -> WatchDraft { drafts[conversation] ?? WatchDraft() }

  func edit(_ conversation: String, text: String) {
    var draft = draft(conversation)
    guard !draft.attempted else { return }
    draft.text = text
    drafts[conversation] = draft
    feedback[conversation] = nil
    persistDrafts()
  }

  func newNote(_ conversation: String) {
    guard !sending.contains(conversation) else { return }
    drafts[conversation] = WatchDraft()
    feedback[conversation] = nil
    persistDrafts()
  }

  private func persistDrafts() {
    if let data = try? JSONEncoder().encode(drafts) { defaults.set(data, forKey: "lyre.watch.drafts.v1") }
  }

  private func accept(_ value: WatchSnapshot) {
    switch watchSnapshotDecision(current: snapshot, incoming: value) {
    case .ignore:
      return
    case .clear:
      snapshot = nil
      botDetails = [:]
      connectingCall = nil
      failedCall = nil
      routines = [:]
      routineDetails = [:]
      routineUnconfirmed = []
      routineFeedback = [:]
      pictures.removeAll()
      askOutcomes = [:]
      askFeedback = [:]
      contentHidden = true
      callTurns = []
      callReplyBaseline = nil
      callNotice = nil
      pendingCallOnOpen = false
      pendingCallRequest = nil
      clearGlance()
    case .replace:
      contentHidden = false
      if watchNewlyNeedsInput(previous: snapshot, next: value) { haptic(.notification) }
      snapshot = value
      problem("snapshot", count: value.agents.count)
      updateGlance(WatchGlance(value))
      checkQueues()
      checkReplies()
      fetchPictures()
      recordCallReply(value)
      endLostCall()
      maybeStartPendingCall()
    }
  }

  // MARK: Watch face and background work

  /// Counts reach the watch face only while Run in background is on.
  private func updateGlance(_ value: WatchGlance) {
    guard backgroundEnabled, let glances else { return }
    let counts = glances.write(value)
    let face = updateGlanceFace()
    if counts || face { WidgetCenter.shared.reloadAllTimelines() }
  }

  private func clearGlance() {
    if glances?.clear() == true { WidgetCenter.shared.reloadAllTimelines() }
  }

  func scheduleBackgroundRefresh() {
    guard backgroundEnabled else { return }
    WKApplication.shared().scheduleBackgroundRefresh(
      withPreferredDate: Date(timeIntervalSinceNow: watchRefreshInterval), userInfo: nil
    ) { _ in }
  }

  /// Asks the iPhone for fresh status while the app is not on screen. `completion` runs exactly
  /// once, within the time watchOS allows a refresh.
  func backgroundRefresh(completion: @escaping () -> Void) {
    guard backgroundEnabled else { completion(); return }
    scheduleBackgroundRefresh()
    var finished = false
    let finish = {
      guard !finished else { return }
      finished = true
      completion()
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 15) { finish() }
    start()
    refreshWhenActivated(attempt: 0, completion: finish)
  }

  private func refreshWhenActivated(attempt: Int, completion: @escaping () -> Void) {
    if session.activationState == .activated {
      problem("background", code: "REFRESH")
      refresh(completion: completion)
    } else if attempt < 20 {
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in
        self?.refreshWhenActivated(attempt: attempt + 1, completion: completion)
      }
    } else {
      completion()
    }
  }

  /// A task for data the iPhone sent stays open until that data has been delivered.
  func hold(_ task: WKWatchConnectivityRefreshBackgroundTask) {
    connectivityTasks.append(task)
    start()
    DispatchQueue.main.asyncAfter(deadline: .now() + 15) { [weak self] in
      self?.completeConnectivityTasks(force: true)
    }
    completeConnectivityTasks()
  }

  private func completeConnectivityTasks(force: Bool = false) {
    guard !connectivityTasks.isEmpty,
          force || (session.activationState == .activated && !session.hasContentPending)
    else { return }
    let tasks = connectivityTasks
    connectivityTasks = []
    tasks.forEach { $0.setTaskCompletedWithSnapshot(false) }
  }

  /// A queued note leaves `pendingSend` and reports one outcome. Only then may the draft change.
  private func checkQueues() {
    guard let snapshot, snapshot.isFresh() else { return }
    for conversation in awaitedQueue {
      guard let agent = snapshot.conversation(conversation), agent.pendingSend == nil else { continue }
      awaitedQueue.remove(conversation)
      switch agent.queueResult {
      case "sent":
        let sentText = drafts[conversation]?.text ?? ""
        drafts[conversation]?.sent = true
        drafts[conversation]?.text = ""
        feedback[conversation] = "Sent to agent"
        appendCallTurn(.init(person: sentText), conversation: conversation)
      case "expired":
        drafts[conversation]?.attempted = false
        feedback[conversation] = "The wait expired. Your note is still here."
      case "cancelled":
        drafts[conversation]?.attempted = false
        feedback[conversation] = "Wait cancelled. Review your note, then send."
      default:
        // Never resend an unconfirmed queue outcome.
        feedback[conversation] = watchRecovery("WATCH_DELIVERY_UNKNOWN")
      }
      persistDrafts()
    }
  }

  func refresh(completion: (() -> Void)? = nil) {
    if let completion { refreshWaiters.append(completion) }
    guard !refreshing else { return }
    refreshing = true
    refreshError = nil
    request(["version": 1, "action": "refresh"]) { [weak self] reply in
      guard let self else { return }
      self.refreshing = false
      if let reply, reply.ok, let snapshot = reply.snapshot { self.accept(snapshot) }
      else {
        self.refreshError = watchRecovery(reply?.code)
        self.problem("failure", code: reply?.code ?? "REFRESH_FAILED")
      }
      let waiters = self.refreshWaiters
      self.refreshWaiters = []
      waiters.forEach { $0() }
    }
  }

  /// Asks for the pictures the list names and this watch does not have, one at a time.
  private func fetchPictures(skipping: Set<String> = []) {
    guard let snapshot, let bots = snapshot.bots else { return }
    let used = Set(bots.compactMap { watchPictureRev($0.look.rev) })
    pictures.prune(used: used)
    guard reachable, !fetchingPicture,
          let rev = used.subtracting(skipping).first(where: { !pictures.has($0) }) else { return }
    fetchingPicture = true
    request(["version": 1, "action": "picture", "sessionId": snapshot.sessionId, "rev": rev]) { [weak self] reply in
      guard let self else { return }
      self.fetchingPicture = false
      if let reply, reply.ok, let picture = reply.picture, picture.rev == rev,
         self.snapshot != nil, self.pictures.store(picture) {
        self.picturesVersion += 1
        if self.updateGlanceFace() { WidgetCenter.shared.reloadAllTimelines() }
      }
      self.fetchPictures(skipping: skipping.union([rev]))
    }
  }

  private func listRoutines(_ bot: WatchBot) {
    guard reachable, let snapshot else { return }
    request(["version": 1, "action": "routines", "sessionId": snapshot.sessionId, "botId": bot.id]) { [weak self] reply in
      guard let self, let reply, reply.ok, let list = reply.routines, list.count <= watchMaxRoutines,
            self.snapshot?.bots?.contains(where: { $0.key == bot.key }) == true else { return }
      self.routines[bot.key] = list
    }
  }

  /// Reads one routine's last run. This is also the check an unconfirmed Run now waits for.
  func openRoutine(_ bot: WatchBot, _ routineId: String) {
    guard reachable, let snapshot else { return }
    request(["version": 1, "action": "routine", "sessionId": snapshot.sessionId, "botId": bot.id,
             "routineId": routineId]) { [weak self] reply in
      guard let self else { return }
      guard let reply, reply.ok, let detail = reply.routine, detail.id == routineId,
            self.snapshot?.bots?.contains(where: { $0.key == bot.key }) == true else {
        self.routineFeedback[routineId] = watchRecovery(reply?.code)
        return
      }
      self.routineDetails[routineId] = detail
      if self.routineUnconfirmed.remove(routineId) != nil { self.routineFeedback[routineId] = nil }
    }
  }

  func runRoutine(_ bot: WatchBot, _ routineId: String) {
    guard canAct, let snapshot, !routineRunning.contains(routineId),
          !routineUnconfirmed.contains(routineId), routineDetails[routineId]?.running == false else { return }
    let messageId = UUID().uuidString
    routineRunning.insert(routineId)
    routineFeedback[routineId] = nil
    request(["version": 1, "action": "runRoutine", "sessionId": snapshot.sessionId, "botId": bot.id,
             "routineId": routineId, "messageId": messageId]) { [weak self] reply in
      guard let self else { return }
      self.routineRunning.remove(routineId)
      switch watchRunOutcome(reply: reply, messageId: messageId) {
      case .started:
        self.routineFeedback[routineId] = "Started."
        self.haptic(.success)
        self.openRoutine(bot, routineId)
      case .unconfirmed:
        self.routineUnconfirmed.insert(routineId)
        self.routineFeedback[routineId] = "Not confirmed. Check the runs before running it again."
        self.haptic(.failure)
      case nil:
        self.routineFeedback[routineId] = watchRecovery(reply?.code)
        self.haptic(.failure)
      }
    }
  }

  /// Reads one Bot's latest reply. Nothing is kept on disk.
  func openBot(_ bot: WatchBot) {
    listRoutines(bot)
    guard reachable, bot.chat != nil, let snapshot else { return }
    request(["version": 1, "action": "bot", "sessionId": snapshot.sessionId, "botId": bot.id]) { [weak self] reply in
      guard let self, let reply, reply.ok, let detail = reply.bot, detail.id == bot.id,
            self.snapshot?.bots?.contains(where: { $0.key == bot.key }) == true else { return }
      self.botDetails[bot.key] = detail
    }
  }

  /// Reading works from the last snapshot. Acting needs a fresh one from a reachable iPhone.
  var canAct: Bool {
    guard reachable, let snapshot else { return false }
    return snapshot.isFresh() && snapshot.allowsActions
  }

  func send(to agent: WatchAgent, queueIfBusy: Bool = false) {
    let conversation = agent.conversationId
    var note = draft(conversation)
    guard note.canSend, !sending.contains(conversation), canAct,
          let snapshot, snapshot.holds(agent) else { return }
    // A request made during a call waits its turn when the chat is busy, and goes on waiting
    // after hang-up. Outside a call the person chooses to wait.
    let duringCall = call != nil && callConversation == conversation
    let waits = queueIfBusy
      || (duringCall && snapshot.capabilities?.queuedSend.available == true)
    // A queued attempt is a new pre-dispatch attempt; the busy receipt belonged to the old id.
    if waits { note.messageId = UUID().uuidString }
    note.attempted = true
    drafts[conversation] = note
    persistDrafts()
    sending.insert(conversation)
    canQueue.remove(conversation)
    feedback[conversation] = nil
    problem("send", code: waits ? "QUEUE" : "ATTEMPT")
    let messageId = note.messageId
    var payload: [String: Any] = ["version": 1, "action": "send", "sessionId": snapshot.sessionId,
                                 "targetId": agent.id, "messageId": messageId, "text": note.text]
    if waits { payload["queueIfBusy"] = true }
    request(payload) { [weak self] reply in
      guard let self, self.drafts[conversation]?.messageId == messageId else { return }
      self.sending.remove(conversation)
      if let reply, reply.ok, reply.messageId == messageId {
        if reply.queued != nil {
          // Waiting is visible and cancellable; the note stays in the draft until it resolves.
          self.awaitedQueue.insert(conversation)
          self.feedback[conversation] = "Waiting for the chat to be free."
          self.haptic(.click)
          self.problem("queue", code: "QUEUED")
        } else {
          self.drafts[conversation]?.sent = true
          self.drafts[conversation]?.text = ""
          self.feedback[conversation] = "Sent to agent"
          self.haptic(.success)
          self.problem("send", code: "SENT")
          self.appendCallTurn(.init(person: note.text), conversation: conversation)
          // The reply to an ended call's request is not read aloud.
          if !(duringCall && self.call == nil) {
            self.awaitingReply[conversation] = (baseline: agent.latestReply, since: Date())
          }
          // The next turn of a call needs no "New message" tap.
          if duringCall && self.call != nil { self.drafts[conversation] = WatchDraft() }
        }
      } else {
        self.haptic(.failure)
        // Only explicit pre-dispatch denials are safe to retry as a new attempt.
        let denied = ["WATCH_TARGET_UNAVAILABLE", "WATCH_CONSENT_REQUIRED", "WATCH_BUSY", "WATCH_INVALID_REQUEST", "WATCH_LIMIT_REACHED", "WATCH_PHONE_UNAVAILABLE"]
        if let code = reply?.code, denied.contains(code) {
          self.drafts[conversation]?.attempted = false
          if code == "WATCH_BUSY" && !waits {
            // An older phone omits capabilities; never send it the new queue field.
            if self.snapshot?.capabilities?.queuedSend.available == true {
              self.canQueue.insert(conversation)
              self.feedback[conversation] = "The chat is busy. You can wait for it to be free."
            } else {
              self.feedback[conversation] = watchRecovery(code)
            }
          } else {
            self.feedback[conversation] = watchRecovery(code)
          }
          self.problem("send", code: "DENIED")
          // A reconnect on the iPhone renews targets; fetch them so the next tap can go.
          if code == "WATCH_TARGET_UNAVAILABLE" { self.refresh() }
        } else { self.feedback[conversation] = watchRecovery("WATCH_DELIVERY_UNKNOWN") }
      }
      self.persistDrafts()
    }
  }

  /// The person chose to wait for a busy chat. One note per chat.
  func queueSend(to agent: WatchAgent) {
    guard snapshot?.capabilities?.queuedSend.available == true else { return }
    send(to: agent, queueIfBusy: true)
  }

  /// Cancels the waiting note and returns it to the draft for review.
  func cancelQueued(for agent: WatchAgent) {
    guard let pending = agent.pendingSend, let snapshot, snapshot.isFresh() else { return }
    let conversation = agent.conversationId
    request(["version": 1, "action": "cancelQueued", "sessionId": snapshot.sessionId,
             "targetId": agent.id, "queueId": pending.id]) { [weak self] reply in
      guard let self else { return }
      if let reply, reply.ok {
        self.awaitedQueue.remove(conversation)
        self.drafts[conversation]?.attempted = false
        self.feedback[conversation] = "Wait cancelled. Review your note, then send."
        self.problem("queue", code: "CANCELLED")
        self.persistDrafts()
      } else {
        self.feedback[conversation] = watchRecovery(reply?.code)
      }
    }
  }

  // MARK: Live calls
  // Foreground by default. The call uses the existing phone-relayed voice path and the
  // system voice for replies; no provider key or host credential reaches the watch.

  var canLiveCall: Bool {
    snapshot?.capabilities?.liveCalls.available == true
  }

  var hasCallScreen: Bool {
    incomingCall != nil || connectingCall != nil || call != nil || failedCall != nil || endedCall != nil
  }

  // MARK: Call lifecycle

  /// Starts a call with the first agent. Used by Call on open, Siri, controls and the
  /// complication; a request expires rather than starting a call later on its own.
  func requestCall(source: String) {
    pendingCallRequest = (source: source, at: Date())
    callNotice = nil
    if foreground { maybeStartPendingCall() }
    if snapshot == nil || snapshot?.isFresh() != true { refresh() }
  }

  private func maybeStartPendingCall() {
    if let pending = pendingCallRequest, Date().timeIntervalSince(pending.at) > 60 {
      pendingCallRequest = nil
      problem("call", code: "REQUEST_EXPIRED")
    }
    guard pendingCallOnOpen || pendingCallRequest != nil else { return }
    guard foreground, let snapshot, snapshot.isFresh(), canAct else { return }
    if call != nil || incomingCall != nil || connectingCall != nil {
      pendingCallOnOpen = false
      pendingCallRequest = nil
      return
    }
    let source = pendingCallRequest?.source ?? "on_open"
    pendingCallOnOpen = false
    pendingCallRequest = nil
    guard canLiveCall else {
      callNotice = snapshot.capabilities?.liveCalls.reason.flatMap(watchCapabilityReason)
        ?? "Calls are unavailable right now."
      problem("call", code: "REQUEST_UNAVAILABLE")
      return
    }
    var target = snapshot.ordered.first(where: { snapshot.holds($0) })
    if target == nil {
      for bot in snapshot.bots ?? [] {
        if let conversation = bot.chat?.conversationId,
           let found = snapshot.conversation(conversation) {
          target = found
          break
        }
      }
    }
    guard let agent = target else {
      callNotice = "Open a Bot and start a chat before calling."
      problem("call", code: "NO_TARGET")
      return
    }
    callNotice = nil
    problem("call", code: source == "on_open" ? "ON_OPEN" : "REQUESTED")
    startCall(for: agent)
  }

  private func appendCallTurn(_ turn: WatchCallTurn, conversation: String? = nil) {
    guard call != nil, let active = callConversation else { return }
    if let conversation, conversation != active { return }
    callTurns = watchCallTranscript(callTurns, appending: turn)
  }

  /// Adds what the agent said while the call is on, once per new reply.
  private func recordCallReply(_ value: WatchSnapshot) {
    guard call != nil || connectingCall != nil, let conversation = callConversation,
          let agent = value.conversation(conversation) else { return }
    let reply = agent.latestReply.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !reply.isEmpty else { return }
    guard let baseline = callReplyBaseline else {
      callReplyBaseline = reply
      return
    }
    guard reply != baseline else { return }
    callReplyBaseline = reply
    appendCallTurn(.init(agent: reply))
  }

  func startCall(for agent: WatchAgent, botKey: String? = nil) {
    guard call == nil, incomingCall == nil, connectingCall == nil, canLiveCall, canAct,
          let snapshot, snapshot.holds(agent) else { return }
    let attempt = WatchCallAttempt(conversation: agent.conversationId, title: agent.title, botKey: botKey)
    connectingCall = attempt
    callHidden = false
    failedCall = nil
    failure = nil
    endedCall = nil
    callNotice = nil
    callTurns = []
    callReplyBaseline = nil
    problem("call", code: "START")
    request(["version": 1, "action": "callStart", "sessionId": snapshot.sessionId,
             "targetId": agent.id]) { [weak self] reply in
      guard let self else { return }
      // Cancelled while connecting: a call the iPhone did start is ended again.
      guard self.connectingCall?.id == attempt.id else {
        if let summary = reply?.call {
          self.request(["version": 1, "action": "callEnd", "sessionId": self.snapshot?.sessionId ?? "",
                        "callId": summary.id]) { _ in }
          if self.call?.id == summary.id { self.call = nil }
        }
        return
      }
      self.connectingCall = nil
      guard let reply, reply.ok, let summary = reply.call else {
        var failed = attempt
        failed.reason = watchRecovery(reply?.code)
        self.failedCall = failed
        self.call = nil
        self.haptic(.failure)
        self.problem("call", code: "FAILED")
        return
      }
      let active = summary.state == "active"
      self.call = WatchCallInfo(id: summary.id, title: agent.title,
                                state: active ? "active" : "ringing",
                                startedAt: active ? Date().timeIntervalSince1970 * 1000 : 0,
                                botKey: botKey)
      self.callConversation = agent.conversationId
      self.callReplyBaseline = agent.latestReply
      // A call starts ready to talk, whatever was last sent to this chat.
      if self.draft(agent.conversationId).sent { self.newNote(agent.conversationId) }
      if active {
        self.haptic(.start)
        self.speaker.speak("Call connected.")
      }
    }
  }

  func cancelConnecting() {
    let wasConnecting = connectingCall != nil
    connectingCall = nil
    call = nil
    callTurns = []
    callConversation = nil
    callReplyBaseline = nil
    callNotice = nil
    if wasConnecting { problem("call", code: "CANCELLED") }
  }

  func dismissFailedCall() {
    failedCall = nil
    callTurns = []
    callConversation = nil
    callReplyBaseline = nil
  }

  func answerCall() {
    guard let incoming = incomingCall, canAct, let snapshot else { return }
    ringExpiry?.cancel()
    ringExpiry = nil
    callTurns = []
    callReplyBaseline = nil
    callNotice = nil
    request(["version": 1, "action": "callAnswer", "sessionId": snapshot.sessionId,
             "callId": incoming.id]) { [weak self] reply in
      guard let self else { return }
      guard let reply, reply.ok, let summary = reply.call else {
        self.incomingCall = nil
        self.problem("call", code: "FAILED")
        return
      }
      self.incomingCall = nil
      self.endedCall = nil
      self.call = WatchCallInfo(id: summary.id, title: incoming.title, state: "active",
                                startedAt: Date().timeIntervalSince1970 * 1000, botKey: incoming.botKey)
      self.callHidden = false
      self.callConversation = incoming.botKey.flatMap { key in
        self.snapshot?.bots?.first { $0.key == key }?.chat?.conversationId
      } ?? self.snapshot?.agents.first(where: { $0.title == incoming.title })?.conversationId
      if let conversation = self.callConversation {
        self.callReplyBaseline = snapshot.conversation(conversation)?.latestReply
        if self.draft(conversation).sent { self.newNote(conversation) }
      }
      self.haptic(.start)
      self.speaker.speak("Call connected.")
      self.problem("call", code: "ANSWERED")
    }
  }

  func declineCall() {
    guard let incoming = incomingCall else { return }
    ringExpiry?.cancel()
    ringExpiry = nil
    incomingCall = nil
    callTurns = []
    request(["version": 1, "action": "callDecline", "sessionId": snapshot?.sessionId ?? "",
             "callId": incoming.id]) { _ in }
    problem("call", code: "DECLINED")
  }

  /// Ends the call. A note the person already sent that is waiting for the chat stays waiting
  /// on the iPhone. A note never sent stays in the draft: ending a call sends nothing new.
  func endCall() {
    guard let active = call else { return }
    call = nil
    speaker.stop()
    let recording = voice != nil
    cancelVoice()
    sendCallEnd(active.id)
    let duration: TimeInterval? = active.startedAt > 0
      ? Date().timeIntervalSince1970 - active.startedAt / 1000 : nil
    problem("call", code: "ENDED", durationMs: duration.flatMap(watchMilliseconds))
    haptic(.stop)
    if let conversation = callConversation {
      awaitingReply[conversation] = nil
      endedCall = WatchEndedCall(who: active.title, botKey: active.botKey,
                                 conversation: conversation, duration: duration,
                                 discardedRecording: recording)
    }
    callConversation = nil
  }

  private func sendCallEnd(_ id: String) {
    guard endingCalls.insert(id).inserted else { return }
    request(["version": 1, "action": "callEnd", "sessionId": snapshot?.sessionId ?? "",
             "callId": id]) { [weak self] reply in
      self?.endingCalls.remove(id)
      // Ended, or the iPhone no longer has it.
      guard let self, reply?.ok == true || reply?.code == "WATCH_TARGET_UNAVAILABLE",
            self.defaults.string(forKey: Self.openCallKey) == id else { return }
      self.defaults.removeObject(forKey: Self.openCallKey)
    }
  }

  /// A call left open when the app closed or lost the iPhone is ended once the iPhone answers.
  private func endLostCall() {
    guard call == nil, connectingCall == nil, incomingCall == nil, canAct,
          let id = defaults.string(forKey: Self.openCallKey) else { return }
    sendCallEnd(id)
  }

  func dismissEndedCall() {
    endedCall = nil
    callTurns = []
    callConversation = nil
    callReplyBaseline = nil
  }

  /// The newest call events from the watch's own metadata-only log, newest first.
  func recentCallProblems() -> [WatchProblemEvent] {
    callHistory.recent(limit: 50)
  }

  /// Removes only this watch's call events; the rest of the problem log stays.
  func clearCallLog() {
    callHistory.clear()
    problems.clear(kind: "call")
  }

  private func handleCallEvent(_ info: WatchCallInfo) {
    if info.state == "ringing" {
      // An older iPhone also rings for a call this watch placed. One call at a time.
      guard call == nil else { return }
      // A ring queued while the watch was away can arrive long after the phone dropped it.
      guard let remaining = watchRingRemaining(startedAt: info.startedAt) else {
        problem("call", code: "RING_LATE")
        return
      }
      if connectingCall != nil {
        call = info
      } else if onScreen || backgroundEnabled {
        incomingCall = info
        callHidden = false
        haptic(.notification)
        ringExpiry?.cancel()
        let expiry = DispatchWorkItem { [weak self] in
          guard let self, self.incomingCall?.id == info.id else { return }
          self.incomingCall = nil
          self.problem("call", code: "RING_EXPIRED")
        }
        ringExpiry = expiry
        DispatchQueue.main.asyncAfter(deadline: .now() + remaining, execute: expiry)
        problem("call", code: "RING")
      }
    } else {
      incomingCall = nil
      ringExpiry?.cancel()
      ringExpiry = nil
      call = info
    }
  }

  // MARK: Voice notes
  // The watch records; the iPhone transcribes. Foreground only, ordered, never replayed: any
  // failure discards the recording and the person records again. The text only fills the draft.

  func startVoice(for agent: WatchAgent) {
    guard !voiceState.isBusy, canAct, let snapshot, snapshot.holds(agent),
          !draft(agent.conversationId).attempted, !draft(agent.conversationId).sent else { return }
    // Talking over the reply: starting to record cuts the speech off first.
    speaker.stop()
    failure = nil
    voiceStartedAt = nil
    voiceState = .starting
    voiceConversation = agent.conversationId
    askingMicrophone = true
    AVAudioApplication.requestRecordPermission { [weak self] granted in
      DispatchQueue.main.async {
        self?.askingMicrophone = false
        guard let self, self.voiceState == .starting else { return }
        guard granted else {
          self.failVoice("Allow the microphone in Watch settings to dictate.", code: "MIC_DENIED")
          return
        }
        self.beginVoice(agent: agent, sessionId: snapshot.sessionId)
      }
    }
  }

  private func beginVoice(agent: WatchAgent, sessionId: String) {
    let run = VoiceRun(conversation: agent.conversationId, agentId: agent.id, sessionId: sessionId)
    voice = run
    request(["version": 1, "action": "voiceStart", "sessionId": sessionId, "voiceId": run.id, "targetId": agent.id]) { [weak self] reply in
      guard let self, self.voice?.id == run.id else { return }
      guard let reply, reply.ok else {
        let code = reply?.code ?? "WATCH_VOICE_UNAVAILABLE"
        self.failVoice(watchRecovery(code), code: code, notify: false)
        if code == "WATCH_TARGET_UNAVAILABLE" { self.refresh() }
        return
      }
      do {
        try self.recorder.start(onChunk: { data in
          DispatchQueue.main.async { self.enqueueVoice(data, run: run.id) }
        }, onLimit: {
          DispatchQueue.main.async { if self.voice?.id == run.id { self.finishVoice() } }
        })
        self.voiceState = .recording(since: Date())
        self.voiceStartedAt = Date()
        self.haptic(.start)
        self.problem("voice", code: "START")
      } catch {
        self.failVoice("The microphone is unavailable. Type your note instead.", code: "MIC_UNAVAILABLE")
      }
    }
  }

  func finishVoice() {
    guard case .recording = voiceState, voice != nil else { return }
    let run = voice?.id
    let tail = recorder.stop()
    let elapsed = voiceStartedAt.map { Date().timeIntervalSince($0) }
    haptic(.stop)
    problem("voice", code: "STOP", durationMs: elapsed.flatMap(watchMilliseconds))
    voiceState = .sending
    // Chunks already emitted are queued on the main queue ahead of this block, so the tail
    // and the finish marker go in after them and the order stays strict.
    DispatchQueue.main.async { [weak self] in
      guard let self, self.voice?.id == run else { return }
      if let tail { self.voice?.queue.append(tail) }
      self.voice?.finishing = true
      self.pumpVoice()
    }
  }

  /// Cancel and discard. Safe to call at any time.
  func cancelVoice() {
    guard voice != nil || voiceState.isBusy else { return }
    failVoice(nil)
  }

  private func enqueueVoice(_ data: Data, run: String) {
    guard voice?.id == run, voice?.finishing == false else { return }
    voice?.queue.append(data)
    pumpVoice()
  }

  private func pumpVoice() {
    guard var run = voice, !run.inFlight, !run.dead else { return }
    if !run.queue.isEmpty {
      let chunk = watchTakeVoiceMessage(
        &run.queue, limit: min(snapshot?.voiceBytes ?? WatchVoiceRecorder.chunkBytes, 32_000))
      let seq = run.seq
      run.inFlight = true
      voice = run
      request(["version": 1, "action": "voiceChunk", "sessionId": run.sessionId, "voiceId": run.id,
               "seq": seq, "audio": chunk.base64EncodedString()]) { [weak self] reply in
        guard let self, self.voice?.id == run.id else { return }
        guard let reply, reply.ok else {
          let code = reply?.code ?? "WATCH_VOICE_FAILED"
          self.failVoice(watchRecovery(code), code: code)
          return
        }
        self.voice?.seq = seq + 1
        self.voice?.inFlight = false
        self.pumpVoice()
      }
    } else if run.finishing {
      guard run.seq > 0 else {
        failVoice("Nothing was recorded. Try again.", code: "EMPTY_RECORDING")
        return
      }
      run.inFlight = true
      voice = run
      request(["version": 1, "action": "voiceFinish", "sessionId": run.sessionId, "voiceId": run.id,
               "finalSeq": run.seq - 1]) { [weak self] reply in
        guard let self, self.voice?.id == run.id else { return }
        guard let reply, reply.ok, reply.voiceId == run.id, let text = reply.text,
              !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
          let code = reply?.code ?? "WATCH_VOICE_FAILED"
          self.failVoice(watchRecovery(code), code: code, notify: false)
          return
        }
        // Review first: the transcript only fills the draft. Send stays a separate, explicit tap.
        let existing = self.draft(run.conversation).text
        self.edit(run.conversation, text: existing.isEmpty ? text : existing + " " + text)
        self.feedback[run.conversation] = "Review your note, then send."
        self.voice = nil
        self.voiceState = .idle
        self.voiceConversation = nil
        self.voiceStartedAt = nil
        self.haptic(.success)
      }
    }
  }

  /// Discards the recording. With a message, shows why; without one, it was cancelled.
  private func failVoice(_ message: String?, code: String? = nil, notify: Bool = true) {
    _ = recorder.stop()
    let conversation = voiceConversation
    let transcribing = voiceState == .sending
    let elapsed = voiceStartedAt.map { Date().timeIntervalSince($0) }
    if let run = voice, notify, !run.dead {
      // Best effort. The phone also times a silent recording out.
      request(["version": 1, "action": "voiceCancel", "sessionId": run.sessionId, "voiceId": run.id]) { _ in }
    }
    voice = nil
    voiceConversation = nil
    voiceStartedAt = nil
    voiceState = message.map { .failed($0) } ?? .idle
    if let message, let conversation {
      failure = WatchFailureState(
        conversation: conversation,
        summary: watchFailureSummary(kind: transcribing ? .transcription : .recording,
                                     duration: elapsed, code: code)
      )
      haptic(.failure)
      problem("voice", code: "FAILED", durationMs: elapsed.flatMap(watchMilliseconds))
    }
  }

  /// Answer one plain tool request, allow once or deny. Never replays an unconfirmed answer:
  /// after an unknown outcome the request stays locked until the phone shows it resolved.
  func respond(to agent: WatchAgent, decision: String) {
    guard decision == "allow" || decision == "deny", let approval = agent.approval,
          !answering.contains(approval.id), !lockedApprovals.contains(approval.id), canAct,
          let snapshot,
          snapshot.agents.contains(where: { $0.id == agent.id && $0.approval?.id == approval.id }) else { return }
    // A cut command was not read whole. The phone refuses Allow too, but the watch never asks.
    if decision == "allow" && approval.commandTruncated {
      approvalFeedback[approval.id] = "The command was too long to show in full. Deny it here or review it on your iPhone."
      return
    }
    let messageId = approvalMessages[approval.id] ?? UUID().uuidString
    approvalMessages[approval.id] = messageId
    answering.insert(approval.id)
    approvalFeedback[approval.id] = nil
    request(["version": 1, "action": "respond", "sessionId": snapshot.sessionId, "targetId": agent.id,
             "approvalId": approval.id, "messageId": messageId, "decision": decision]) { [weak self] reply in
      guard let self else { return }
      self.answering.remove(approval.id)
      if let reply, reply.ok, reply.messageId == messageId {
        self.lockedApprovals.insert(approval.id)
        self.approvalFeedback[approval.id] = decision == "allow" ? "Allowed once" : "Denied"
        self.haptic(.success)
        self.problem("approval", code: decision == "allow" ? "ALLOWED_ONCE" : "DENIED")
        self.refresh()
      } else {
        self.haptic(.failure)
        let denied = ["WATCH_APPROVAL_UNAVAILABLE", "WATCH_CONSENT_REQUIRED", "WATCH_BUSY", "WATCH_INVALID_REQUEST", "WATCH_LIMIT_REACHED", "WATCH_PHONE_UNAVAILABLE"]
        if let code = reply?.code, denied.contains(code) {
          self.approvalMessages[approval.id] = nil
          self.approvalFeedback[approval.id] = watchRecovery(code)
          self.problem("approval", code: "REFUSED")
          if code == "WATCH_APPROVAL_UNAVAILABLE" { self.refresh() }
        } else {
          self.lockedApprovals.insert(approval.id)
          self.approvalFeedback[approval.id] = "Not confirmed. Check this request on your iPhone."
          self.problem("approval", code: "UNCONFIRMED")
        }
      }
    }
  }

  /// Answers one row of the inbox. An unconfirmed answer is never sent again.
  func answer(_ ask: WatchAsk, decision: String) {
    guard decision == "deny" ? ask.deny : decision == "allow" && ask.canAllow,
          !askSending.contains(ask.id), askOutcomes[ask.id] == nil, !ask.isExpired(), canAct,
          let snapshot, snapshot.requests?.contains(where: { $0.id == ask.id }) == true else { return }
    let messageId = UUID().uuidString
    askSending.insert(ask.id)
    askFeedback[ask.id] = nil
    request(["version": 1, "action": "answer", "sessionId": snapshot.sessionId, "askId": ask.id,
             "messageId": messageId, "decision": decision]) { [weak self] reply in
      guard let self else { return }
      self.askSending.remove(ask.id)
      if let outcome = watchAskOutcome(reply: reply, messageId: messageId, decision: decision) {
        self.askOutcomes[ask.id] = outcome
        self.haptic(outcome == .unconfirmed ? .failure : .success)
        self.problem("approval", code: outcome == .unconfirmed ? "UNCONFIRMED"
          : outcome == .allowed ? "ALLOWED_ONCE" : "DENIED")
      } else {
        self.askFeedback[ask.id] = watchRecovery(reply?.code)
        self.haptic(.failure)
        self.problem("approval", code: "REFUSED")
      }
      self.refresh()
    }
  }

  private func request(_ value: [String: Any], completion: @escaping (WatchReply?) -> Void) {
    guard session.activationState == .activated, session.isReachable,
          // Escaped slashes can double a quiet audio chunk past the iPhone's message limit.
          let data = try? JSONSerialization.data(withJSONObject: value, options: [.withoutEscapingSlashes]),
          let json = String(data: data, encoding: .utf8) else {
      completion(WatchReply(ok: false, snapshot: nil, messageId: nil, code: "WATCH_PHONE_UNAVAILABLE"))
      return
    }
    var finished = false
    var deadline: DispatchWorkItem?
    let finish: (WatchReply?) -> Void = { reply in
      // All completion paths serialize here, including timeout versus late receipt.
      DispatchQueue.main.async {
        guard !finished else { return }
        finished = true
        deadline?.cancel()
        completion(reply)
      }
    }
    let timeout = DispatchWorkItem { finish(nil) }
    deadline = timeout
    DispatchQueue.main.asyncAfter(deadline: .now() + 25, execute: timeout)
    session.sendMessage(["ambleWatchRequest": json], replyHandler: { message in
      let reply = (message["ambleWatchReply"] as? String)?.data(using: .utf8)
        .flatMap { $0.count <= 48_000 ? (try? JSONDecoder().decode(WatchReply.self, from: $0)) : nil }
      finish(reply)
    }, errorHandler: { _ in finish(nil) })
  }

  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.reachable = session.isReachable
      self.receiveContext(session.receivedApplicationContext)
      self.flushProblems()
      if self.reachable && self.foreground { self.refresh() }
      self.completeConnectivityTasks()
    }
  }
  func sessionReachabilityDidChange(_ session: WCSession) {
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.reachable = session.isReachable
      self.problem("link", code: session.isReachable ? "REACHABLE" : "UNREACHABLE")
      if session.isReachable && self.foreground { self.refresh() }
    }
  }

  /// A log batch is only dropped from the watch after its transfer finishes. A failure puts it
  /// back so the next attempt keeps the tail.
  func session(_ session: WCSession, didFinish userInfoTransfer: WCSessionUserInfoTransfer,
               error: Error?) {
    DispatchQueue.main.async { [weak self] in
      guard let self, let id = userInfoTransfer.userInfo["ambleWatchLogId"] as? String else { return }
      self.problemBatches.remove(id)
      if error == nil {
        self.problems.acknowledge(id)
        if self.problems.shouldSendNow { self.flushProblems() }
      } else {
        self.problems.requeue(id)
        // Wait before trying again, so a link that keeps failing is not retried in a loop.
        self.problems.record("failure", code: "LOG_TRANSFER_FAILED")
        self.sendProblemsLater(after: 60)
      }
      self.completeConnectivityTasks()
    }
  }
  func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
    DispatchQueue.main.async { [weak self] in
      self?.receiveContext(applicationContext)
      self?.completeConnectivityTasks()
    }
  }
  func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
    DispatchQueue.main.async { [weak self] in self?.receiveCall(message) }
  }
  func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any]) {
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      defer { self.completeConnectivityTasks() }
      if let json = userInfo["ambleWatchGlance"] as? String {
        if let glance = WatchGlance.decode(json) {
          if glance.isCleared { self.clearGlance() } else { self.updateGlance(glance) }
        }
        return
      }
      self.receiveCall(userInfo)
    }
  }
  /// The iPhone's ring for this call ended: answered, declined or expired there.
  private func stopRinging(_ id: String) {
    guard incomingCall?.id == id else { return }
    ringExpiry?.cancel()
    ringExpiry = nil
    incomingCall = nil
    problem("call", code: "RING_EXPIRED")
  }

  private func receiveCall(_ payload: [String: Any]) {
    if let json = payload["ambleWatchCallEnded"] as? String, json.utf8.count <= 8_000,
       let data = json.data(using: .utf8),
       let info = try? JSONDecoder().decode(WatchCallInfo.self, from: data) {
      stopRinging(info.id)
      return
    }
    guard let json = payload["ambleWatchCall"] as? String, json.utf8.count <= 8_000,
          let data = json.data(using: .utf8),
          let info = try? JSONDecoder().decode(WatchCallInfo.self, from: data) else { return }
    handleCallEvent(info)
  }
  private func receiveContext(_ context: [String: Any]) {
    guard let json = context["ambleWatchSnapshot"] as? String, let data = json.data(using: .utf8),
          data.count <= 48_000, let value = try? JSONDecoder().decode(WatchSnapshot.self, from: data) else { return }
    accept(value)
  }
}
