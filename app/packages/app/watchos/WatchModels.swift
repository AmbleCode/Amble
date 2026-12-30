import Foundation

struct WatchApproval: Codable, Equatable {
  let id: String
  let title: String
  let detail: String
  /// The full command after phone-side redaction. Also sent by a phone that supports full text.
  var command: String? = nil
  /// The phone cut the command, so Allow must be disabled on the wrist.
  var commandTruncated: Bool = false
  /// A secret-shaped value was replaced before sending.
  var commandRedacted: Bool = false

  enum CodingKeys: String, CodingKey { case id, title, detail, command, commandTruncated, commandRedacted }

  init(id: String, title: String, detail: String, command: String? = nil,
       commandTruncated: Bool = false, commandRedacted: Bool = false) {
    self.id = id
    self.title = title
    self.detail = detail
    self.command = command
    self.commandTruncated = commandTruncated
    self.commandRedacted = commandRedacted
  }

  // Older phones omit the command fields; a missing key keeps the bounded card working.
  init(from decoder: Decoder) throws {
    let container = try decoder.container(keyedBy: CodingKeys.self)
    id = try container.decode(String.self, forKey: .id)
    title = try container.decode(String.self, forKey: .title)
    detail = try container.decode(String.self, forKey: .detail)
    command = try container.decodeIfPresent(String.self, forKey: .command)
    commandTruncated = try container.decodeIfPresent(Bool.self, forKey: .commandTruncated) ?? false
    commandRedacted = try container.decodeIfPresent(Bool.self, forKey: .commandRedacted) ?? false
  }
}

struct WatchQueuedSend: Codable, Equatable {
  let id: String
  let expiresAt: Double
}

struct WatchCallSummary: Codable, Equatable {
  let id: String
  let state: String
}

/// A live call as the watch shows it. Audio still travels through the phone-relayed voice path.
struct WatchCallInfo: Codable, Equatable, Identifiable {
  let id: String
  let title: String
  var state: String
  var muted: Bool = false
  var startedAt: Double = 0
  /// Which Bot the call is with, so the ring shows its face. A title alone is not unique.
  var botKey: String? = nil

  enum CodingKeys: String, CodingKey { case id, title, state, muted, startedAt, botKey }

  init(id: String, title: String, state: String, muted: Bool = false, startedAt: Double = 0,
       botKey: String? = nil) {
    self.botKey = botKey
    self.id = id
    self.title = title
    self.state = state
    self.muted = muted
    self.startedAt = startedAt
  }

  // A ring payload carries only id, title and state, and from a newer iPhone the Bot.
  init(from decoder: Decoder) throws {
    let container = try decoder.container(keyedBy: CodingKeys.self)
    id = try container.decode(String.self, forKey: .id)
    title = try container.decode(String.self, forKey: .title)
    state = try container.decode(String.self, forKey: .state)
    muted = try container.decodeIfPresent(Bool.self, forKey: .muted) ?? false
    startedAt = try container.decodeIfPresent(Double.self, forKey: .startedAt) ?? 0
    botKey = try container.decodeIfPresent(String.self, forKey: .botKey)
  }
}

/// "#RRGGBB" from the phone's theme, or nil. Anything else is ignored, never trusted.
func watchAccentComponents(_ hex: String?) -> (red: Double, green: Double, blue: Double)? {
  guard let hex, hex.utf8.count == 7, hex.hasPrefix("#"), let value = UInt32(hex.dropFirst(), radix: 16) else { return nil }
  return (Double((value >> 16) & 0xFF) / 255, Double((value >> 8) & 0xFF) / 255, Double(value & 0xFF) / 255)
}

struct WatchAgent: Codable, Identifiable {
  let id: String
  let conversationId: String
  let title: String
  let computer: String
  let project: String
  let status: String
  let latestReply: String
  /// Only present when the phone found this exact tool request safe to answer from the wrist.
  var approval: WatchApproval? = nil
  /// One reviewed note waiting for this chat to become free.
  var pendingSend: WatchQueuedSend? = nil
  /// The last queue outcome, shown briefly so a disappearing note is explained.
  var queueResult: String? = nil

