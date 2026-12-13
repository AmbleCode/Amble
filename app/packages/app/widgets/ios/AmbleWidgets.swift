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
        action("square.and.pencil", WidgetStrings.newChat)
          .widgetURL(newChatLink)
      } else {
        VStack(alignment: .leading, spacing: 12) {
          Text(verbatim: "Amble").font(.headline)
          HStack(spacing: 8) {
            Link(destination: newChatLink) { action("square.and.pencil", WidgetStrings.newChat) }
            Link(destination: openLink) { action("bubble.left.and.bubble.right", WidgetStrings.open) }
            Link(destination: botsLink) { action("sparkles", WidgetStrings.bots) }
          }
        }
      }
    }
    .containerBackground(.background, for: .widget)
  }

  private func action(_ symbol: String, _ title: String) -> some View {
    VStack(spacing: 6) {
      Image(systemName: symbol).font(.title3)
      Text(verbatim: title).font(.caption).lineLimit(1).minimumScaleFactor(0.8)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(.fill.tertiary, in: RoundedRectangle(cornerRadius: 12))
  }
}

struct LauncherWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "AmbleLauncher", provider: LauncherProvider()) { _ in
      LauncherView()
    }
    .configurationDisplayName("Amble")
    .description(WidgetStrings.description)
    .supportedFamilies([.systemSmall, .systemMedium])
  }
}

@main
struct AmbleWidgets: WidgetBundle {
  var body: some Widget {
    LauncherWidget()
    ReplyLiveActivity()
  }
}
