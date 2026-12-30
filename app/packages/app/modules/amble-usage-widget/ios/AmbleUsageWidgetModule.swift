// Adapted from AppState+UsageWidget.swift in Hermes Conduit (MIT, Copyright (c) 2026 kaishi00,
// github.com/kaishi00/hermes-conduit). Modified by Amble: only reloads the Plan limits timeline.
import ExpoModulesCore
import Foundation
#if canImport(WidgetKit)
import WidgetKit
#endif

public class AmbleUsageWidgetModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AmbleUsageWidget")

    AsyncFunction("reload") { () async in
      #if canImport(WidgetKit)
      WidgetCenter.shared.reloadTimelines(ofKind: "AmblePlanLimits")
      #endif
    }

    AsyncFunction("reloadNeedsYou") { () async in
      #if canImport(WidgetKit)
      WidgetCenter.shared.reloadTimelines(ofKind: "AmbleNeedsYou")
      #endif
    }
  }
}
