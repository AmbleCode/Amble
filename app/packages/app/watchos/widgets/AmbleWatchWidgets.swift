import SwiftUI
import WidgetKit
import UIKit

// A watch face complication and an Action button / Control Center control. Both only open Amble.
// The complication may show counts the watch app saved in the shared app group. It never holds a
// title, reply, project or computer name, and counts are hidden once they are old. When the
// person turns it on, it also shows the name and picture of a Bot that needs them.
// One small number on the face, or the app's mark when there is nothing to say, follows the
// complications of CodeIsland (MIT, Copyright (c) 2026 wxtsky) and T3 Code Watch (MIT,
// T3 Code Watch Contributors); no code is copied from them.
@main
struct AmbleWatchWidgets: WidgetBundle {
  @WidgetBundleBuilder var body: some Widget {
    AmbleComplication()
    AmbleTalkComplication()
    if #available(watchOS 26.0, *) {
      AmbleControl()
      AmbleTalkControl()
    }
  }
}

struct AmbleEntry: TimelineEntry {
  let date: Date
  var glance: WatchGlance? = nil
  var face: WatchGlanceFace? = nil
}

struct AmbleProvider: TimelineProvider {
  func placeholder(in context: Context) -> AmbleEntry { AmbleEntry(date: .now) }

  func getSnapshot(in context: Context, completion: @escaping (AmbleEntry) -> Void) {
    completion(entry(at: .now))
  }

  private func entry(at date: Date) -> AmbleEntry {
    let store = WatchGlanceStore.shared()
    let glance = store?.read(at: date)
    return AmbleEntry(date: date, glance: glance, face: glance.flatMap { store?.face(for: $0) })
  }

  /// The current counts, then plain Amble from the moment they are too old. The watch app asks
  /// for a new timeline when it saves newer counts.
  func getTimeline(in context: Context, completion: @escaping (Timeline<AmbleEntry>) -> Void) {
    let now = Date()
    let first = entry(at: now)
    var entries = [first]
    if let glance = first.glance { entries.append(AmbleEntry(date: glance.expiresAt)) }
    completion(Timeline(entries: entries, policy: .never))
  }
}

struct AmbleComplication: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "amble.watch.open", provider: AmbleProvider()) { entry in
      AmbleComplicationView(glance: entry.glance, face: entry.face)
        .widgetURL(URL(string: "amble-watch://agents"))
        .containerBackground(.fill.tertiary, for: .widget)
    }
    .configurationDisplayName("Amble")
    .description("Opens Amble to see what needs you.")
    .supportedFamilies([.accessoryCircular, .accessoryCorner, .accessoryRectangular, .accessoryInline])
  }
}

struct AmbleComplicationView: View {
  @Environment(\.widgetFamily) private var family
  let glance: WatchGlance?
  var face: WatchGlanceFace? = nil

  private static let symbol = "bubble.left.and.text.bubble.right"

  var body: some View {
    if let face {
      botFace(face)
    } else {
      counts
    }
  }

