// "Needs you" on the Home Screen, adapted from NeedsYouWidget.swift and
// NeedsYouWidgetSnapshot.swift in Hermes Conduit (MIT, Copyright (c) 2026 Hermes Conduit,
// github.com/kaishi00/hermes-conduit). Modified by Amble: reads the counts the app writes into the
// shared App Group, shows failed chats in place of workstreams and opens Activity.
import SwiftUI
import WidgetKit

struct NeedsYouSnapshot: Codable {
  static let lifetime: TimeInterval = 15 * 60
  static let limit = 99

  let schemaVersion: Int
  let approvals: Int
  let questions: Int
  let failed: Int
  let updatedAtMs: Double

  var total: Int { approvals + questions + failed }
  var fetchedAt: Date { Date(timeIntervalSince1970: updatedAtMs / 1000) }
  var expiresAt: Date { fetchedAt.addingTimeInterval(Self.lifetime) }
  var isCapped: Bool { [approvals, questions, failed].contains { $0 >= Self.limit } }

  func countText(_ value: Int, capped: Bool) -> String {
    capped ? "\(value)+" : "\(value)"
  }

  static func read(at date: Date) -> NeedsYouSnapshot? {
    guard let group = PlanLimitsStore.appGroup(for: Bundle.main.bundleIdentifier),
          let root = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group),
          let data = try? Data(contentsOf: root.appendingPathComponent("needs-you-widget.json")),
          data.count <= 1024,
          let snapshot = try? JSONDecoder().decode(NeedsYouSnapshot.self, from: data),
          snapshot.schemaVersion == 1,
          date < snapshot.expiresAt
    else { return nil }
    return snapshot
  }
}

struct NeedsYouEntry: TimelineEntry {
  let date: Date
  let snapshot: NeedsYouSnapshot?
}

struct NeedsYouProvider: TimelineProvider {
  func placeholder(in context: Context) -> NeedsYouEntry {
    NeedsYouEntry(date: Date(), snapshot: nil)
  }

  func getSnapshot(in context: Context, completion: @escaping (NeedsYouEntry) -> Void) {
    let now = Date()
    completion(NeedsYouEntry(date: now, snapshot: NeedsYouSnapshot.read(at: now)))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<NeedsYouEntry>) -> Void) {
    let now = Date()
    let entry = NeedsYouEntry(date: now, snapshot: NeedsYouSnapshot.read(at: now))
    if let expires = entry.snapshot?.expiresAt {
      // Hide the last value even when WidgetKit delays its next read.
      let expired = NeedsYouEntry(date: expires, snapshot: nil)
      completion(Timeline(entries: [entry, expired], policy: .after(expires)))
    } else {
      completion(Timeline(
        entries: [entry], policy: .after(now.addingTimeInterval(NeedsYouSnapshot.lifetime))))
    }
  }
}

private struct NeedsYouWidgetView: View {
  let entry: NeedsYouEntry

  @Environment(\.widgetFamily) private var family
  @Environment(\.dynamicTypeSize) private var dynamicTypeSize

  var body: some View {
    VStack(alignment: .leading, spacing: 7) {
      Label(WidgetStrings.needsYou, systemImage: "bell.badge")
        .font(.headline)
        .lineLimit(2)
      Spacer(minLength: 0)
      if let snapshot = entry.snapshot {
        VStack(alignment: .leading, spacing: 5) {
          if family == .systemMedium, !dynamicTypeSize.isAccessibilitySize {
            HStack {
              count(snapshot, snapshot.approvals, "checkmark.shield", WidgetStrings.needsYouApprovals)
              count(snapshot, snapshot.questions, "questionmark.circle", WidgetStrings.needsYouQuestions)
              count(snapshot, snapshot.failed, "exclamationmark.triangle", WidgetStrings.needsYouFailed)
            }
          } else {
            Text(verbatim: snapshot.countText(snapshot.total, capped: snapshot.isCapped))
              .font(.title.bold().monospacedDigit())
          }
          Text(snapshot.fetchedAt, style: .relative)
            .font(.caption)
            .foregroundStyle(.secondary)
        }
        .privacySensitive()
      } else {
        Text(verbatim: WidgetStrings.needsYouOpen)
          .font(.footnote)
          .foregroundStyle(.secondary)
          .lineLimit(2)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    .containerBackground(.background, for: .widget)
    .widgetURL(URL(string: "amble:///activity")!)
  }

  private func count(
    _ snapshot: NeedsYouSnapshot, _ value: Int, _ symbol: String, _ title: String
  ) -> some View {
    let text = snapshot.countText(value, capped: value >= NeedsYouSnapshot.limit)
    return VStack(alignment: .leading, spacing: 3) {
      Label(text, systemImage: symbol)
        .font(.subheadline.bold().monospacedDigit())
      Text(verbatim: title)
        .font(.caption2)
        .foregroundStyle(.secondary)
        .lineLimit(1)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(verbatim: title))
    .accessibilityValue(Text(verbatim: text))
  }
}

struct NeedsYouWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "AmbleNeedsYou", provider: NeedsYouProvider()) { entry in
      NeedsYouWidgetView(entry: entry)
    }
    .configurationDisplayName(WidgetStrings.needsYou)
    .description(WidgetStrings.needsYouDescription)
    .supportedFamilies([.systemSmall, .systemMedium])
  }
}
