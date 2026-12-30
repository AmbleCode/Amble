import XCTest
@testable import AmbleWatchModels

final class WatchModelsTests: XCTestCase {
  func testSnapshotExpiryAndVersionFailClosed() {
    let now = Date(timeIntervalSince1970: 100)
    func snapshot(version: Int = 1, expires: Double = 160_000) -> WatchSnapshot {
      WatchSnapshot(version: version, sessionId: UUID().uuidString, updatedAt: 100_000, expiresAt: expires, total: 0, agents: [])
    }
    XCTAssertTrue(snapshot().isFresh(at: now))
    XCTAssertFalse(snapshot(version: 2).isFresh(at: now))
    XCTAssertFalse(snapshot(expires: 100_000).isFresh(at: now))
    XCTAssertFalse(snapshot(expires: 300_000).isFresh(at: now))
  }

  func testDraftRequiresReviewAndCannotResendAnUnconfirmedAttempt() throws {
    var draft = WatchDraft()
    XCTAssertFalse(draft.canSend)
    draft.text = "Use a green background"
    XCTAssertTrue(draft.canSend)
    draft.attempted = true
    XCTAssertFalse(draft.canSend)
    let restored = try JSONDecoder().decode(WatchDraft.self, from: JSONEncoder().encode(draft))
    XCTAssertEqual(restored.text, draft.text)
    XCTAssertEqual(restored.messageId, draft.messageId)
    XCTAssertFalse(restored.canSend)
  }

  func testNoteLimitMatchesUTF16PhoneContract() {
    var draft = WatchDraft()
    draft.text = String(repeating: "🌳", count: 1000)
    XCTAssertTrue(draft.canSend)
    draft.text += "🌳"
    XCTAssertFalse(draft.canSend)
  }

  private func agent(_ id: String, _ status: String) -> WatchAgent {
    WatchAgent(id: id, conversationId: id, title: id, computer: "Mac", project: "App", status: status, latestReply: "")
  }

  func testAttentionOrderingIsStableAndSummaryCountsStatuses() {
    let agents = [agent("a", "working"), agent("b", "ready"), agent("c", "needsInput"),
                  agent("d", "working"), agent("e", "error"), agent("f", "needsInput")]
    let snapshot = WatchSnapshot(version: 1, sessionId: UUID().uuidString, updatedAt: 0, expiresAt: 0, total: 6, agents: agents)
    XCTAssertEqual(snapshot.ordered.map(\.id), ["c", "f", "e", "b", "a", "d"])
    XCTAssertEqual(snapshot.summary, WatchSummary(agents))
    XCTAssertEqual(snapshot.summary.needsInput, 2)
    XCTAssertEqual(snapshot.summary.working, 2)
    XCTAssertFalse(snapshot.summary.isQuiet)
    XCTAssertTrue(WatchSummary([agent("x", "idle")]).isQuiet)
  }

  func testEveryStatusHasADistinctSymbol() {
    let symbols = ["needsInput", "ready", "working", "error", "idle"].map { agent("x", $0).symbol }
    XCTAssertEqual(Set(symbols).count, 5)
  }

  func testAccentAcceptsOnlyAStrictHexColor() {
    XCTAssertEqual(watchAccentComponents("#FF0000")?.red, 1)
    XCTAssertNil(watchAccentComponents("FF0000"))
    XCTAssertNil(watchAccentComponents("#FF00"))
    XCTAssertNil(watchAccentComponents("#GG0000"))
    XCTAssertNil(watchAccentComponents(nil))
  }