  var statusLabel: String {
    switch status {
    case "needsInput": return "Needs your input"
    case "ready": return "Ready to review"
    case "working": return "Working"
    case "error": return "Needs attention"
    default: return "Idle"
    }
  }

  /// A shape per status, so state never depends on color alone.
  var symbol: String {
    switch status {
    case "needsInput": return "exclamationmark.bubble.fill"
    case "ready": return "checkmark.circle.fill"
    case "working": return "ellipsis.circle.fill"
    case "error": return "exclamationmark.triangle.fill"
    default: return "moon.zzz.fill"
    }
  }

  /// Lower sorts first: what needs the person comes before what is only running.
  var attentionRank: Int {
    switch status {
    case "needsInput": return 0
    case "error": return 1
    case "ready": return 2
    case "working": return 3
    default: return 4
    }
  }
}

/// Counts over the agents the phone shared. `total` can exceed what fits on the wrist.
struct WatchSummary: Equatable {
  let needsInput: Int
  let ready: Int
  let working: Int
  let attention: Int

  init(_ agents: [WatchAgent]) {
    needsInput = agents.filter { $0.status == "needsInput" }.count
    ready = agents.filter { $0.status == "ready" }.count
    working = agents.filter { $0.status == "working" }.count
    attention = agents.filter { $0.status == "error" }.count
  }

  var isQuiet: Bool { needsInput + ready + working + attention == 0 }
}

/// How a Bot is drawn. Every field but the kind is optional, so a newer phone never breaks decoding.
struct WatchBotLook: Codable, Equatable {
  let kind: String
  var id: String? = nil
  var color: Int? = nil
  /// A custom gradient ball's two or three hex stops.
  var colors: [String]? = nil
  /// A pet picture and who drew it.
  var rev: String? = nil
  var fallback: String? = nil
  var credit: String? = nil
}

/// A picture name is used as a file name, so only the form the iPhone makes is accepted.
func watchPictureRev(_ rev: String?) -> String? {
  guard let rev, rev.utf8.count == 16, rev.allSatisfy({ "0123456789abcdef".contains($0) }) else { return nil }
  return rev
}

struct WatchPictureFile: Equatable {
  let rev: String
  let bytes: Int
  let modified: Date
}

/// Which cached pictures to delete: first those no Bot uses, then the oldest, until the cache is
/// within 40 files and 2 MB.
func watchPicturesToDelete(_ files: [WatchPictureFile], used: Set<String>,
                           maxFiles: Int = 40, maxBytes: Int = 2 * 1024 * 1024) -> [String] {
  var delete = files.filter { !used.contains($0.rev) }.map(\.rev)
  var kept = files.filter { used.contains($0.rev) }.sorted { $0.modified < $1.modified }
  var bytes = kept.reduce(0) { $0 + $1.bytes }
  while !kept.isEmpty && (kept.count > maxFiles || bytes > maxBytes) {
    let oldest = kept.removeFirst()
    bytes -= oldest.bytes
    delete.append(oldest.rev)
  }
  return delete
}

struct WatchPictureReply: Codable, Equatable {
  let rev: String
  let data: String
}

/// Where a note for a Bot goes: the same ids the agent list uses.
struct WatchBotChat: Codable, Equatable {
  let targetId: String
  let conversationId: String
  var pendingSend: WatchQueuedSend? = nil
  var queueResult: String? = nil
}

/// Read from the iPhone only when a Bot is opened.
struct WatchBotDetail: Codable, Equatable {
  let id: String
  let chatTitle: String
  let reply: String
  let updatedAt: Double
}

struct WatchBot: Codable, Equatable, Identifiable {
  let id: String
  /// The same Bot across sessions.
  let key: String
  let name: String
  let look: WatchBotLook
  let state: String
  let waiting: Int
  let computer: String
  var chat: WatchBotChat? = nil

