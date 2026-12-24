// UNVERIFIED: written without a Mac or Xcode; not compiled, not run.
//
// Test cases adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit,
// Shared/WatchVoice/WatchJobStarts.swift behavior (hermes-conduit: start receipts and spoken retry).
import XCTest
@testable import AmbleWatchModels

final class WatchJobStartsTests: XCTestCase {
  func testRetryWordsAreWholeCommandsOnly() {
    // hermes-conduit: "retry that" is a retry; "retry the test tomorrow" is not.
    for phrase in ["retry", "Retry that.", "please try again", "Could you run it again please", "give it another go", "nochmal", "もう一度"] {
      XCTAssertTrue(WatchJobStarts.retryWords(phrase), phrase)
    }
    for phrase in ["retry the test tomorrow", "try the other branch", "run the tests", "again and again later"] {
      XCTAssertFalse(WatchJobStarts.retryWords(phrase), phrase)
    }
  }

  func testATimeoutIsAnUnconfirmedStartNotAReceipt() {
    var starts = WatchJobStarts()
    let request = starts.begin(grant: "g", spoken: "build the thing", words: "build the thing")
    XCTAssertTrue(starts.finish(request, .timedOut))
    XCTAssertTrue(starts.unconfirmed)
    XCTAssertEqual(starts.reserved, 1)
    XCTAssertEqual(starts.accepted, 0)
  }

  func testARefusalOrAnUnsentRequestRulesOutASideEffect() {
    var starts = WatchJobStarts()
    let refused = starts.begin(grant: "g", spoken: nil, words: "a")
    XCTAssertFalse(starts.finish(refused, .refused(code: "WATCH_CALL_DENIED")))
    let unsent = starts.begin(grant: "g", spoken: nil, words: "b")
    XCTAssertFalse(starts.finish(unsent, .unavailable(sent: false)))
    XCTAssertFalse(starts.unconfirmed)
    let sent = starts.begin(grant: "g", spoken: nil, words: "c")
    XCTAssertTrue(starts.finish(sent, .unavailable(sent: true)))
  }

  func testOnlyTheLatestUnresolvedRequestOnTheSameGrantCanBeRetried() {
    var starts = WatchJobStarts()
    let request = starts.begin(grant: "g1", spoken: "ship it", words: "ship it")
    starts.finish(request, .timedOut)
    XCTAssertNil(starts.retry(grant: "g2"), "a renewed grant is a different replay boundary")
    let retry = starts.retry(grant: "g1")
    XCTAssertEqual(retry?.rid, request.rid)
    XCTAssertEqual(retry?.retry, true)
    XCTAssertNil(starts.retry(grant: "g1"), "the retry is already pending")
    XCTAssertFalse(starts.finish(retry!, .accepted))
    XCTAssertFalse(starts.unconfirmed)
    XCTAssertEqual(starts.accepted, 1)
  }

  func testTheCheckLooksAtWhatThePersonSaid() {
    var starts = WatchJobStarts()
    XCTAssertFalse(starts.needsCheck("anything"), "nothing is outstanding")
    let request = starts.begin(grant: "g", spoken: "Build my app!", words: "[marked] build my app")
    starts.finish(request, .timedOut)
    XCTAssertTrue(starts.needsCheck(nil))
    XCTAssertTrue(starts.needsCheck("retry that"))
    XCTAssertTrue(starts.needsCheck("build my app"))
    XCTAssertFalse(starts.needsCheck("something else entirely"))
  }
}
