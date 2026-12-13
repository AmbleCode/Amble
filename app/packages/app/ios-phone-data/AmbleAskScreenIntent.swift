// "Ask about my screen": a Shortcut takes a screenshot and hands it to Amble, which puts it in an
// unsent chat.
// Includes MIT-licensed work, Copyright (c) 2026 kaishi00. See legal/third-party-notices.txt.
import AppIntents
import UIKit
import UniformTypeIdentifiers

@available(iOS 16.0, *)
struct AmbleAskScreenIntent: AppIntent {
  static var title: LocalizedStringResource = "Ask about my screen"
  static var description = IntentDescription("Start a chat about a screenshot. You send it yourself.")
  static var openAppWhenRun = true

  @Parameter(title: "Screenshot", supportedTypeIdentifiers: ["public.image"])
  var screenshot: IntentFile

  @MainActor
  func perform() async throws -> some IntentResult {
    guard let image = UIImage(data: screenshot.data), let data = image.jpegData(compressionQuality: 0.85)
    else { throw AmbleAskScreenError.notAnImage }
    let caches = try FileManager.default.url(
      for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    let folder = caches.appendingPathComponent("AskScreen", isDirectory: true)
    // Only the newest screenshot is kept.
    try? FileManager.default.removeItem(at: folder)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let name = "\(UUID().uuidString).jpg"
    try data.write(to: folder.appendingPathComponent(name), options: .completeFileProtection)
    let scheme = (Bundle.main.object(forInfoDictionaryKey: "CFBundleURLTypes") as? [[String: Any]])?
      .compactMap { ($0["CFBundleURLSchemes"] as? [String])?.first }.first ?? "amble"
    if let url = URL(string: "\(scheme)://ask-screen?file=\(name)") {
      await UIApplication.shared.open(url)
    }
    return .result()
  }
}

enum AmbleAskScreenError: Error, CustomLocalizedStringResourceConvertible {
  case notAnImage
  var localizedStringResource: LocalizedStringResource { "That is not a picture." }
}
