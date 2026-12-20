import SwiftUI
import UIKit

// The Bots home: one row per Bot with its face, name and state, a card for what waits on the
// person, and a way to the agent list. Order comes from the iPhone, waiting Bots first.

/// Where a row on the watch leads.
enum WatchRoute: Hashable {
  case bot(String)
  case requests
  case request(String)
  case agents
}

extension Color {
  static func watchBotState(_ state: String) -> Color {
    switch state {
    case "needsYou": return .watchAttention
    case "attention": return .watchError
    case "ready": return .watchReady
    case "working": return .watchAccent
    default: return .secondary
    }
  }
}

/// The ball look: the same eight palettes the iPhone draws, chosen by the number it sends.
private let watchOrbPalettes: [(bright: UInt32, mid: UInt32, deep: UInt32)] = [
  (0xA8F5E3, 0x17D6A8, 0x5A66E8), (0xCBD5FF, 0x7EA6FF, 0x3F4BC7),
  (0xBDE8FF, 0x4DA9FF, 0x2E56C9), (0xB5FFF4, 0x12D5D0, 0x1973B8),
  (0xFFF0A1, 0xFFB13D, 0xD96B1F), (0xFFC6D3, 0xFF6A86, 0x9E2F6E),
  (0xE6CBFF, 0xB97AFF, 0x5A46D4), (0xD9F99D, 0x47D98A, 0x0E8B74),
]

private func watchRGB(_ value: UInt32) -> Color {
  Color(red: Double((value >> 16) & 0xFF) / 255, green: Double((value >> 8) & 0xFF) / 255,
        blue: Double(value & 0xFF) / 255)
}

private func watchHexColor(_ hex: String) -> Color? {
  let body = hex.hasPrefix("#") ? String(hex.dropFirst()) : hex
  guard body.count == 6, let value = UInt32(body, radix: 16) else { return nil }
  return watchRGB(value)
}

/// A Bot's face. Never a blank: a missing picture shows its ball, or the Bot's initial.
struct WatchBotFace: View {
  let look: WatchBotLook
  let initial: String
  let state: String
  let size: CGFloat

  var body: some View {
    face
      .frame(width: size, height: size)
      .saturation(state == "offline" ? 0 : 1)
      .opacity(state == "offline" ? 0.5 : 1)
      .accessibilityHidden(true)
  }

  @ViewBuilder private var face: some View {
    if let rev = watchPictureRev(look.rev), let image = BotPictures.image(rev) {
      Image(uiImage: image).resizable().interpolation(.high).scaledToFit()
    } else if look.kind == "orb" || look.color != nil {
      let palette = watchOrbPalettes[abs(look.color ?? 0) % watchOrbPalettes.count]
      let stops = (look.colors ?? []).compactMap { watchHexColor($0) }
      let fills = stops.count >= 2
        ? stops
        : [watchRGB(palette.bright), watchRGB(palette.mid), watchRGB(palette.deep)]
      ZStack(alignment: .topLeading) {
        Circle().fill(
          LinearGradient(colors: fills, startPoint: .topLeading, endPoint: .bottomTrailing)
        )
        Ellipse()
          .fill(Color.white.opacity(0.28))
          .frame(width: size * 0.34, height: size * 0.24)
          .offset(x: size * 0.2, y: size * 0.14)
      }
      .overlay {
        if state == "needsYou" || state == "working" || state == "attention" {
          Circle().strokeBorder(Color.watchBotState(state), lineWidth: max(2, size / 16))
        }
      }
    } else {
      Circle().fill(Color.white.opacity(0.16))
        .overlay { Text(initial).font(.system(size: size * 0.5, weight: .semibold)) }
    }
  }
}

extension WatchBotFace {
  init(bot: WatchBot, size: CGFloat) {
    self.init(look: bot.look, initial: bot.initial, state: bot.state, size: size)
  }
}

/// A state as a shape, a color and words.
struct WatchBotStateLabel: View {
  let bot: WatchBot

  var body: some View {
    Label(bot.stateLabel, systemImage: bot.symbol)
      .font(.caption)
      .labelStyle(.titleAndIcon)
      .foregroundStyle(Color.watchBotState(bot.state))
  }
}

private struct WatchBotRow: View {
  let bot: WatchBot
  @ScaledMetric private var faceSize: CGFloat = 36

  var body: some View {
    HStack(spacing: 8) {
      WatchBotFace(bot: bot, size: faceSize)
      VStack(alignment: .leading, spacing: 2) {
        Text(bot.name).font(.headline).lineLimit(2)
        WatchBotStateLabel(bot: bot)
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("\(bot.name), \(bot.stateLabel)")
    .accessibilityAddTraits(.isButton)
  }
}

/// Shown at the top when anything waits on the person.
private struct WatchRequestsCard: View {
  let waiting: [WatchBot]
  let count: Int
  @ScaledMetric private var faceSize: CGFloat = 28

  var body: some View {
    HStack(spacing: 8) {
      HStack(spacing: -faceSize / 3) {
        ForEach(waiting.prefix(2)) { WatchBotFace(bot: $0, size: faceSize) }
      }
      VStack(alignment: .leading, spacing: 2) {
        Text(count == 1 ? "1 request" : "\(count) requests")
          .font(.headline).foregroundStyle(Color.watchAttention)
        Text("Needs you").font(.caption2).foregroundStyle(.secondary)
      }
    }
    .accessibilityElement(children: .combine)
  }
}

/// The rows of the Bots home, inside the home list.
struct BotRows: View {
  let bots: [WatchBot]
  let total: Int
  let agentCount: Int
  /// Requests in the inbox, when the iPhone sends one.
  var requestCount: Int? = nil

  private var waiting: [WatchBot] { bots.filter { $0.state == "needsYou" } }

  var body: some View {
    let count = requestCount ?? waiting.reduce(0) { $0 + max($1.waiting, 1) }
    if count > 0 {
      NavigationLink(value: WatchRoute.requests) {
        WatchRequestsCard(waiting: waiting, count: count)
      }
      .listRowBackground(WatchCard())
    }
    if bots.isEmpty {
      VStack(spacing: 6) {
        WatchBotFace(look: WatchBotLook(kind: "orb", color: 2), initial: "B",
                     state: "idle", size: 56)
        Text("No Bots yet").font(.headline)
        Text("Make one in Amble on your iPhone, then refresh.")
          .font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
      }
      .frame(maxWidth: .infinity)
      .listRowBackground(Color.clear)
    }
    ForEach(bots) { bot in
      NavigationLink(value: WatchRoute.bot(bot.key)) { WatchBotRow(bot: bot) }
    }
    if total > bots.count {
      Text("\(total - bots.count) more on iPhone.").font(.footnote).foregroundStyle(.secondary)
    }
    if agentCount > 0 {
      NavigationLink(value: WatchRoute.agents) { Label("Other agents", systemImage: "person.2.fill") }
    }
  }
}
