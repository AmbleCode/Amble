// Plan limits on the Home Screen, adapted from UsageWidget.swift in Hermes Conduit (MIT,
// Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit). Modified by Amble: reads the
// snapshot Settings > Usage writes into the shared App Group instead of calling a local server,
// shows Amble's provider/account labels, and links back to the host's Usage settings.
import SwiftUI
import WidgetKit

struct PlanLimitsSnapshot: Codable {
  let schemaVersion: Int
  let updatedAtMs: Double
  let serverId: String
  let hostLabel: String?
  let link: String
  let providers: [PlanLimitsProvider]
}

struct PlanLimitsProvider: Codable, Identifiable {
  let id: String
  let title: String
  let account: String?
  let planLabel: String?
  let windows: [PlanLimitsWindow]
}

struct PlanLimitsWindow: Codable, Identifiable {
  let id: String
  let label: String
  let usedPct: Double
  let resetsAtMs: Double?

  var fraction: Double { min(max(usedPct / 100, 0), 1) }
  var resetsAt: Date? {
    resetsAtMs.map { Date(timeIntervalSince1970: $0 / 1000) }
  }
}

enum PlanLimitsStore {
  static let kind = "AmblePlanLimits"
  static let fileName = "plan-limits-widget.json"
  static let refresh: TimeInterval = 15 * 60

  /// `group.<app bundle id>` from the extension's `.<something>.widgets` bundle id.
  static func appGroup(for bundleIdentifier: String?) -> String? {
    guard var base = bundleIdentifier else { return nil }
    if base.hasSuffix(".widgets") { base = String(base.dropLast(".widgets".count)) }
    return "group.\(base)"
  }

  static func fileURL(
    fileManager: FileManager = .default,
    bundle: Bundle = .main
  ) -> URL? {
    guard let group = appGroup(for: bundle.bundleIdentifier),
          fileManager.containerURL(forSecurityApplicationGroupIdentifier: group) != nil
    else { return nil }
    return fileManager.containerURL(forSecurityApplicationGroupIdentifier: group)?
      .appendingPathComponent(fileName)
  }

  static func read(
    fileManager: FileManager = .default,
    bundle: Bundle = .main
  ) -> PlanLimitsSnapshot? {
    guard let url = fileURL(fileManager: fileManager, bundle: bundle),
          let data = try? Data(contentsOf: url),
          let snapshot = try? JSONDecoder().decode(PlanLimitsSnapshot.self, from: data),
          snapshot.schemaVersion == 1
    else { return nil }
    return snapshot
  }
}

struct PlanLimitsEntry: TimelineEntry {
  let date: Date
  let snapshot: PlanLimitsSnapshot?
}

struct PlanLimitsTimelineProvider: TimelineProvider {
  func placeholder(in context: Context) -> PlanLimitsEntry {
    PlanLimitsEntry(date: Date(), snapshot: nil)
  }

  func getSnapshot(in context: Context, completion: @escaping (PlanLimitsEntry) -> Void) {
    completion(PlanLimitsEntry(date: Date(), snapshot: PlanLimitsStore.read()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<PlanLimitsEntry>) -> Void) {
    let now = Date()
    let snapshot = PlanLimitsStore.read()
    let resets = (snapshot?.providers ?? [])
      .flatMap(\.windows)
      .compactMap(\.resetsAt)
      .filter { $0 > now }
      .sorted()
    let dates = [now] + resets
    let nextRefresh = min(
      now.addingTimeInterval(PlanLimitsStore.refresh),
      resets.first ?? now.addingTimeInterval(PlanLimitsStore.refresh)
    )
    let entries = dates.map { PlanLimitsEntry(date: $0, snapshot: snapshot) }
    completion(Timeline(entries: entries, policy: .after(nextRefresh)))
  }
}

struct PlanLimitsWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: PlanLimitsStore.kind, provider: PlanLimitsTimelineProvider()) { entry in
      PlanLimitsWidgetView(entry: entry)
    }
    .configurationDisplayName(WidgetStrings.planLimits)
    .description(WidgetStrings.planLimitsDescription)
    .supportedFamilies([.systemSmall, .systemMedium])
  }
}

private struct PlanLimitsWidgetView: View {
  let entry: PlanLimitsEntry

  @Environment(\.widgetFamily) private var family

