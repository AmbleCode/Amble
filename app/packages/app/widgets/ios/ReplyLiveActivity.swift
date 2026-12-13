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

private func phaseTint(_ phase: String) -> Color {
  switch phase {
  case "waiting": return .orange
  case "done": return .green
  case "failed": return .red
  default: return .primary
  }
}

struct ReplyLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: AmbleReplyAttributes.self) { context in
      HStack(spacing: 12) {
        phaseIcon(context)
          .font(.title3.weight(.semibold))
          .frame(width: 36, height: 36)
          .background(.fill.tertiary, in: RoundedRectangle(cornerRadius: 10))
          .accessibilityHidden(true)
        headline(context)
        Spacer(minLength: 8)
        elapsed(context)
      }
      .padding(.horizontal, 16)
      .padding(.vertical, 14)
      .accessibilityElement(children: .combine)
      .widgetURL(context.attributes.link)
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          phaseIcon(context).font(.title3.weight(.semibold))
        }
        DynamicIslandExpandedRegion(.trailing) {
          elapsed(context).font(.subheadline.weight(.semibold))
        }
        DynamicIslandExpandedRegion(.center) {
          headline(context).frame(maxWidth: .infinity, alignment: .leading)
        }
      } compactLeading: {
        phaseIcon(context).font(.footnote.weight(.semibold))
      } compactTrailing: {
        elapsed(context).font(.caption2.weight(.semibold))
      } minimal: {
        phaseIcon(context).font(.footnote.weight(.semibold))
      }
      .widgetURL(context.attributes.link)
    }
  }

  private func phaseIcon(_ context: ActivityViewContext<AmbleReplyAttributes>) -> some View {
    Image(systemName: symbol(context.state.phase))
      .foregroundStyle(context.isStale ? Color.secondary : phaseTint(context.state.phase))
      .accessibilityLabel(Text(verbatim: label(context)))
  }

  private func headline(_ context: ActivityViewContext<AmbleReplyAttributes>) -> some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(verbatim: context.attributes.title)
        .font(.caption).foregroundStyle(.secondary).lineLimit(1).privacySensitive()
      Text(verbatim: label(context))
        .font(.subheadline.weight(.semibold)).lineLimit(1)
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
        .frame(maxWidth: 52)
    }
  }
}
