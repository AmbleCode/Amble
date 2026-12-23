// UNVERIFIED: written without a Mac or Xcode; not compiled, not run.
//
// Test cases adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit-notifier,
// tests/test_watch_memory.py (hermes-conduit: a grant may lose access, never gain it back).
import XCTest
@testable import AmbleWatchModels

final class WatchCallMemoryAccessTests: XCTestCase {
  func testOnlyAGrantThatEchoesTheScopeMayRead() {
    let ticket = UUID()
    XCTAssertTrue(WatchCallMemoryAccess(ticket: ticket, grantedScope: ticket).mayRead)
    XCTAssertFalse(WatchCallMemoryAccess(ticket: ticket, grantedScope: nil).mayRead)
    XCTAssertFalse(WatchCallMemoryAccess(ticket: ticket, grantedScope: UUID()).mayRead)
  }

  func testOffNeverComesBack() {
    let ticket = UUID()
    let access = WatchCallMemoryAccess(ticket: ticket, grantedScope: ticket)
    var changes = 0
    access.onChange = { changes += 1 }
    access.disable()
    access.disable()
    XCTAssertEqual(changes, 1)
    XCTAssertTrue(access.off)
    XCTAssertTrue(access.pending, "the computer has not confirmed it yet")
    access.renewed(grantedScope: ticket)
    XCTAssertFalse(access.mayRead)
    access.confirmOff(ticket)
    XCTAssertFalse(access.pending)
    XCTAssertTrue(access.off)
  }

  func testARenewalThatLosesTheScopeLosesMemory() {
    let ticket = UUID()
    let access = WatchCallMemoryAccess(ticket: ticket, grantedScope: ticket)
    access.renewed(grantedScope: nil)
    XCTAssertTrue(access.off)
    XCTAssertFalse(access.mayRead)
  }

  func testTheComputerRefusingARead() {
    let ticket = UUID()
    let access = WatchCallMemoryAccess(ticket: ticket, grantedScope: ticket)
    access.computerRefused(status: 500)
    XCTAssertTrue(access.mayRead, "a server error is not a veto")
    access.computerRefused(status: 403)
    XCTAssertFalse(access.mayRead)
  }

  func testAnotherScopeCannotConfirmOff() {
    let ticket = UUID()
    let access = WatchCallMemoryAccess(ticket: ticket, grantedScope: ticket)
    access.confirmOff(UUID())
    XCTAssertFalse(access.off)
  }
}
