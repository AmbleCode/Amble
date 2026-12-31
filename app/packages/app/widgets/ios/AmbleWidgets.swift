// The launcher layout (one tap target when small, a row of links when medium) follows
// LauncherWidgets.swift in Hermes Conduit (MIT, Copyright (c) 2026 kaishi00,
// github.com/kaishi00/hermes-conduit, commit d5fb400cdcf6852d751c7ebe36990ca68271b9a8).
// Modified by Amble: static links, so no App Group or shared chat data is needed.
import SwiftUI
import WidgetKit

private let newChatLink = URL(string: "amble:///new")!
private let openLink = URL(string: "amble://")!
private let botsLink = URL(string: "amble:///dots")!

struct LauncherEntry: TimelineEntry {
  let date: Date
}

struct LauncherProvider: TimelineProvider {
  func placeholder(in context: Context) -> LauncherEntry { LauncherEntry(date: Date()) }

  func getSnapshot(in context: Context, completion: @escaping (LauncherEntry) -> Void) {
    completion(LauncherEntry(date: Date()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<LauncherEntry>) -> Void) {
    completion(Timeline(entries: [LauncherEntry(date: Date())], policy: .never))
  }
}

struct LauncherView: View {
  @Environment(\.widgetFamily) private var family

  var body: some View {
    Group {
      if family == .systemSmall {
        // WidgetKit takes no links in the small size.
        VStack(alignment: .leading, spacing: 8) {
          Image(systemName: "square.and.pencil")
            .font(.title2.weight(.semibold))
            .widgetAccentable()
            .accessibilityHidden(true)
          Spacer(minLength: 0)
          Text(verbatim: "Amble").font(.caption).foregroundStyle(.secondary)
          Text(verbatim: WidgetStrings.newChat)
            .font(.headline).lineLimit(2).minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .widgetURL(newChatLink)
        .accessibilityElement(children: .combine)
      } else {
        VStack(alignment: .leading, spacing: 12) {
          Text(verbatim: "Amble").font(.headline)
          HStack(spacing: 8) {
            Link(destination: newChatLink) {
              action("square.and.pencil", WidgetStrings.newChat, primary: true)
            }
            Link(destination: openLink) { action("bubble.left.and.bubble.right", WidgetStrings.open) }
            Link(destination: botsLink) { action("sparkles", WidgetStrings.bots) }
          }
        }
      }
    }
    .containerBackground(.background, for: .widget)
  }

  private func action(_ symbol: String, _ title: String, primary: Bool = false) -> some View {
    VStack(spacing: 6) {
      Image(systemName: symbol)
        .font(.title3.weight(.medium))
        .widgetAccentable(primary)
        .accessibilityHidden(true)
      Text(verbatim: title)
        .font(.caption.weight(primary ? .semibold : .medium))
        .multilineTextAlignment(.center)
        .lineLimit(2)
        .minimumScaleFactor(0.8)
    }
    .padding(.horizontal, 4)
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background {
      if primary {
        RoundedRectangle(cornerRadius: 12, style: .continuous).fill(.fill.secondary)
      } else {
        RoundedRectangle(cornerRadius: 12, style: .continuous).fill(.fill.tertiary)
      }
    }
  }
}

struct LauncherWidget: Widget {
  var body: some WidgetConfiguration {
    let configuration = StaticConfiguration(kind: "AmbleLauncher", provider: LauncherProvider()) {
      _ in
      LauncherView()
    }
    .configurationDisplayName("Amble")
    .description(WidgetStrings.description)
    .supportedFamilies([.systemSmall, .systemMedium])
    // It only opens screens on the iPhone, so CarPlay's widget gallery should not offer it first.
    if #available(iOS 26.0, *) {
      return configuration.disfavoredLocations([.carPlay], for: [.systemSmall])
    } else {
      return configuration
    }
  }
}

@main
struct AmbleWidgets: WidgetBundle {
  var body: some Widget {
    LauncherWidget()
    NeedsYouWidget()
    PlanLimitsWidget()
    ReplyLiveActivity()
  }
}
