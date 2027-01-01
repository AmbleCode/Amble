import UIKit

/// A Bot's ball as the phone shows it, drawn into a file so the car uses it wherever it would
/// use a Pet picture: the grid, list rows and the voice screen.
@MainActor
enum CarPlayBallPicture {
  private static let side: CGFloat = 450

  /// The snapshot with every Bot that has no picture given its ball.
  static func filling(_ snapshot: AmbleCarPlaySnapshot) -> AmbleCarPlaySnapshot {
    var filled = snapshot
    filled.bots = snapshot.bots.map { bot in
      var bot = bot
      if bot.picture == nil { bot.picture = file(for: bot.colors) }
      return bot
    }
    if filled.voice.activePicture == nil {
      filled.voice.activePicture = file(for: filled.voice.activeColors)
    }
    return filled
  }

  /// The file:// URL of the ball in these colours, written once. Nil without colours.
  private static func file(for colors: [String]?) -> String? {
    guard let colors, colors.count >= 2,
      let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
    else { return nil }
    let name = "amble-carplay-ball-" + colors.map { $0.dropFirst().lowercased() }.joined(separator: "-")
    let url = caches.appendingPathComponent(name + ".png")
    if FileManager.default.fileExists(atPath: url.path) { return url.absoluteString }
    guard let data = draw(colors.compactMap(color)).pngData(),
      (try? data.write(to: url, options: [.atomic, .noFileProtection])) != nil
    else { return nil }
    return url.absoluteString
  }

  private static func color(_ hex: String) -> UIColor? {
    guard let value = Int(hex.dropFirst(), radix: 16) else { return nil }
    return CarPlayVoiceArtwork.OrbPalette.rgb(value)
  }

  /// A sphere lit from the top left, falling off through the stops, with a highlight.
  private static func draw(_ stops: [UIColor]) -> UIImage {
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    format.opaque = false
    let size = CGSize(width: side, height: side)
    return UIGraphicsImageRenderer(size: size, format: format).image { renderer in
      let context = renderer.cgContext
      let space = CGColorSpaceCreateDeviceRGB()
      let center = CGPoint(x: side / 2, y: side / 2)
      context.addEllipse(in: CGRect(origin: .zero, size: size))
      context.clip()
      if let body = CGGradient(colorsSpace: space, colors: stops.map(\.cgColor) as CFArray, locations: nil) {
        context.drawRadialGradient(
          body, startCenter: CGPoint(x: side * 0.36, y: side * 0.32), startRadius: 0,
          endCenter: center, endRadius: side * 0.54, options: [.drawsAfterEndLocation])
      }
      let highlight = CGPoint(x: side * 0.34, y: side * 0.26)
      if let shine = CGGradient(
        colorsSpace: space,
        colors: [UIColor.white.withAlphaComponent(0.55).cgColor, UIColor.white.withAlphaComponent(0).cgColor] as CFArray,
        locations: [0, 1])
      {
        context.drawRadialGradient(
          shine, startCenter: highlight, startRadius: 0,
          endCenter: highlight, endRadius: side * 0.22, options: [])
      }
    }
  }
}