  func testSnapshotDecodesApprovalAndAccentButOlderPhonesStillDecode() throws {
    let withNew = """
    {"version":1,"sessionId":"\(UUID().uuidString)","updatedAt":1,"expiresAt":2,"total":1,"accent":"#326B9E",
     "agents":[{"id":"a","conversationId":"c","title":"t","computer":"m","project":"p","status":"needsInput",
     "latestReply":"","approval":{"id":"x","title":"Run command","detail":"npm test"}}]}
    """
    let decoded = try JSONDecoder().decode(WatchSnapshot.self, from: Data(withNew.utf8))
    XCTAssertEqual(decoded.accent, "#326B9E")
    XCTAssertEqual(decoded.agents[0].approval, WatchApproval(id: "x", title: "Run command", detail: "npm test"))
    let old = """
    {"version":1,"sessionId":"\(UUID().uuidString)","updatedAt":1,"expiresAt":2,"total":0,"agents":[]}
    """
    XCTAssertNil(try JSONDecoder().decode(WatchSnapshot.self, from: Data(old.utf8)).accent)
  }

  func testSpokenLineWaitsForANewReplyAndNeverRepeatsTheOldOne() {
    func agent(_ status: String, _ reply: String) -> WatchAgent {
      WatchAgent(id: "a", conversationId: "c", title: "t", computer: "m", project: "p", status: status, latestReply: reply)
    }
    XCTAssertNil(watchSpokenLine(for: agent("working", "new"), baseline: "old"))
    XCTAssertNil(watchSpokenLine(for: agent("idle", "old"), baseline: "old"))
    XCTAssertNil(watchSpokenLine(for: agent("ready", ""), baseline: "old"))
    XCTAssertEqual(watchSpokenLine(for: agent("ready", "Done"), baseline: "old"), "Done")
    XCTAssertEqual(watchSpokenLine(for: agent("needsInput", "old"), baseline: "old"), "Amble needs your input.")
    XCTAssertEqual(watchSpokenLine(for: agent("error", ""), baseline: "old"), "Something went wrong.")
  }

  func testCapabilityReadinessDecodesAndOlderSnapshotsStillWork() throws {
    let json = """
    {"version":1,"sessionId":"\(UUID().uuidString)","updatedAt":1,"expiresAt":2,"total":0,
     "capabilities":{"voiceNotes":{"available":false,"reason":"consent"},
       "approvals":{"available":true},"fullCommand":{"available":true},
       "queuedSend":{"available":true},"liveCalls":{"available":false,"reason":"runtime"}},
     "agents":[]}
    """
    let decoded = try JSONDecoder().decode(WatchSnapshot.self, from: Data(json.utf8))
    XCTAssertEqual(decoded.capabilities?.voiceNotes.reason, "consent")
    XCTAssertEqual(decoded.capabilities?.liveCalls.reason, "runtime")
    XCTAssertEqual(watchCapabilityReason("consent"), "Turn on third-party AI consent in Amble on your iPhone.")
    XCTAssertNil(watchCapabilityReason("unknown"))
    let old = """
    {"version":1,"sessionId":"\(UUID().uuidString)","updatedAt":1,"expiresAt":2,"total":0,"agents":[]}
    """
    XCTAssertNil(try JSONDecoder().decode(WatchSnapshot.self, from: Data(old.utf8)).capabilities)
  }

  func testFailureSummaryNamesWhatEndedAndHowLongItRan() {
    let summary = watchFailureSummary(kind: .recording, duration: 12.4,
                                      code: "WATCH_VOICE_FAILED")
    XCTAssertEqual(summary.kind, .recording)
    XCTAssertEqual(summary.durationText, "12 seconds")
    XCTAssertEqual(summary.detail, "Could not turn that into text. Nothing was sent.")
    XCTAssertTrue(summary.retryable)
    XCTAssertEqual(watchFailureSummary(kind: .recording, duration: 0, code: nil).durationText,
                   "1 second")
    XCTAssertEqual(watchFailureSummary(kind: .call, duration: 61, code: "WATCH_BUSY").detail,
                   "The chat was busy. Nothing was sent.")
  }

  func testAudioInterruptionAndRouteRecoveryAreExplicit() {
    XCTAssertEqual(watchAudioRecovery(for: .interrupted),
                   .stopAndPrompt("Audio was interrupted. Tap to continue."))
    XCTAssertEqual(watchAudioRecovery(for: .interruptionEnded(shouldResume: true)), .none)
    XCTAssertEqual(watchAudioRecovery(for: .interruptionEnded(shouldResume: false)), .stop)
    XCTAssertEqual(watchAudioRecovery(for: .routeLost),
                   .stopAndPrompt("Your audio route changed. Tap to continue."))
    XCTAssertEqual(watchAudioRecovery(for: .routeRestored), .none)
  }