  @ViewBuilder private func picture(_ face: WatchGlanceFace) -> some View {
    if let data = face.image, let image = UIImage(data: data) {
      if #available(watchOS 11.0, *) {
        // Tinted watch faces would otherwise turn the picture into a flat shape.
        Image(uiImage: image).resizable().widgetAccentedRenderingMode(.fullColor).scaledToFit()
      } else {
        Image(uiImage: image).resizable().scaledToFit()
      }
    } else {
      Image(systemName: "exclamationmark.bubble.fill").resizable().scaledToFit().padding(4)
    }
  }

  /// The opt-in face: which Bot needs the person. Still no reply, request or project.
  @ViewBuilder private func botFace(_ face: WatchGlanceFace) -> some View {
    switch family {
    case .accessoryRectangular:
      HStack(spacing: 6) {
        picture(face).frame(width: 30, height: 30)
        VStack(alignment: .leading, spacing: 0) {
          Text("\(face.name) needs you").font(.headline).lineLimit(1)
          Text("Amble · \(face.rest)").font(.caption).lineLimit(1)
        }
        Spacer(minLength: 0)
      }
      .privacySensitive()
    case .accessoryInline:
      Text("\(face.name) needs you").privacySensitive()
    case .accessoryCorner:
      picture(face)
        .widgetLabel { Text("\(face.name) needs you") }
        .privacySensitive()
    default:
      ZStack(alignment: .bottomTrailing) {
        AccessoryWidgetBackground()
        picture(face).padding(4).clipShape(Circle())
        Image(systemName: "exclamationmark.circle.fill").font(.caption2)
      }
      .privacySensitive()
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(Text("Amble: \(face.name) needs you"))
    }
  }

  @ViewBuilder private var counts: some View {
    switch family {
    case .accessoryCorner:
      Image(systemName: glance?.headline?.symbol ?? Self.symbol)
        .widgetLabel { Text(glance?.summary ?? "Amble") }
        .privacySensitive(glance != nil)
    case .accessoryRectangular:
      HStack(spacing: 6) {
        Image(systemName: glance?.headline?.symbol ?? Self.symbol).font(.title3)
        VStack(alignment: .leading, spacing: 0) {
          Text("Amble").font(.headline)
          Text(glance?.summary ?? "Check agents").font(.caption).privacySensitive(glance != nil)
        }
        Spacer(minLength: 0)
      }
    case .accessoryInline:
      Label(glance.map { "Amble: \($0.summary)" } ?? "Check Amble agents",
            systemImage: glance?.headline?.symbol ?? Self.symbol)
    default:
      circular
    }
  }

  private var circular: some View {
    ZStack {
      AccessoryWidgetBackground()
      if let headline = glance?.headline {
        VStack(spacing: 0) {
          Image(systemName: headline.symbol).font(.caption)
          Text("\(headline.count)").font(.headline).monospacedDigit().privacySensitive()
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text("Amble: \(headline.count) \(headline.words)"))
      } else {
        Image(systemName: Self.symbol).font(.title3)
          .accessibilityLabel(Text("Amble agents"))
      }
    }
  }
}

@available(watchOS 26.0, *)
struct AmbleControl: ControlWidget {
  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: "amble.watch.open.control") {
      ControlWidgetButton(action: OpenAmbleIntent()) {
        Label("Amble agents", systemImage: "bubble.left.and.text.bubble.right")
      }
    }
    .displayName("Amble agents")
    .description("Opens Amble to see which agents need you.")
  }
}

/// A watch face complication that opens Amble into a call.
struct AmbleTalkComplication: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "amble.watch.talk", provider: AmbleTalkProvider()) { _ in
      AmbleTalkComplicationView()
        .widgetURL(URL(string: "amble-watch://talk"))
        .containerBackground(.fill.tertiary, for: .widget)
    }
    .configurationDisplayName("Talk to Amble")
    .description("Starts a call with your assistant in Amble.")
    .supportedFamilies([.accessoryCircular, .accessoryCorner, .accessoryRectangular, .accessoryInline])
  }
}

struct AmbleTalkEntry: TimelineEntry {
  let date: Date
}

/// Nothing on it changes: one entry, never reloaded.
struct AmbleTalkProvider: TimelineProvider {
  func placeholder(in context: Context) -> AmbleTalkEntry { AmbleTalkEntry(date: .now) }

  func getSnapshot(in context: Context, completion: @escaping (AmbleTalkEntry) -> Void) {
    completion(AmbleTalkEntry(date: .now))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<AmbleTalkEntry>) -> Void) {
    completion(Timeline(entries: [AmbleTalkEntry(date: .now)], policy: .never))
  }
}

struct AmbleTalkComplicationView: View {
  @Environment(\.widgetFamily) private var family

  var body: some View {
    switch family {
    case .accessoryCorner:
      Image(systemName: "waveform")
        .font(.title2.weight(.semibold))
        .widgetLabel { Text("Talk to Amble") }
    case .accessoryRectangular:
      HStack(spacing: 6) {
        Image(systemName: "waveform")
          .font(.title3.weight(.semibold))
        VStack(alignment: .leading, spacing: 0) {
          Text("Amble").font(.headline)
          Text("Talk to your agent").font(.caption)
        }
        Spacer(minLength: 0)
      }
    case .accessoryInline:
      Label("Talk to Amble", systemImage: "waveform")
    default:
      ZStack {
        AccessoryWidgetBackground()
        Image(systemName: "waveform")
          .font(.title3.weight(.semibold))
      }
      .accessibilityLabel(Text("Talk to Amble"))
    }
  }
}

/// Control for the Action button, Control Center and the Smart Stack that starts a call.
@available(watchOS 26.0, *)
struct AmbleTalkControl: ControlWidget {
  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: "amble.watch.talk.control") {
      ControlWidgetButton(action: OpenAmbleTalkIntent()) {
        Label("Talk to Amble", systemImage: "waveform")
      }
    }
    .displayName("Talk to Amble")
    .description("Starts a call with your assistant in Amble.")
  }
}