  var stateLabel: String {
    switch state {
    case "needsYou": return "Needs you"
    case "attention": return "Needs attention"
    case "ready": return "Ready to review"
    case "working": return "Working"
    case "offline": return "Computer offline"
    case "noChat": return "No chat yet"
    default: return "Idle"
    }
  }

  /// A shape per state, so state never depends on color alone.
  var symbol: String {
    switch state {
    case "needsYou": return "exclamationmark.bubble.fill"
    case "attention": return "exclamationmark.triangle.fill"
    case "ready": return "checkmark.circle.fill"
    case "working": return "ellipsis.circle.fill"
    case "offline": return "wifi.slash"
    case "noChat": return "bubble.left"
    default: return "moon.zzz.fill"
    }
  }

  var initial: String { name.trimmingCharacters(in: .whitespaces).first.map { String($0).uppercased() } ?? "?" }
}

let watchMaxBots = 24
let watchMaxAsks = 8

/// One row of the requests inbox. What may be answered is decided on the iPhone.
struct WatchAsk: Codable, Equatable, Identifiable {
  let id: String
  var botKey: String? = nil
  let botName: String
  let kind: String
  let title: String
  let summary: String
  var command: String? = nil
  var commandTruncated: Bool? = nil
  var commandRedacted: Bool? = nil
  let computer: String
  var project: String? = nil
  let askedAt: Double
  var expiresAt: Double? = nil
  let allow: Bool
  let deny: Bool
  var blocked: String? = nil

  /// A cut command was not read whole, whatever else the row says.
  var canAllow: Bool { allow && commandTruncated != true }

  func isExpired(at date: Date = Date()) -> Bool {
    guard let expiresAt else { return false }
    return date.timeIntervalSince1970 * 1000 >= expiresAt
  }

  /// Why Allow is off, in words.
  var blockedSentence: String? {
    switch blocked {
    case "lasting": return "This gives lasting access, so it can only be allowed on your iPhone."
    case "sensitive": return "Payments, deletes and sign-in changes can only be allowed on your iPhone."
    case "long": return "The command is too long to show in full. Allow is off here; review it on your iPhone."
    case "review": return "Review on iPhone."
    case "question": return "Answer on iPhone."
    default: return nil
    }
  }
}

/// What became of an answer sent from the wrist.
enum WatchAskOutcome: Equatable {
  case allowed
  case denied
  case unconfirmed
}

/// What the watch may claim after an answer: only a matching confirmation counts, a refusal
/// before anything was sent can be tried again, and everything else is unknown.
func watchAskOutcome(reply: WatchReply?, messageId: String, decision: String) -> WatchAskOutcome? {
  if let reply, reply.ok, reply.messageId == messageId, reply.resolved == decision {
    return decision == "allow" ? .allowed : .denied
  }
  let refused = ["WATCH_APPROVAL_UNAVAILABLE", "WATCH_CONSENT_REQUIRED", "WATCH_BUSY",
                 "WATCH_INVALID_REQUEST", "WATCH_LIMIT_REACHED", "WATCH_PHONE_UNAVAILABLE"]
  if let code = reply?.code, refused.contains(code) { return nil }
  return .unconfirmed
}

struct WatchSnapshot: Codable {
  /// The most audio one voice message may carry. Absent from an older iPhone.
  var voiceBytes: Int?
  let version: Int
  let sessionId: String
  let updatedAt: Double
  let expiresAt: Double
  let total: Int
  /// The phone's accent. Absent from an older phone app.
  var accent: String? = nil
  /// Readiness booleans and reasons. Absent from an older phone app.
  var capabilities: WatchCapabilities? = nil
  /// False when Amble was not in front on the iPhone.
  var phoneActive: Bool? = nil
  /// The iPhone also takes actions then. Absent from an older phone app, which only reads.
  var awayActions: Bool? = nil

