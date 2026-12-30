import XCTest
@testable import AmbleWatchModels

final class WatchProblemLogTests: XCTestCase {
  private func temporaryFile() -> URL {
    FileManager.default.temporaryDirectory
      .appendingPathComponent("amble-watch-log-\(UUID().uuidString).jsonl")
  }

  func testRejectsContentShapedAndUnknownFields() {
    let content = #"{"at":1,"kind":"voice","text":"my note"}"#
    let unknownKind = #"{"at":1,"kind":"chat"}"#
    let freeCode = #"{"at":1,"kind":"voice","code":"it broke"}"#
    XCTAssertThrowsError(try JSONDecoder().decode(WatchProblemEvent.self, from: Data(content.utf8)))
    XCTAssertThrowsError(try JSONDecoder().decode(WatchProblemEvent.self,
                                               from: Data(unknownKind.utf8)))
    XCTAssertThrowsError(try JSONDecoder().decode(WatchProblemEvent.self,
                                               from: Data(freeCode.utf8)))
    let allowed = #"{"at":1,"kind":"voice","code":"VOICE_FAILED","durationMs":4000}"#
    XCTAssertNoThrow(try JSONDecoder().decode(WatchProblemEvent.self, from: Data(allowed.utf8)))
  }

  /// Tests run where `Int` is 64 bits, so assert the type: a millisecond timestamp in an `Int`
  /// trapped at launch on arm64_32 watches.
  func testRecordsMillisecondTimestampsBeyondThirtyTwoBits() throws {
    let file = temporaryFile()
    defer { try? FileManager.default.removeItem(at: file) }
    let log = WatchProblemLog(fileURL: file)
    log.record("link", code: "REACHABLE", at: Date(timeIntervalSince1970: 1_800_000_000))
    let batch = try XCTUnwrap(log.nextBatch())
    let event = try JSONDecoder().decode(WatchProblemEvent.self, from: Data(batch.text.utf8))
    XCTAssertTrue(type(of: event.at) == Int64.self)
    XCTAssertEqual(event.at, 1_800_000_000_000)
  }

  func testBatchesStayUntilAcknowledged() throws {
    let file = temporaryFile()
    defer { try? FileManager.default.removeItem(at: file) }
    let log = WatchProblemLog(fileURL: file)
    log.record("link", code: "REACHABLE", at: Date(timeIntervalSince1970: 1))
    log.record("voice", code: "START", at: Date(timeIntervalSince1970: 2))
    let batch = try XCTUnwrap(log.nextBatch())
    XCTAssertEqual(batch.text.split(separator: "\n").count, 2)
    XCTAssertEqual(log.count, 2)
    log.acknowledge(batch.id)
    XCTAssertEqual(log.count, 0)
    XCTAssertNil(log.nextBatch())
  }

  func testRequeueKeepsTheBatchAfterAFailedTransfer() throws {
    let file = temporaryFile()
    defer { try? FileManager.default.removeItem(at: file) }
    let log = WatchProblemLog(fileURL: file)
    log.record("send", code: "ATTEMPT")
    let batch = try XCTUnwrap(log.nextBatch())
    log.requeue(batch.id)
    XCTAssertEqual(log.count, 1)
    let again = try XCTUnwrap(log.nextBatch())
    XCTAssertEqual(again.text, batch.text)
  }

  func testKeepsTheNewestEventsUnderTheByteCap() {
    let file = temporaryFile()
    defer { try? FileManager.default.removeItem(at: file) }
    let log = WatchProblemLog(fileURL: file, maxBytes: 400, maxEvents: 10)
    for index in 0..<50 {
      log.record("snapshot", count: index)
    }
    XCTAssertLessThanOrEqual(log.count, 10)
    let batch = try? XCTUnwrap(log.nextBatch(maxBytes: 400))
    XCTAssertLessThanOrEqual(batch?.text.utf8.count ?? 0, 400)
  }

  func testClearRemovesEverything() {
    let file = temporaryFile()
    defer { try? FileManager.default.removeItem(at: file) }
    let log = WatchProblemLog(fileURL: file)
    log.record("background", code: "ENABLED")
    XCTAssertEqual(log.count, 1)
    log.clear()
    XCTAssertEqual(log.count, 0)
    XCTAssertNil(log.nextBatch())
  }

