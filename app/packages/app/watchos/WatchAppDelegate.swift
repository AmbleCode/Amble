import WatchKit

/// watchOS wakes the app here: for a background refresh it was asked to schedule, and when the
/// iPhone sends data. Every task is completed, or watchOS stops waking the app.
final class WatchAppDelegate: NSObject, WKApplicationDelegate {
  func applicationDidFinishLaunching() {
    // The session must exist before queued data can be delivered to a background launch.
    WatchClient.shared.start()
    WatchClient.shared.scheduleBackgroundRefresh()
  }

  func handle(_ backgroundTasks: Set<WKRefreshBackgroundTask>) {
    for task in backgroundTasks {
      if let delivery = task as? WKWatchConnectivityRefreshBackgroundTask {
        WatchClient.shared.hold(delivery)
      } else if let refresh = task as? WKApplicationRefreshBackgroundTask {
        WatchClient.shared.backgroundRefresh { refresh.setTaskCompletedWithSnapshot(false) }
      } else {
        task.setTaskCompletedWithSnapshot(false)
      }
    }
  }
}