  /// The phone's Bots. Absent from an older phone app, which gets the agent list alone.
  /// Sentences written on the iPhone. Each is reviewed here before it is sent.
  var quickAsks: [String]? = nil
  var bots: [WatchBot]? = nil
  var botsTotal: Int? = nil
  /// The requests inbox. Sent with the Bots.
  var requests: [WatchAsk]? = nil
  var requestsTotal: Int? = nil

  var allowsActions: Bool { phoneActive != false || awayActions == true }
  let agents: [WatchAgent]

  /// The chat a note goes to: its agent row, or a Bot's chat that is older than the agent list
  /// holds. Both are sent the same way and the iPhone checks them the same way.
  func conversation(_ id: String) -> WatchAgent? {
    if let agent = agents.first(where: { $0.conversationId == id }) { return agent }
    guard let bot = bots?.first(where: { $0.chat?.conversationId == id }), let chat = bot.chat else { return nil }
    let status: String
    switch bot.state {
    case "needsYou": status = "needsInput"
    case "attention": status = "error"
    case "ready": status = "ready"
    case "working": status = "working"
    default: status = "idle"
    }
    return WatchAgent(id: chat.targetId, conversationId: chat.conversationId, title: bot.name,
                      computer: bot.computer, project: "", status: status, latestReply: "",
                      pendingSend: chat.pendingSend, queueResult: chat.queueResult)
  }

  func holds(_ agent: WatchAgent) -> Bool { conversation(agent.conversationId)?.id == agent.id }

  /// Attention first, then the phone's own (recency) order; stable within a status.
  var ordered: [WatchAgent] {
    agents.enumerated()
      .sorted { ($0.element.attentionRank, $0.offset) < ($1.element.attentionRank, $1.offset) }
      .map(\.element)
  }

  var summary: WatchSummary { WatchSummary(agents) }

  /// Current enough to act on.
  func isFresh(at date: Date = Date()) -> Bool {
    let now = date.timeIntervalSince1970 * 1000
    return version == 1 && UUID(uuidString: sessionId) != nil &&
      updatedAt <= now + 5000 && expiresAt > now && expiresAt <= now + 90_000 &&
      hasBoundedRows
  }

  private var hasBoundedRows: Bool {
    let list = bots ?? []
    return agents.count <= 20 && Set(agents.map(\.id)).count == agents.count &&
      list.count <= watchMaxBots && Set(list.map(\.id)).count == list.count &&
      (requests?.count ?? 0) <= watchMaxAsks &&
      (quickAsks?.count ?? 0) <= 6 && (quickAsks ?? []).allSatisfy { $0.utf16.count <= 200 }
  }

  /// A snapshot worth showing, read-only, even after it stops being fresh.
  func isWellFormed(at date: Date = Date()) -> Bool {
    let now = date.timeIntervalSince1970 * 1000
    return version == 1 && UUID(uuidString: sessionId) != nil &&
      updatedAt.isFinite && expiresAt.isFinite && updatedAt > 0 && updatedAt <= now + 5000 &&
      expiresAt > updatedAt && expiresAt <= updatedAt + 90_000 && hasBoundedRows
  }

  /// Agent text is kept on the wrist for at most a day without a newer snapshot.
  static let retainedForMilliseconds: Double = 24 * 60 * 60 * 1000

  func isRetained(at date: Date = Date()) -> Bool {
    date.timeIntervalSince1970 * 1000 - updatedAt <= Self.retainedForMilliseconds
  }

  /// The empty snapshot a phone sends to remove what it shared.
  var isRetirement: Bool { updatedAt == 0 && expiresAt == 0 && agents.isEmpty }
}

enum WatchSnapshotDecision: Equatable {
  case ignore
  case replace
  case clear
}

