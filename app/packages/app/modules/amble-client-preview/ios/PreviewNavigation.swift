import Foundation

/// Only an ordinary foreground developer switch may retain an ungranted, loaded document.
/// A later background/recovery suspension invalidates that choice until fresh authorization.
struct PreviewDocumentRetention {
  private var suspended = false
  private var retained = false
  mutating func suspend(allow: Bool, ready: Bool, grantedAccess: Bool) {
    retained = allow && !grantedAccess && (suspended ? retained : ready)
    suspended = true
  }
  mutating func resume() -> Bool {
    let result = suspended && retained
    suspended = false; retained = false
    return result
  }
}

/// `app` is the live preview; `agent` leaves for the standard running agent in the app.
enum PreviewDestination: String {
  case app
  case agent
}

/// Presentation never changes the immutable workspace-tools grant.
enum PreviewNavigation {
  /// Width of the reserved Agent-return band, in points. Matches the Android dp value.
  static let edgeBand: Double = 28

  /// A developer swipe may only begin inside the reserved edge band, so an app's own carousel,
  /// pager or horizontal scroller keeps interior drags.
  static func beginsInEdgeBand(x: Double, width: Double) -> Bool {
    guard x.isFinite, width.isFinite, width > 0, x >= 0 else { return false }
    return x >= width - edgeBand && x <= width
  }

  /// Origin and current lifecycle are checked again when the recognizer ends.
  static func swipeDestination(
    from: PreviewDestination, x: Double, chrome: Bool, dx: Double, dy: Double,
    width: Double, workspaceTools: Bool, expanded: Bool, ready: Bool,
    active: Bool, cancelled: Bool
  ) -> PreviewDestination? {
    guard active, !cancelled, x.isFinite, x >= 0, x <= width,
      chrome || beginsInEdgeBand(x: x, width: width) else { return nil }
    if expanded && (from != .app || dx >= 0 || (!chrome && x < width - edgeBand)) { return nil }
    return destination(from: from, dx: dx, dy: dy, width: width,
      workspaceTools: workspaceTools, expanded: false, ready: ready)
  }

  static func destination(
    from: PreviewDestination,
    dx: Double,
    dy: Double,
    width: Double,
    workspaceTools: Bool,
    expanded: Bool,
    ready: Bool
  ) -> PreviewDestination? {
    guard workspaceTools, !expanded, ready, width.isFinite, width > 0,
      dx.isFinite, dy.isFinite,
      abs(dx) >= max(140, width * 0.4),
      abs(dx) > abs(dy) * 2 else { return nil }
    switch from {
    case .app: return dx < 0 ? .agent : nil
    case .agent: return dx > 0 ? .app : nil
    }
  }
}
