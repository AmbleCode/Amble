// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit):
// the attributes and content state split of HermesTurnAttributes (Shared/Widgets/
// HermesTurnActivity.swift, commit d5fb400cdcf6852d751c7ebe36990ca68271b9a8). Modified by Amble:
// local updates only, and the app sends already translated words.
//
// The app and the widget extension each compile this file; ActivityKit matches them by name.
#if os(iOS) && canImport(ActivityKit)
import ActivityKit
import Foundation

@available(iOS 16.2, *)
struct AmbleReplyAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    /// working, waiting, done or failed.
    var phase: String
    var label: String
  }

  var title: String
  var startedAt: Date
  /// Opens the chat.
  var link: URL
  /// Shown once the phone has not updated the activity for a while.
  var staleLabel: String
}
#endif
