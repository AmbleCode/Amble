import SwiftUI

// Quiet, dark, one accent. Layout and structure are wrist-first.
// Every state also carries a symbol and a label, never color alone.

extension Color {
  static let watchAccent = Color(red: 0.42, green: 0.62, blue: 0.98)
  static let watchAttention = Color(red: 0.96, green: 0.65, blue: 0.24)
  static let watchReady = Color(red: 0.30, green: 0.72, blue: 0.47)
  static let watchError = Color(red: 0.93, green: 0.36, blue: 0.36)

  static func watchStatus(_ status: String) -> Color {
    switch status {
    case "needsInput": return .watchAttention
    case "ready": return .watchReady
    case "working": return .watchAccent
    case "error": return .watchError
    default: return .secondary
    }
  }
}

private struct WatchTintKey: EnvironmentKey { static let defaultValue = Color.watchAccent }

extension EnvironmentValues {
  /// The phone's accent when it shared a valid one, else Amble blue.
  var watchTint: Color {
    get { self[WatchTintKey.self] }
    set { self[WatchTintKey.self] = newValue }
  }
}

func watchTintColor(_ hex: String?) -> Color {
  guard let c = watchAccentComponents(hex) else { return .watchAccent }
  return Color(red: c.red, green: c.green, blue: c.blue)
}

struct WatchBackdrop: ViewModifier {
  @Environment(\.watchTint) private var tint
  /// True on the always-on display, where the background stays black.
  @Environment(\.isLuminanceReduced) private var dimmed
  func body(content: Content) -> some View {
    content.containerBackground(for: .navigation) {
      LinearGradient(colors: [dimmed ? .black : tint.opacity(0.18), .black],
                     startPoint: .top, endPoint: .center)
    }
  }
}

extension View {
  func watchBackdrop() -> some View { modifier(WatchBackdrop()) }

  /// Double tap runs the one primary action on watchOS 11+; older watches keep the button.
  @ViewBuilder func doubleTapPrimary(enabled: Bool = true) -> some View {
    if enabled, #available(watchOS 11, *) { handGestureShortcut(.primaryAction) } else { self }
  }
}

struct WatchCard: View {
  var body: some View { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.white.opacity(0.09)) }
}

/// One count in the summary strip: a symbol, a number and a word.
struct WatchCount: View {
  let symbol: String
  let value: Int
  let label: String
  let tint: Color

  var body: some View {
    VStack(spacing: 2) {
      Image(systemName: symbol).foregroundStyle(tint)
      Text("\(value)").font(.headline).monospacedDigit()
      Text(label).font(.system(size: 10)).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.7)
    }
    .frame(maxWidth: .infinity)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("\(value) \(label)")
  }
}