  private var liveProviders: [PlanLimitsProvider] {
    (entry.snapshot?.providers ?? []).compactMap { provider in
      let windows = provider.windows.filter { window in
        guard let resetsAt = window.resetsAt else { return true }
        return resetsAt > entry.date
      }
      guard !windows.isEmpty else { return nil }
      return PlanLimitsProvider(
        id: provider.id,
        title: provider.title,
        account: provider.account,
        planLabel: provider.planLabel,
        windows: windows
      )
    }
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      header
      if let snapshot = entry.snapshot {
        if liveProviders.isEmpty {
          Text(verbatim: WidgetStrings.planLimitsEmpty)
            .font(.footnote)
            .foregroundStyle(.secondary)
            .lineLimit(3)
        } else if family == .systemSmall {
          providerColumn(liveProviders[0], windowCount: 2)
        } else if liveProviders.count == 1 {
          wideProvider(liveProviders[0])
        } else {
          HStack(alignment: .top, spacing: 14) {
            ForEach(liveProviders.prefix(2)) { provider in
              providerColumn(provider, windowCount: 2)
            }
          }
        }
        Spacer(minLength: 0)
        Text(verbatim: snapshot.hostLabel ?? snapshot.serverId)
          .font(.caption2)
          .foregroundStyle(.tertiary)
          .lineLimit(1)
      } else {
        Text(verbatim: WidgetStrings.planLimitsOpen)
          .font(.footnote)
          .foregroundStyle(.secondary)
          .lineLimit(3)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .containerBackground(.background, for: .widget)
    .widgetURL(URL(string: entry.snapshot?.link ?? "") ?? URL(string: "amble://")!)
  }

  private var header: some View {
    HStack(spacing: 6) {
      Image(systemName: "gauge.with.dots.needle.50percent")
        .font(.caption.weight(.semibold))
        .foregroundStyle(.tint)
        .accessibilityHidden(true)
      Text(verbatim: WidgetStrings.planLimits)
        .font(.caption.weight(.semibold))
        .foregroundStyle(.tint)
        .lineLimit(1)
      Spacer(minLength: 0)
    }
    .accessibilityAddTraits(.isHeader)
  }

  private func providerTitle(_ provider: PlanLimitsProvider) -> some View {
    VStack(alignment: .leading, spacing: 1) {
      Text(verbatim: provider.account.map { "\(provider.title) · \($0)" } ?? provider.title)
        .font(.caption.weight(.semibold))
        .lineLimit(1)
      if let plan = provider.planLabel, !plan.isEmpty {
        Text(verbatim: plan)
          .font(.caption2)
          .foregroundStyle(.secondary)
          .lineLimit(1)
      }
    }
  }

  /// A provider's name, then its windows one under another.
  private func providerColumn(_ provider: PlanLimitsProvider, windowCount: Int) -> some View {
    VStack(alignment: .leading, spacing: 5) {
      providerTitle(provider)
      ForEach(provider.windows.prefix(windowCount)) { window in
        windowView(window)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  /// One provider on a medium widget: its windows side by side.
  private func wideProvider(_ provider: PlanLimitsProvider) -> some View {
    VStack(alignment: .leading, spacing: 5) {
      providerTitle(provider)
      HStack(alignment: .top, spacing: 14) {
        ForEach(provider.windows.prefix(3)) { window in
          windowView(window)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
      }
    }
  }

  private func windowView(_ window: PlanLimitsWindow) -> some View {
    VStack(alignment: .leading, spacing: 2) {
      HStack(spacing: 4) {
        Text(verbatim: window.label)
          .lineLimit(1)
        Spacer(minLength: 4)
        Text(verbatim: String(format: WidgetStrings.planLimitsUsed, Int(window.usedPct.rounded())))
          .monospacedDigit()
          .foregroundStyle(.secondary)
          .lineLimit(1)
      }
      .font(.caption2)
      ProgressView(value: window.fraction)
        .tint(window.fraction >= 1 ? .red : (window.fraction >= 0.8 ? .orange : .accentColor))
      if let resetsAt = window.resetsAt, resetsAt > entry.date {
        HStack(spacing: 3) {
          Text(verbatim: WidgetStrings.planLimitsResetsIn)
          Text(resetsAt, style: .relative)
        }
        .font(.caption2)
        .foregroundStyle(.secondary)
        .lineLimit(1)
      }
    }
    .accessibilityElement(children: .combine)
  }
}