/// What a received snapshot does to the one already on screen. An older or malformed one is
/// ignored; only the phone's explicit empty snapshot, or age, removes what is shown.
func watchSnapshotDecision(current: WatchSnapshot?, incoming: WatchSnapshot,
                           now: Date = Date()) -> WatchSnapshotDecision {
  if incoming.isRetirement { return .clear }
  guard incoming.isWellFormed(at: now), incoming.isRetained(at: now) else { return .ignore }
  if let current, current.updatedAt > incoming.updatedAt { return .ignore }
  return .replace
}

/// True when an agent that was not waiting on the person now is. Used for one haptic.
func watchNewlyNeedsInput(previous: WatchSnapshot?, next: WatchSnapshot) -> Bool {
  guard let previous else { return false }
  let waiting = Set(previous.agents.filter { $0.status == "needsInput" }.map(\.conversationId))
  return next.agents.contains { $0.status == "needsInput" && !waiting.contains($0.conversationId) }
}

extension WatchGlance {
  init(_ snapshot: WatchSnapshot) {
    let summary = snapshot.summary
    self.init(needsInput: summary.needsInput, ready: summary.ready, working: summary.working,
              attention: summary.attention, updatedAt: snapshot.updatedAt)
    if let bots = snapshot.bots, !bots.isEmpty {
      botsNeedYou = bots.filter { $0.state == "needsYou" }.count
    }
  }
}

/// A duration as whole milliseconds that fits a 32-bit `Int`, or nil when it is not a number.
/// Converting NaN, infinity or a large value to `Int` traps on arm64_32 watches.
func watchMilliseconds(_ seconds: TimeInterval) -> Int? {
  guard seconds.isFinite else { return nil }
  return Int(min(max(seconds * 1000, 0), 1_000_000_000))
}

/// A duration in words, at least one second, or nil when it is not a number.
func watchDurationText(_ seconds: TimeInterval) -> String? {
  guard seconds.isFinite else { return nil }
  let whole = Int(min(max(seconds.rounded(), 1), 1_000_000))
  if whole < 60 { return whole == 1 ? "1 second" : "\(whole) seconds" }
  let minutes = whole / 60
  return minutes == 1 ? "1 minute" : "\(minutes) minutes"
}

/// The phone drops an unanswered ring after this long.
let watchRingLifetime: TimeInterval = 30

/// Seconds a received ring should still show, or nil when it arrived too late. `startedAt` is
/// milliseconds from the phone; an older phone sends none and the ring gets the full time.
func watchRingRemaining(startedAt: Double, now: Date = Date()) -> TimeInterval? {
  guard startedAt.isFinite, startedAt > 0 else { return watchRingLifetime }
  let age = max(0, now.timeIntervalSince1970 - startedAt / 1000)
  let remaining = watchRingLifetime - age
  return remaining > 0 ? remaining : nil
}

/// A call that ended, shown until dismissed. A note is never sent by ending a call.
/// A call being placed, or one that could not be connected.
struct WatchCallAttempt: Equatable {
  let id = UUID()
  let conversation: String
  let title: String
  var botKey: String? = nil
  var reason: String? = nil
}

/// One line of the current call's transcript. Kept only in memory; no audio or notes are stored.
struct WatchCallTurn: Equatable {
  /// `person` or `agent`.
  let speaker: String
  let text: String

  var isPerson: Bool { speaker == "person" }

  init(speaker: String, text: String) {
    self.speaker = speaker
    self.text = text
  }

  init(person text: String) { self.init(speaker: "person", text: text) }
  init(agent text: String) { self.init(speaker: "agent", text: text) }
}

/// The newest whole words of a caption, up to `limit` characters, or the whole line when it fits.
/// Cutting from the front keeps the words being said now on a short watch screen.
func watchCallNewestWords(_ text: String, limit: Int) -> String {
  let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
  guard limit > 0, trimmed.count > limit else { return trimmed }
  let tail = trimmed.suffix(limit)
  guard let space = tail.firstIndex(of: " ") else { return "..." + String(tail) }
  return "..." + String(tail[tail.index(after: space)...])
}