  func testApprovalDecodesTheFullCommandAndTruncation() throws {
    let json = """
    {"version":1,"sessionId":"\(UUID().uuidString)","updatedAt":1,"expiresAt":2,"total":1,
     "agents":[{"id":"a","conversationId":"c","title":"t","computer":"m","project":"p",
       "status":"needsInput","latestReply":"",
       "approval":{"id":"x","title":"Run command","detail":"npm test","command":"npm test -- --runInBand",
         "commandTruncated":true,"commandRedacted":true}}]}
    """
    let decoded = try JSONDecoder().decode(WatchSnapshot.self, from: Data(json.utf8))
    let approval = try XCTUnwrap(decoded.agents[0].approval)
    XCTAssertEqual(approval.command, "npm test -- --runInBand")
    XCTAssertTrue(approval.commandTruncated)
    XCTAssertTrue(approval.commandRedacted)
    // An older phone sends no command and the wrist keeps the bounded card.
    let old = WatchApproval(id: "x", title: "Run command", detail: "npm test")
    XCTAssertNil(old.command)
    XCTAssertFalse(old.commandTruncated)
  }

  func testQueueReplyAndPendingSendDecodeWithDefaults() throws {
    let reply = try JSONDecoder().decode(
      WatchReply.self,
      from: Data(#"{"ok":true,"messageId":"m","queued":{"id":"q","expiresAt":1000}}"#.utf8)
    )
    XCTAssertEqual(reply.queued?.id, "q")
    let old = try JSONDecoder().decode(
      WatchReply.self,
      from: Data(#"{"ok":true,"messageId":"m"}"#.utf8)
    )
    XCTAssertNil(old.queued)
    let agent = try JSONDecoder().decode(
      WatchAgent.self,
      from: Data(#"{"id":"a","conversationId":"c","title":"t","computer":"m","project":"p","status":"idle","latestReply":"","pendingSend":{"id":"q","expiresAt":1000},"queueResult":"sent"}"#.utf8)
    )
    XCTAssertEqual(agent.pendingSend?.id, "q")
    XCTAssertEqual(agent.queueResult, "sent")
  }

  func testCallSummaryAndRingPayloadDecode() throws {
    let reply = try JSONDecoder().decode(
      WatchReply.self,
      from: Data(#"{"ok":true,"call":{"id":"call-1","state":"active"}}"#.utf8)
    )
    XCTAssertEqual(reply.call?.state, "active")
    let info = try JSONDecoder().decode(
      WatchCallInfo.self,
      from: Data(#"{"id":"call-1","title":"Build my app","state":"ringing"}"#.utf8)
    )
    XCTAssertEqual(info.title, "Build my app")
    XCTAssertFalse(info.muted)
    XCTAssertEqual(info.startedAt, 0)
  }

  private func live(_ updatedAt: Double, status: String = "ready", id: String = "a") -> WatchSnapshot {
    let agent = WatchAgent(id: id, conversationId: id, title: id, computer: "Mac", project: "App",
                           status: status, latestReply: "")
    return WatchSnapshot(version: 1, sessionId: UUID().uuidString, updatedAt: updatedAt,
                         expiresAt: updatedAt + 60_000, total: 1, agents: [agent])
  }

  func testAnExpiredSnapshotIsKeptToReadButNotToActOn() {
    let now = Date(timeIntervalSince1970: 1_000_000)
    let old = live(999_000_000 - 3_600_000)
    XCTAssertFalse(old.isFresh(at: now))
    XCTAssertEqual(watchSnapshotDecision(current: nil, incoming: old, now: now), .replace)
    XCTAssertTrue(old.isRetained(at: now))
    XCTAssertFalse(old.isRetained(at: now.addingTimeInterval(24 * 3600)))
  }

  func testOnlyTheEmptySnapshotClearsAndOlderOnesAreIgnored() {
    let now = Date(timeIntervalSince1970: 1_000_000)
    let current = live(1_000_000_000)
    XCTAssertEqual(watchSnapshotDecision(current: current, incoming: live(999_000_000), now: now), .ignore)
    XCTAssertEqual(watchSnapshotDecision(current: current, incoming: live(1_000_001_000), now: now), .replace)
    // From the future beyond clock tolerance.
    XCTAssertEqual(watchSnapshotDecision(current: nil, incoming: live(1_000_060_000), now: now), .ignore)
    // Older than a day.
    XCTAssertEqual(watchSnapshotDecision(current: nil, incoming: live(1_000_000_000 - 90_000_000), now: now), .ignore)
    let retirement = WatchSnapshot(version: 1, sessionId: "00000000-0000-4000-8000-000000000000",
                                   updatedAt: 0, expiresAt: 0, total: 0, agents: [])
    XCTAssertTrue(retirement.isRetirement)
    XCTAssertEqual(watchSnapshotDecision(current: current, incoming: retirement, now: now), .clear)
  }

  func testOnlyANewWaitOnThePersonIsAnnounced() {
    let working = live(1, status: "working")
    let waiting = live(2, status: "needsInput")
    XCTAssertTrue(watchNewlyNeedsInput(previous: working, next: waiting))
    XCTAssertFalse(watchNewlyNeedsInput(previous: waiting, next: waiting))
    XCTAssertFalse(watchNewlyNeedsInput(previous: nil, next: waiting))
  }

  func testDurationsNeverTrapOnValuesThatDoNotFit() {
    XCTAssertNil(watchMilliseconds(.nan))
    XCTAssertNil(watchMilliseconds(.infinity))
    XCTAssertEqual(watchMilliseconds(-5), 0)
    XCTAssertEqual(watchMilliseconds(4.2), 4200)
    XCTAssertEqual(watchMilliseconds(1e30), 1_000_000_000)
    XCTAssertNil(watchDurationText(.nan))
    XCTAssertEqual(watchDurationText(0), "1 second")
    XCTAssertEqual(watchDurationText(59), "59 seconds")
    XCTAssertEqual(watchDurationText(125), "2 minutes")
    XCTAssertNotNil(watchDurationText(1e30))
  }

  func testALateRingIsDroppedAndAnOlderPhoneStillRings() {
    let now = Date(timeIntervalSince1970: 1_000)
    XCTAssertEqual(watchRingRemaining(startedAt: 0, now: now), watchRingLifetime)
    XCTAssertEqual(watchRingRemaining(startedAt: .nan, now: now), watchRingLifetime)
    XCTAssertEqual(watchRingRemaining(startedAt: 990_000, now: now), 20)
    XCTAssertNil(watchRingRemaining(startedAt: 900_000, now: now))
  }

  func testEndedCallAndFailureTitlesSayWhatHappened() {
    XCTAssertEqual(WatchEndedCall(conversation: "c", duration: 12, discardedRecording: false).title,
                   "Call ended after 12 seconds.")
    XCTAssertEqual(WatchEndedCall(conversation: "c", duration: nil, discardedRecording: false).title,
                   "Call ended.")
    XCTAssertEqual(watchFailureSummary(kind: .recording, duration: nil, code: "MIC_DENIED").title,
                   "Recording did not start.")
    XCTAssertEqual(watchFailureSummary(kind: .transcription, duration: 4, code: "WATCH_VOICE_FAILED").detail,
                   "Could not turn that into text. Nothing was sent.")
    XCTAssertEqual(watchFailureSummary(kind: .recording, duration: 3, code: "WATCH_PHONE_UNAVAILABLE").detail,
                   "Your iPhone did not answer. Nothing was sent.")
  }

  func testWristDownKeepsWhatWasSaid() {
    func action(_ state: WatchVoiceState, background: Bool = false, inCall: Bool = false,
                asking: Bool = false) -> WatchVoiceSceneAction {
      watchVoiceSceneAction(state, background: background, inCall: inCall, askingMicrophone: asking)
    }
    XCTAssertEqual(action(.recording(since: Date())), .finish)
    XCTAssertEqual(action(.recording(since: Date()), background: true), .finish)
    XCTAssertEqual(action(.recording(since: Date()), inCall: true), .keep)
    XCTAssertEqual(action(.recording(since: Date()), background: true, inCall: true), .cancel)
    XCTAssertEqual(action(.sending), .keep)
    XCTAssertEqual(action(.sending, background: true), .keep)
    XCTAssertEqual(action(.starting, asking: true), .keep)
    XCTAssertEqual(action(.starting), .cancel)
    XCTAssertEqual(action(.starting, background: true, asking: true), .cancel)
  }

  func testBackgroundPhoneSnapshotsDecodeWithAReason() throws {
    let json = """
    {"version":1,"sessionId":"\(UUID().uuidString)","updatedAt":1,"expiresAt":2,"total":0,
     "phoneActive":false,"agents":[]}
    """
    let older = try JSONDecoder().decode(WatchSnapshot.self, from: Data(json.utf8))
    XCTAssertEqual(older.phoneActive, false)
    XCTAssertFalse(older.allowsActions)
    let away = json.replacingOccurrences(of: "\"phoneActive\":false", with: "\"phoneActive\":false,\"awayActions\":true")
    XCTAssertTrue(try JSONDecoder().decode(WatchSnapshot.self, from: Data(away.utf8)).allowsActions)
    XCTAssertEqual(watchCapabilityReason("phone"), "Open Amble on your iPhone to do this.")
  }

  func testBotsDecodeAndAnOlderPhoneOmitsThem() throws {
    let session = UUID().uuidString
    let older = """
    {"version":1,"sessionId":"\(session)","updatedAt":1,"expiresAt":2,"total":0,"agents":[]}
    """
    XCTAssertNil(try JSONDecoder().decode(WatchSnapshot.self, from: Data(older.utf8)).bots)
    let newer = """
    {"version":1,"sessionId":"\(session)","updatedAt":1,"expiresAt":2,"total":0,"botsTotal":30,"agents":[],
     "bots":[{"id":"a","key":"bot-a","name":"Scout","look":{"kind":"orb","color":1,"colors":["#85ECCE","#23D5A2","#7480F1"]},"state":"needsYou",
              "waiting":1,"computer":"Mac","chat":{"targetId":"t","conversationId":"c"}},
             {"id":"b","key":"bot-b","name":"","look":{"kind":"later","extra":true},"state":"later",
              "waiting":0,"computer":""}]}
    """
    let snapshot = try JSONDecoder().decode(WatchSnapshot.self, from: Data(newer.utf8))
    XCTAssertEqual(snapshot.botsTotal, 30)
    XCTAssertEqual(snapshot.bots?.map(\.stateLabel), ["Needs you", "Idle"])
    XCTAssertEqual(snapshot.bots?.first?.chat?.targetId, "t")
    XCTAssertEqual(snapshot.bots?.last?.initial, "?")
  }

  func testMoreBotsThanTheListHoldsIsRefused() {
    let now = Date(timeIntervalSince1970: 100)
    let bots = (0...watchMaxBots).map {
      WatchBot(id: "\($0)", key: "\($0)", name: "Bot", look: WatchBotLook(kind: "orb", color: 0),
               state: "idle", waiting: 0, computer: "Mac")
    }
    var snapshot = WatchSnapshot(version: 1, sessionId: UUID().uuidString, updatedAt: 100_000,
                                 expiresAt: 160_000, total: 0, agents: [])
    snapshot.bots = bots
    XCTAssertFalse(snapshot.isFresh(at: now))
    snapshot.bots = Array(bots.prefix(watchMaxBots))
    XCTAssertTrue(snapshot.isFresh(at: now))
  }

  func testABotChatOutsideTheAgentListCanStillBeSentTo() {
    var snapshot = WatchSnapshot(version: 1, sessionId: UUID().uuidString, updatedAt: 1, expiresAt: 2,
                                 total: 1, agents: [agent("listed", "idle")])
    snapshot.bots = [WatchBot(id: "b", key: "bot", name: "Scout", look: WatchBotLook(kind: "orb", color: 1),
                              state: "working", waiting: 0, computer: "Mac",
                              chat: WatchBotChat(targetId: "t", conversationId: "c",
                                                 pendingSend: WatchQueuedSend(id: "q", expiresAt: 3)))]
    let chat = snapshot.conversation("c")
    XCTAssertEqual(chat?.id, "t")
    XCTAssertEqual(chat?.status, "working")
    XCTAssertEqual(chat?.pendingSend?.id, "q")
    XCTAssertTrue(snapshot.holds(chat!))
    XCTAssertEqual(snapshot.conversation("listed")?.id, "listed")
    XCTAssertNil(snapshot.conversation("gone"))
  }

  private func ask(_ patch: (inout WatchAsk) -> Void = { _ in }) -> WatchAsk {
    var value = WatchAsk(id: "a", botName: "Scout", kind: "command", title: "Run a command", summary: "Push",
                         computer: "Mac", askedAt: 1, allow: true, deny: true)
    patch(&value)
    return value
  }

  func testACutCommandIsNeverAllowedAndExpiryCounts() {
    XCTAssertTrue(ask().canAllow)
    XCTAssertFalse(ask { $0.commandTruncated = true }.canAllow)
    XCTAssertTrue(ask { $0.expiresAt = 1_000 }.isExpired(at: Date(timeIntervalSince1970: 1)))
    XCTAssertFalse(ask { $0.expiresAt = 2_000 }.isExpired(at: Date(timeIntervalSince1970: 1)))
    XCTAssertNotNil(ask { $0.blocked = "lasting" }.blockedSentence)
  }

  func testOnlyAMatchingConfirmationCountsAsAnswered() {
    let confirmed = WatchReply(ok: true, snapshot: nil, messageId: "m", code: nil, resolved: "allow")
    XCTAssertEqual(watchAskOutcome(reply: confirmed, messageId: "m", decision: "allow"), .allowed)
    XCTAssertEqual(watchAskOutcome(reply: confirmed, messageId: "other", decision: "allow"), .unconfirmed)
    XCTAssertEqual(watchAskOutcome(reply: nil, messageId: "m", decision: "allow"), .unconfirmed)
    let refused = WatchReply(ok: false, snapshot: nil, messageId: nil, code: "WATCH_BUSY")
    XCTAssertNil(watchAskOutcome(reply: refused, messageId: "m", decision: "deny"))
  }

  func testPictureNamesAndCacheLimits() {
    XCTAssertEqual(watchPictureRev("abcdef0123456789"), "abcdef0123456789")
    XCTAssertNil(watchPictureRev("../../etc/passwd"))
    XCTAssertNil(watchPictureRev("ABCDEF0123456789"))
    let files = ["a", "b", "c"].enumerated().map {
      WatchPictureFile(rev: $0.element, bytes: 10, modified: Date(timeIntervalSince1970: Double($0.offset)))
    }
    XCTAssertEqual(watchPicturesToDelete(files, used: ["b", "c"]), ["a"])
    XCTAssertEqual(watchPicturesToDelete(files, used: ["a", "b", "c"], maxFiles: 2), ["a"])
    XCTAssertEqual(watchPicturesToDelete(files, used: ["a", "b", "c"], maxBytes: 10), ["a", "b"])
  }

  func testRoutineRunOutcome() {
    let started = WatchReply(ok: true, snapshot: nil, messageId: "one", code: nil)
    XCTAssertEqual(watchRunOutcome(reply: started, messageId: "one"), .started)
    let running = WatchReply(ok: false, snapshot: nil, messageId: nil, code: "WATCH_ROUTINE_RUNNING")
    XCTAssertNil(watchRunOutcome(reply: running, messageId: "one"))
    XCTAssertEqual(watchRunOutcome(reply: nil, messageId: "one"), .unconfirmed)
    XCTAssertEqual(watchRecovery(running.code), "This routine is still running.")
  }

  func testRingPayloadFromOldAndNewPhones() throws {
    let old = #"{"id":"one","title":"Chat","state":"ringing","startedAt":1}"#
    XCTAssertNil(try JSONDecoder().decode(WatchCallInfo.self, from: Data(old.utf8)).botKey)
    let new = #"{"id":"one","title":"Chat","state":"ringing","startedAt":1,"botKey":"scout"}"#
    XCTAssertEqual(try JSONDecoder().decode(WatchCallInfo.self, from: Data(new.utf8)).botKey, "scout")
  }

  func testCallCaptionKeepsTheNewestWords() {
    XCTAssertEqual(watchCallNewestWords("  one two three  ", limit: 40), "one two three")
    XCTAssertEqual(watchCallNewestWords("one two three four", limit: 12), "...three four")
    XCTAssertEqual(watchCallNewestWords("abcdefghij", limit: 4), "...ghij")
    XCTAssertEqual(watchCallNewestWords("anything", limit: 0), "anything")
  }

  func testCallTranscriptTrimsRepeatsAndKeepsNewestTurns() {
    var turns: [WatchCallTurn] = []
    turns = watchCallTranscript(turns, appending: WatchCallTurn(person: "  hello  "))
    XCTAssertEqual(turns, [WatchCallTurn(person: "hello")])
    turns = watchCallTranscript(turns, appending: WatchCallTurn(person: "hello"))
    XCTAssertEqual(turns.count, 1)
    turns = watchCallTranscript(turns, appending: WatchCallTurn(person: "   "))
    XCTAssertEqual(turns.count, 1)
    turns = watchCallTranscript(turns, appending: WatchCallTurn(agent: "hi there"))
    XCTAssertEqual(turns, [WatchCallTurn(person: "hello"), WatchCallTurn(agent: "hi there")])
    turns = watchCallTranscript(turns, appending: WatchCallTurn(agent: "three"), limit: 2)
    XCTAssertEqual(turns, [WatchCallTurn(agent: "hi there"), WatchCallTurn(agent: "three")])
  }

  func testCallLogOnlyDescribesCallEventsFromMetadata() {
    let started = WatchProblemEvent(at: 1, kind: "call", code: "START")
    XCTAssertEqual(watchCallLogText(started), "Call started")
    let ended = WatchProblemEvent(at: 2, kind: "call", code: "ENDED", durationMs: 12_000)
    XCTAssertEqual(watchCallLogText(ended), "Call ended after 12 seconds")
    let other = WatchProblemEvent(at: 3, kind: "voice", code: "START")
    XCTAssertNil(watchCallLogText(other))
    let idle = WatchProblemEvent(at: 4, kind: "call", code: "ON_OPEN")
    XCTAssertEqual(watchCallLogText(idle), "Call started when Amble opened")
  }
}

final class WatchVoiceMessageTests: XCTestCase {
  private func chunk(_ byte: UInt8) -> Data { Data(repeating: byte, count: 6_400) }

  func testJoinsWaitingChunksInOrderUpToTheLimit() {
    var queue = (1...7).map { chunk(UInt8($0)) }
    let first = watchTakeVoiceMessage(&queue, limit: 32_000)
    XCTAssertEqual(first, (1...5).reduce(into: Data()) { $0.append(chunk(UInt8($1))) })
    XCTAssertEqual(watchTakeVoiceMessage(&queue, limit: 32_000), chunk(6) + chunk(7))
    XCTAssertTrue(queue.isEmpty)
  }

  func testSendsOneChunkAtATimeToAnOlderPhone() {
    var queue = [chunk(1), chunk(2)]
    XCTAssertEqual(watchTakeVoiceMessage(&queue, limit: 6_400), chunk(1))
    XCTAssertEqual(queue, [chunk(2)])
  }
}
