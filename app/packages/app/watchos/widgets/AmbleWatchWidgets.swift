import SwiftUI
import WidgetKit

// A watch face complication and an Action button / Control Center control. Both only open Amble.
// The complication may show counts the watch app saved in the shared app group. It never holds a
// title, reply, project or computer name, and counts are hidden once they are old.
@main
struct AmbleWatchWidgets: WidgetBundle {
  @WidgetBundleBuilder var body: some Widget {
    AmbleComplication()
    if #available(watchOS 26.0, *) { AmbleControl() }
  }
}

struct AmbleEntry: TimelineEntry {
  let date: Date
  var glance: WatchGlance? = nil
}

struct AmbleProvider: TimelineProvider {
  func placeholder(in context: Context) -> AmbleEntry { AmbleEntry(date: .now) }

  func getSnapshot(in context: Context, completion: @escaping (AmbleEntry) -> Void) {
    completion(AmbleEntry(date: .now, glance: WatchGlanceStore.shared()?.read()))
  }

  /// The current counts, then plain Amble from the moment they are too old. The watch app asks
  /// for a new timeline when it saves newer counts.
  func getTimeline(in context: Context, completion: @escaping (Timeline<AmbleEntry>) -> Void) {
    let now = Date()
    let glance = WatchGlanceStore.shared()?.read(at: now)
    var entries = [AmbleEntry(date: now, glance: glance)]
    if let glance { entries.append(AmbleEntry(date: glance.expiresAt)) }
    completion(Timeline(entries: entries, policy: .never))
  }
}

struct AmbleComplication: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "amble.watch.open", provider: AmbleProvider()) { entry in
      AmbleComplicationView(glance: entry.glance)
        .widgetURL(URL(string: "amble-watch://agents"))
        .containerBackground(.fill.tertiary, for: .widget)
    }
    .configurationDisplayName("Amble agents")
    .description("Opens Amble to see which agents need you.")
    .supportedFamilies([.accessoryCircular, .accessoryCorner, .accessoryRectangular, .accessoryInline])
  }
}

struct AmbleComplicationView: View {
  @Environment(\.widgetFamily) private var family
  let glance: WatchGlance?

  private static let symbol = "bubble.left.and.text.bubble.right"

  var body: some View {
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