/// Appends one call turn: trims surrounding whitespace, ignores an empty line or an exact repeat of
/// the newest line, and keeps the newest `limit` turns.
func watchCallTranscript(_ turns: [WatchCallTurn], appending turn: WatchCallTurn,
                         limit: Int = 100) -> [WatchCallTurn] {
  let text = turn.text.trimmingCharacters(in: .whitespacesAndNewlines)
  guard !text.isEmpty, limit > 0 else { return turns }
  let line = WatchCallTurn(speaker: turn.speaker, text: text)
  if turns.last == line { return turns }
  var next = turns
  next.append(line)
  if next.count > limit { next.removeFirst(next.count - limit) }
  return next
}

/// A sentence for one call event in the watch's metadata-only log, or nil for another kind.
func watchCallLogText(_ event: WatchProblemEvent) -> String? {
  guard event.kind == "call" else { return nil }
  switch event.code {
  case "START": return "Call started"
  case "RING": return "Incoming call"
  case "RING_LATE": return "Late ring ignored"
  case "RING_EXPIRED": return "Missed call"
  case "ANSWERED": return "Call answered"
  case "DECLINED": return "Call declined"
  case "CANCELLED": return "Call cancelled"
  case "ENDED":
    if let ms = event.durationMs, let text = watchDurationText(Double(ms) / 1000) {
      return "Call ended after \(text)"
    }
    return "Call ended"
  case "FAILED": return "Call could not connect"
  case "ON_OPEN": return "Call started when Amble opened"
  case "REQUESTED": return "Call requested"
  case "REQUEST_UNAVAILABLE": return "Call unavailable"
  case "REQUEST_EXPIRED": return "Call request expired"
  case "NO_TARGET": return "No Bot chat to call"
  default: return nil
  }
}

struct WatchEndedCall: Equatable {
  var who = ""
  var botKey: String? = nil
  let conversation: String
  let duration: TimeInterval?
  let discardedRecording: Bool

  var title: String {
    duration.flatMap(watchDurationText).map { "Call ended after \($0)." } ?? "Call ended."
  }
}

struct WatchReply: Decodable {
  let ok: Bool
  let snapshot: WatchSnapshot?
  let messageId: String?
  let code: String?
  var resolved: String? = nil
  var voiceId: String? = nil
  var text: String? = nil
  var queued: WatchQueuedSend? = nil
  var call: WatchCallSummary? = nil
  var bot: WatchBotDetail? = nil
  var picture: WatchPictureReply? = nil
  var routines: [WatchRoutine]? = nil
  var routine: WatchRoutineDetail? = nil
}

let watchMaxRoutines = 8

struct WatchRoutine: Codable, Equatable, Identifiable {
  let id: String
  let name: String
  var nextRunAt: Double? = nil
  let paused: Bool
}

struct WatchRoutineRun: Codable, Equatable {
  let status: String
  let at: Double
}

struct WatchRoutineDetail: Codable, Equatable {
  let id: String
  let name: String
  var nextRunAt: Double? = nil
  let paused: Bool
  let computer: String
  let running: Bool
  var lastRun: WatchRoutineRun? = nil
}

enum WatchRunOutcome: Equatable { case started, unconfirmed }

/// Nil when the iPhone said nothing was started. No answer at all leaves the run unconfirmed.
func watchRunOutcome(reply: WatchReply?, messageId: String) -> WatchRunOutcome? {
  if let reply, reply.ok, reply.messageId == messageId { return .started }
  let refused = ["WATCH_ROUTINE_RUNNING", "WATCH_TARGET_UNAVAILABLE", "WATCH_CONSENT_REQUIRED", "WATCH_BUSY",
                 "WATCH_INVALID_REQUEST", "WATCH_LIMIT_REACHED", "WATCH_PHONE_UNAVAILABLE"]
  if let code = reply?.code, refused.contains(code) { return nil }
  return .unconfirmed
}

