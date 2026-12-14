import XCTest
@testable import AmbleWatchModels

final class WatchGlanceTests: XCTestCase {
  private let now = Date(timeIntervalSince1970: 1_800_000_000)
  private var nowMs: Double { now.timeIntervalSince1970 * 1000 }

  private func glance(needsInput: Int = 0, ready: Int = 0, working: Int = 0, attention: Int = 0,
                      at: Double? = nil) -> WatchGlance {
    WatchGlance(needsInput: needsInput, ready: ready, working: working, attention: attention,
                updatedAt: at ?? nowMs)
  }

  private func store() -> (WatchGlanceStore, String) {
    let name = "amble-watch-glance-\(UUID().uuidString)"
    return (WatchGlanceStore(defaults: UserDefaults(suiteName: name)!), name)
  }

  func testAppGroupComesFromTheAppOrItsWidget() {
    XCTAssertEqual(WatchGlanceStore.appGroup(for: "net.lyrestudio.lyre.watchkitapp"),
                   "group.net.lyrestudio.lyre.watchkitapp")
    XCTAssertEqual(WatchGlanceStore.appGroup(for: "net.lyrestudio.lyre.watchkitapp.widgets"),
                   "group.net.lyrestudio.lyre.watchkitapp")
    XCTAssertNil(WatchGlanceStore.appGroup(for: "net.lyrestudio.lyre"))
  }

  func testCountsAreShownOnlyWhileCurrent() {
    XCTAssertTrue(glance(ready: 1).isCurrent(at: now))
    XCTAssertTrue(glance(ready: 1, at: nowMs - 29 * 60 * 1000).isCurrent(at: now))
    XCTAssertFalse(glance(ready: 1, at: nowMs - 30 * 60 * 1000).isCurrent(at: now))
    XCTAssertFalse(glance(ready: 1, at: nowMs + 60_000).isCurrent(at: now))
    XCTAssertFalse(glance(at: 0).isCurrent(at: now))
    XCTAssertFalse(glance(ready: -1).isCurrent(at: now))
    XCTAssertFalse(glance(ready: 20_000).isCurrent(at: now))
    XCTAssertFalse(glance(at: .nan).isCurrent(at: now))
  }

  func testHeadlinePutsWhatNeedsThePersonFirst() {
    XCTAssertEqual(glance(needsInput: 1, ready: 3, working: 2, attention: 1).headline?.words, "needs you")
    XCTAssertEqual(glance(needsInput: 2).headline?.count, 2)
    XCTAssertEqual(glance(ready: 3, attention: 1).headline?.words, "to check")
    XCTAssertEqual(glance(ready: 3, working: 2).headline?.words, "ready")
    XCTAssertNil(glance().headline)
    XCTAssertEqual(glance(needsInput: 2, ready: 1, working: 4).summary, "2 need you · 1 ready")
    XCTAssertEqual(glance().summary, "Nothing waiting")
  }

  func testDecodeAcceptsOnlyTheCountsShape() {
    let json = #"{"needsInput":1,"ready":0,"working":2,"attention":0,"updatedAt":1800000000000}"#
    XCTAssertEqual(WatchGlance.decode(json)?.working, 2)
    XCTAssertNil(WatchGlance.decode(#"{"needsInput":1}"#))
    XCTAssertNil(WatchGlance.decode("not json"))
  }

  func testStoreKeepsTheNewestAndAsksForARedrawOnlyWhenNeeded() {
    let (store, name) = store()
    defer { UserDefaults.standard.removePersistentDomain(forName: name) }
    XCTAssertTrue(store.write(glance(ready: 1)))
    XCTAssertEqual(store.read(at: now)?.ready, 1)
    // Same counts moments later: no redraw.
    XCTAssertFalse(store.write(glance(ready: 1, at: nowMs + 1000)))
    // Same counts after five minutes: redraw so the face does not expire while confirmed.
    XCTAssertTrue(store.write(glance(ready: 1, at: nowMs + 5 * 60 * 1000)))
    // An older reading never replaces a newer one.
    XCTAssertFalse(store.write(glance(ready: 9, at: nowMs)))
    XCTAssertEqual(store.read(at: now.addingTimeInterval(301))?.ready, 1)
    // The phone's cleared value removes the counts.
    XCTAssertTrue(store.write(glance(at: 0)))
    XCTAssertNil(store.read(at: now))
    XCTAssertFalse(store.clear())
  }

  func testGlanceFromASnapshotCarriesCountsOnly() throws {
    let agent = WatchAgent(id: "a", conversationId: "c", title: "Secret title", computer: "Mac",
                           project: "Private", status: "needsInput", latestReply: "reply")
    let snapshot = WatchSnapshot(version: 1, sessionId: UUID().uuidString, updatedAt: nowMs,
                                 expiresAt: nowMs + 60_000, total: 1, agents: [agent])
    let value = WatchGlance(snapshot)
    XCTAssertEqual(value.needsInput, 1)
    let text = String(decoding: try JSONEncoder().encode(value), as: UTF8.self)
    for content in ["Secret title", "Mac", "Private", "reply"] {
      XCTAssertFalse(text.contains(content))
    }
  }

  func testWithBotsTheFaceCountsBotsThatNeedThePerson() {
    var value = glance(needsInput: 4, ready: 2)
    value.botsNeedYou = 1
    XCTAssertEqual(value.headline?.count, 1)
    XCTAssertEqual(value.summary, "1 Bot needs you")
    value.botsNeedYou = 0
    XCTAssertNil(value.headline)
    XCTAssertEqual(value.summary, "Nothing waiting")
    value.botsNeedYou = -1
    XCTAssertFalse(value.isValid)
  }

  func testTheBotIsShownOnlyWhileItsCountHoldsAndIsClearedWithTheCounts() {
    let (store, name) = store()
    defer { UserDefaults.standard.removePersistentDomain(forName: name) }
    var value = glance(needsInput: 1)
    value.botsNeedYou = 2
    XCTAssertTrue(store.write(value))
    let face = WatchGlanceFace(name: "Scout", count: 2)
    XCTAssertTrue(store.writeFace(face))
    XCTAssertFalse(store.writeFace(face))
    XCTAssertEqual(store.face(for: value), face)
    XCTAssertEqual(face.rest, "1 more waiting")
    var changed = value
    changed.botsNeedYou = 3
    XCTAssertNil(store.face(for: changed))
    XCTAssertTrue(store.clear())
    XCTAssertNil(store.face(for: value))
  }
}
