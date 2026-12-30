// A Focus filter that holds Bot calls, adapted from HermesFocusFilter.swift in Hermes Conduit
// (MIT, Copyright (c) 2026 Hermes Conduit, github.com/kaishi00/hermes-conduit). Modified by Amble:
// only holds calls (no Focus name is shared with a computer) and keeps one flag in the app's own
// defaults, which the incoming call push and the in-app ring both read.
//
// No title or description may name Apple or a device (App Store Connect rejects it).

import AppIntents
import Foundation

private let holdCallsKey = "amble.focus.holdCalls"

@available(iOS 16.0, *)
struct AmbleFocusFilter: SetFocusFilterIntent {
  static let title: LocalizedStringResource = "Hold Bot calls"
  static let description: IntentDescription? = IntentDescription(
    "Bots do not ring while this Focus is on.")

  // The default is what runs as the Focus turns off, so it must hold nothing.
  @Parameter(title: "Hold Bot calls", default: false)
  var holdCalls: Bool

  var displayRepresentation: DisplayRepresentation {
    let held: LocalizedStringResource = "Hold Bot calls"
    let allowed: LocalizedStringResource = "Allow Bot calls"
    return DisplayRepresentation(title: holdCalls ? held : allowed)
  }

  func perform() async throws -> some IntentResult {
    UserDefaults.standard.set(holdCalls, forKey: holdCallsKey)
    return .result()
  }
}

/// iOS does not always tell an app that was not running that a Focus ended, so the stored flag is
/// read again from the system when the app opens and before a held call. Found by name from
/// AmbleFocusWatch.m and the call module.
@objc(AmbleFocusHold)
final class AmbleFocusHold: NSObject {
  @objc(refresh:) static func refresh(_ done: @escaping () -> Void) {
    guard #available(iOS 16.0, *) else { return done() }
    Task {
      let holds = (try? await AmbleFocusFilter.current)?.holdCalls ?? false
      UserDefaults.standard.set(holds, forKey: holdCallsKey)
      done()
    }
  }
}