struct WatchDraft: Codable {
  var text = ""
  var messageId = UUID().uuidString
  // Persist before transmission. Relaunch must never replay a possibly delivered note.
  var attempted = false
  var sent = false

  var canSend: Bool {
    !attempted && !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && text.utf16.count <= 2000
  }
}

func watchRecovery(_ code: String?) -> String {
  switch code {
  case "WATCH_TARGET_UNAVAILABLE": return "Refresh agents. This conversation or its access changed."
  case "WATCH_CONSENT_REQUIRED": return "Sending from the watch is unavailable. Open Amble on your iPhone to continue."
  case "WATCH_BUSY": return "Another note is being sent. Wait, then try again."
  case "WATCH_INVALID_REQUEST": return "Keep your note under 2,000 characters. Update Amble on both devices if this continues."
  case "WATCH_LIMIT_REACHED": return "Open Amble on your iPhone to continue messaging."
  case "WATCH_ROUTINE_RUNNING": return "This routine is still running."
  case "WATCH_APPROVAL_UNAVAILABLE": return "Refresh agents. This request was answered or changed. Review it on your iPhone."
  case "WATCH_VOICE_UNAVAILABLE": return "Voice notes are unavailable right now. Check Voice and AI consent in Amble on your iPhone, or type your note."
  case "WATCH_VOICE_FAILED": return "Could not turn that into text. Record again or type your note."
  case "WATCH_DELIVERY_UNKNOWN": return "Delivery is unconfirmed. Check this conversation on your iPhone before sending again."
  default: return "Open Amble on your iPhone and connect to your computer, then refresh."
  }
}

enum WatchVoiceState: Equatable {
  case idle
  case starting
  case recording(since: Date)
  case sending
  case failed(String)

  var isBusy: Bool {
    switch self {
    case .starting, .recording, .sending: return true
    default: return false
    }
  }
}

/// What a voice note in progress does when the watch app stops being the active screen.
enum WatchVoiceSceneAction: Equatable {
  case keep
  case finish
  case cancel
}

/// Wrist down must not lose what was said: a recording stops and is turned into text, and a text
/// already being waited for is still waited for. The text only fills the draft.
func watchVoiceSceneAction(_ state: WatchVoiceState, background: Bool, inCall: Bool,
                           askingMicrophone: Bool) -> WatchVoiceSceneAction {
  switch state {
  case .starting:
    // Answering the microphone prompt must not cancel the recording it was asked for.
    return askingMicrophone && !background ? .keep : .cancel
  case .recording:
    if inCall { return background ? .cancel : .keep }
    return .finish
  case .sending, .idle, .failed:
    return .keep
  }
}

/// What to say aloud for an agent after a note was sent, or nil to keep waiting.
/// `baseline` is the reply that was already there when the note went out.
func watchSpokenLine(for agent: WatchAgent, baseline: String) -> String? {
  switch agent.status {
  case "working": return nil
  case "needsInput": return "Amble needs your input."
  case "error": return "Something went wrong."
  default: return !agent.latestReply.isEmpty && agent.latestReply != baseline ? agent.latestReply : nil
  }
}

/// Readiness from the phone: a boolean and, when false, one reason code. Older phones omit it.
struct WatchCapability: Codable, Equatable {
  let available: Bool
  var reason: String? = nil
}

struct WatchCapabilities: Codable, Equatable {
  let voiceNotes: WatchCapability
  let approvals: WatchCapability
  let fullCommand: WatchCapability
  let queuedSend: WatchCapability
  let liveCalls: WatchCapability
}

/// Joins the chunks waiting to go into one message of at most `limit` bytes, oldest first. The
/// first chunk always goes, whatever the limit.
func watchTakeVoiceMessage(_ queue: inout [Data], limit: Int) -> Data {
  var message = queue.removeFirst()
  while let next = queue.first, message.count + next.count <= limit {
    message.append(next)
    queue.removeFirst()
  }
  return message
}

