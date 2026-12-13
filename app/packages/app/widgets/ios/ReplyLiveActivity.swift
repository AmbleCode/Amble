// The Lock Screen row and Dynamic Island regions are a reduced form of HermesTurnLiveActivity.swift
// in Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit, commit
// d5fb400cdcf6852d751c7ebe36990ca68271b9a8). Modified by Amble: no artwork, tools or context meter.
import ActivityKit
import SwiftUI
import WidgetKit

private func symbol(_ phase: String) -> String {
  switch phase {
  case "waiting": return "hand.raised.fill"
  case "done": return "checkmark.circle.fill"
  case "failed": return "exclamationmark.triangle.fill"
  default: return "ellipsis.bubble.fill"
  }
}

private func isRunning(_ phase: String) -> Bool { phase == "working" || phase == "waiting" }

struct ReplyLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: AmbleReplyAttributes.self) { context in
      HStack(spacing: 12) {
        Image(systemName: symbol(context.state.phase)).font(.title2)
        VStack(alignment: .leading, spacing: 2) {
          Text(verbatim: context.attributes.title).font(.headline).lineLimit(1)
          Text(verbatim: label(context)).font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
        }
        Spacer(minLength: 8)
        elapsed(context)
      }
      .padding()
      .widgetURL(context.attributes.link)
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Image(systemName: symbol(context.state.phase)).font(.title2)
        }
        DynamicIslandExpandedRegion(.trailing) { elapsed(context) }
        DynamicIslandExpandedRegion(.bottom) {
          VStack(spacing: 2) {
            Text(verbatim: context.attributes.title).font(.headline).lineLimit(1)
            Text(verbatim: label(context)).font(.subheadline).foregroundStyle(.secondary)
          }
        }
      } compactLeading: {
        Image(systemName: symbol(context.state.phase))
      } compactTrailing: {
        elapsed(context)
      } minimal: {
        Image(systemName: symbol(context.state.phase))
      }
      .widgetURL(context.attributes.link)
    }
  }

  private func label(_ context: ActivityViewContext<AmbleReplyAttributes>) -> String {
    context.isStale && isRunning(context.state.phase)
      ? context.attributes.staleLabel : context.state.label
  }

  /// Counts up on its own; hidden once the reply ended or the state is old.
  @ViewBuilder
  private func elapsed(_ context: ActivityViewContext<AmbleReplyAttributes>) -> some View {
    if isRunning(context.state.phase) && !context.isStale {
      Text(context.attributes.startedAt, style: .timer)
        .monospacedDigit()
        .multilineTextAlignment(.trailing)
        .frame(maxWidth: 56)
    }
  }
}
