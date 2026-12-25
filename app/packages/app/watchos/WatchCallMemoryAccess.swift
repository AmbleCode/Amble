// UNVERIFIED: written without a Mac or Xcode; not compiled, not run on a watch.
//
// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit),
// Shared/WatchVoice/WatchMemoryRelay.swift (`WatchMemoryAccess`) at 984a5f49932350b77a251529fd91bf327e6fd1bb.
// Modified by Amble: the computer's memory scope is asked for over the Watch's own session
// (`watch.call.request`), so this file keeps only the part that decides whether the call may still
// read memory. The reads themselves are not in it.
//
// One person's veto lasts for the whole call, not the lifetime of a socket or grant. A call's memory
// access can be switched off and can never be switched back on.
import Foundation

final class WatchCallMemoryAccess {
  /// The random scope this call asked the computer for.
  let ticket: UUID
  private(set) var off = false
  /// The computer confirmed this scope in its grant, so it must keep confirming it.
  let requiresServer: Bool
  /// The Watch switched memory off and the computer has not yet confirmed it.
  private(set) var pending = false
  var onChange: (() -> Void)?

  init(ticket: UUID, grantedScope: UUID?) {
    self.ticket = ticket
    requiresServer = grantedScope == ticket
  }

  /// A renewed grant. A missing echo on renewal can lose permission, never bypass the computer.
  func renewed(grantedScope: UUID?) {
    if requiresServer && grantedScope != ticket { denied() }
  }

  private func denied() {
    guard !off else { return }
    off = true
    onChange?()
  }

  /// The person turned memory off for this call.
  func disable() {
    guard !off else { return }
    off = true
    pending = requiresServer
    onChange?()
  }

  /// The computer confirmed the scope is off, or answered a read with "gone" (403, 410).
  func confirmOff(_ scope: UUID) {
    guard scope == ticket, !off || pending else { return }
    off = true
    pending = false
    onChange?()
  }

  /// A read the computer refused: the access is gone for the rest of the call.
  func computerRefused(status: Int) {
    if [403, 410].contains(status) { denied() }
  }

  /// Whether a read may be sent at all right now.
  var mayRead: Bool { !off && requiresServer }
}