/// The sentence for a capability reason. The phone sends only the code.
func watchCapabilityReason(_ reason: String?) -> String? {
  switch reason {
  case "connection": return "Connect to your computer on your iPhone."
  case "permission": return "This device needs workspace access on your computer."
  case "consent": return "Turn on third-party AI consent in Amble on your iPhone."
  case "provider": return "Set up a speech provider on your computer."
  case "plan": return "Your plan does not include this."
  case "runtime": return "The optional voice runtime is not installed on your computer."
  case "background": return "Turn on Run in background in this watch app."
  case "phone": return "Open Amble on your iPhone to do this."
  case "unavailable": return "Not available in this build."
  default: return nil
  }
}

enum WatchFailureKind: String {
  case recording
  case transcription
  case call
}

/// A short end state: what stopped, how long it ran, and whether a new try is safe. Recorded
/// audio is discarded, so Try again always starts a new recording.
struct WatchFailureSummary: Equatable {
  let kind: WatchFailureKind
  /// Nil when nothing ran, so no length is claimed.
  let duration: TimeInterval?
  let detail: String
  let retryable: Bool

  var durationText: String? { duration.flatMap(watchDurationText) }

  var title: String {
    switch kind {
    case .transcription: return "Your recording was not turned into text."
    case .recording:
      return durationText.map { "Recording stopped after \($0)." } ?? "Recording did not start."
    case .call: return durationText.map { "Call stopped after \($0)." } ?? "Call did not start."
    }
  }
}

func watchFailureSummary(kind: WatchFailureKind, duration: TimeInterval?,
                         code: String?) -> WatchFailureSummary {
  let detail: String
  switch code {
  case "WATCH_VOICE_FAILED", "WATCH_VOICE_UNAVAILABLE":
    detail = "Could not turn that into text. Nothing was sent."
  case "WATCH_TARGET_UNAVAILABLE":
    detail = "This conversation or its access changed. Nothing was sent."
  case "WATCH_CONSENT_REQUIRED":
    detail = "Sending from the watch is unavailable. Nothing was sent."
  case "WATCH_BUSY":
    detail = "The chat was busy. Nothing was sent."
  case "WATCH_PHONE_UNAVAILABLE":
    detail = "Your iPhone did not answer. Nothing was sent."
  case "AUDIO_INTERRUPTED":
    detail = "The audio session stopped. Nothing was sent."
  case "MIC_DENIED":
    detail = "The microphone is not allowed. Nothing was sent."
  case "MIC_UNAVAILABLE":
    detail = "The microphone is unavailable. Nothing was sent."
  case "EMPTY_RECORDING":
    detail = "Nothing was recorded."
  default:
    detail = "Recording stopped. Nothing was sent."
  }
  return WatchFailureSummary(kind: kind, duration: duration, detail: detail, retryable: true)
}

/// The failed recording, bound to the conversation whose Try again control should show it.
struct WatchFailureState: Equatable {
  let conversation: String
  let summary: WatchFailureSummary
}

/// What the watch should do after the system took or returned the audio session.
enum WatchAudioEvent: Equatable {
  case interrupted
  case interruptionEnded(shouldResume: Bool)
  case routeLost
  case routeRestored
}

enum WatchAudioRecovery: Equatable {
  case stopAndPrompt(String)
  case stop
  case none
}

/// The one sentence to show. Speech can continue when the system says so; a recording cannot,
/// because the discarded audio is never resent.
func watchAudioRecovery(for event: WatchAudioEvent) -> WatchAudioRecovery {
  switch event {
  case .interrupted:
    return .stopAndPrompt("Audio was interrupted. Tap to continue.")
  case .interruptionEnded(let shouldResume):
    return shouldResume ? .none : .stop
  case .routeLost:
    return .stopAndPrompt("Your audio route changed. Tap to continue.")
  case .routeRestored:
    return .none
  }
}