  func testClearingOneKindLeavesOthers() {
    let file = temporaryFile()
    defer { try? FileManager.default.removeItem(at: file) }
    let log = WatchProblemLog(fileURL: file)
    log.record("call", code: "START")
    log.record("voice", code: "START")
    log.clear(kind: "call")
    XCTAssertEqual(log.recent(limit: 10).map(\.kind), ["voice"])
  }

  func testCallHistoryOutlivesDeliveryToThePhoneAndIsBounded() throws {
    let problemFile = temporaryFile()
    let callFile = temporaryFile()
    defer {
      try? FileManager.default.removeItem(at: problemFile)
      try? FileManager.default.removeItem(at: callFile)
    }
    let problems = WatchProblemLog(fileURL: problemFile)
    let calls = WatchProblemLog.callHistory(fileURL: callFile)
    for _ in 0...WatchProblemLog.maxCallEvents { calls.record("call", code: "START") }
    problems.record("call", code: "START")
    let batch = try XCTUnwrap(problems.nextBatch())
    problems.acknowledge(batch.id)
    XCTAssertTrue(problems.recent(limit: 10).isEmpty)
    XCTAssertEqual(calls.count, WatchProblemLog.maxCallEvents)
  }

  func testALineOnItsWayIsNeverPutInASecondBatch() throws {
    let file = temporaryFile()
    defer { try? FileManager.default.removeItem(at: file) }
    let log = WatchProblemLog(fileURL: file)
    log.record("link", code: "REACHABLE")
    let first = try XCTUnwrap(log.nextBatch())
    XCTAssertNil(log.nextBatch())
    log.record("voice", code: "START")
    let second = try XCTUnwrap(log.nextBatch())
    XCTAssertFalse(second.text.contains("REACHABLE"))
    // Transfers can finish in either order.
    log.acknowledge(second.id)
    XCTAssertEqual(log.count, 1)
    log.acknowledge(first.id)
    XCTAssertEqual(log.count, 0)
  }

  func testAcknowledgingAfterTrimmingDropsOnlyWhatWasSent() throws {
    let file = temporaryFile()
    defer { try? FileManager.default.removeItem(at: file) }
    let log = WatchProblemLog(fileURL: file, maxEvents: 3)
    log.record("snapshot", count: 1)
    log.record("snapshot", count: 2)
    let batch = try XCTUnwrap(log.nextBatch())
    log.record("snapshot", count: 3)
    log.record("snapshot", count: 4)
    log.acknowledge(batch.id)
    XCTAssertEqual(log.recent(limit: 10).compactMap(\.count), [4, 3])
  }

  func testSendsNowOnlyOnceEnoughIsWaiting() throws {
    let file = temporaryFile()
    defer { try? FileManager.default.removeItem(at: file) }
    let log = WatchProblemLog(fileURL: file)
    for index in 0..<(WatchProblemLog.sendNowCount - 1) { log.record("snapshot", count: index) }
    XCTAssertFalse(log.shouldSendNow)
    log.record("snapshot", count: 99)
    XCTAssertTrue(log.shouldSendNow)
    _ = try XCTUnwrap(log.nextBatch())
    XCTAssertFalse(log.shouldSendNow)
  }

  func testRecentEventsAreNewestFirstAndSurviveARestart() {
    let file = temporaryFile()
    defer { try? FileManager.default.removeItem(at: file) }
    let log = WatchProblemLog(fileURL: file)
    log.record("link", code: "REACHABLE", at: Date(timeIntervalSince1970: 1))
    log.record("voice", code: "STOP", durationMs: 4000, at: Date(timeIntervalSince1970: 2))
    let restored = WatchProblemLog(fileURL: file)
    XCTAssertEqual(restored.recent(limit: 1).map(\.summary), ["voice STOP 4000 ms"])
    XCTAssertEqual(restored.recent(limit: 5).count, 2)
  }

  func testATimeThatIsNotANumberRecordsNothing() {
    let file = temporaryFile()
    defer { try? FileManager.default.removeItem(at: file) }
    let log = WatchProblemLog(fileURL: file)
    log.record("link", at: Date(timeIntervalSince1970: .nan))
    log.record("link", at: Date(timeIntervalSince1970: .infinity))
    XCTAssertEqual(log.count, 0)
  }
}
