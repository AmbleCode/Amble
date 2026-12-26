// swift-tools-version: 5.9
import PackageDescription

// Pure model tests can run without a watch simulator; UI still needs watchOS/Xcode.
let package = Package(
  name: "AmbleWatchModels",
  products: [.library(name: "AmbleWatchModels", targets: ["AmbleWatchModels"])],
  targets: [
    .target(name: "AmbleWatchModels", path: ".", exclude: ["Tests", "AmbleWatchApp.swift", "BotsView.swift", "BotView.swift", "RequestsView.swift", "RequestDetailView.swift", "BotPictures.swift", "QuickAsksView.swift", "RoutineView.swift", "CallView.swift", "WatchAppDelegate.swift", "WatchClient.swift", "WatchTheme.swift", "WatchMarkdownView.swift", "WatchIntents.swift", "WatchOpenIntent.swift", "WatchVoiceRecorder.swift", "WatchSpeaker.swift", "WatchAudioSession.swift", "widgets", "PrivacyInfo.xcprivacy"], sources: ["WatchModels.swift", "WatchGlance.swift", "WatchProblemLog.swift", "WatchJobStarts.swift", "WatchCallMemoryAccess.swift", "WatchMarkdown.swift"]),
    .testTarget(name: "AmbleWatchModelsTests", dependencies: ["AmbleWatchModels"], path: "Tests")
  ]
)
