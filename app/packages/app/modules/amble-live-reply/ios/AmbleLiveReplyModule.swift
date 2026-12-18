// Start, update and end follow LiveTurnActivities.swift in Hermes Conduit (MIT, Copyright (c)
// 2026 kaishi00, github.com/kaishi00/hermes-conduit, commit
// d5fb400cdcf6852d751c7ebe36990ca68271b9a8), without its push tokens. Written for Amble.
import ExpoModulesCore
import Foundation
#if canImport(ActivityKit)
import ActivityKit
#endif

/// A suspended app cannot update the activity, so it says so after this long.
private let staleAfter: TimeInterval = 5 * 60
/// How long a finished reply stays on the Lock Screen.
private let finishedVisible: TimeInterval = 60

public class AmbleLiveReplyModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AmbleLiveReply")

    /// Returns false when the person has Live Activities off or iOS refuses.
    AsyncFunction("start") {
      (title: String, link: URL, staleLabel: String, phase: String, label: String) -> Bool in
      #if canImport(ActivityKit)
      if #available(iOS 16.2, *) {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return false }
        let attributes = AmbleReplyAttributes(
          title: title, startedAt: Date(), link: link, staleLabel: staleLabel)
        let state = AmbleReplyAttributes.ContentState(phase: phase, label: label)
        do {
          _ = try Activity.request(
            attributes: attributes,
            content: ActivityContent(state: state, staleDate: Date() + staleAfter))
          return true
        } catch {
          return false
        }
      }
      #endif
      return false
    }

    AsyncFunction("update") { (phase: String, label: String) async in
      #if canImport(ActivityKit)
      if #available(iOS 16.2, *) {
        let state = AmbleReplyAttributes.ContentState(phase: phase, label: label)
        for activity in Activity<AmbleReplyAttributes>.activities {
          await activity.update(ActivityContent(state: state, staleDate: Date() + staleAfter))
        }
      }
      #endif
    }

    AsyncFunction("end") { (phase: String, label: String) async in
      #if canImport(ActivityKit)
      if #available(iOS 16.2, *) {
        let state = AmbleReplyAttributes.ContentState(phase: phase, label: label)
        for activity in Activity<AmbleReplyAttributes>.activities {
          await activity.end(
            ActivityContent(state: state, staleDate: nil),
            dismissalPolicy: .after(Date() + finishedVisible))
        }
      }
      #endif
    }

    /// Clears what an earlier run of the app left behind.
    AsyncFunction("endAll") { () async in
      #if canImport(ActivityKit)
      if #available(iOS 16.2, *) {
        for activity in Activity<AmbleReplyAttributes>.activities {
          await activity.end(nil, dismissalPolicy: .immediate)
        }
      }
      #endif
    }
  }
}
