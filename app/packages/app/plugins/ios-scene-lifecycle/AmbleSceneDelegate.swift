// Single-window compatibility for Expo 54 when building with the iOS 27 SDK.
// Keep Expo's application delegate as the owner of module subscribers and links.
import UIKit
import UserNotifications

class AmbleSceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  private var appDelegate: AppDelegate? {
    UIApplication.shared.delegate as? AppDelegate
  }

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard let windowScene = scene as? UIWindowScene,
          let appDelegate,
          let factory = appDelegate.reactNativeFactory else { return }

    // Populate Expo's initial link before starting JS. The same delegate also
    // forwards to React Native; no JS event listeners exist on this cold path.
    if let existing = appDelegate.window {
      window = existing
      existing.windowScene = windowScene
      existing.makeKeyAndVisible()
      forwardConnections(connectionOptions)
      return
    }
    var launchOptions = appDelegate.ambleLaunchOptions ?? [:]
    if let context = connectionOptions.urlContexts.first {
      launchOptions[.url] = context.url
      launchOptions[.sourceApplication] = context.options.sourceApplication
      launchOptions[.annotation] = context.options.annotation
    }
    if let activity = connectionOptions.userActivities.first {
      launchOptions[.userActivityDictionary] = [
        "UIApplicationLaunchOptionsUserActivityTypeKey": activity.activityType,
        "UIApplicationLaunchOptionsUserActivityKey": activity,
      ]
    }
    if let response = connectionOptions.notificationResponse {
      launchOptions[.remoteNotification] = response.notification.request.content.userInfo
    }
    if let shortcut = connectionOptions.shortcutItem {
      launchOptions[.shortcutItem] = shortcut
    }
    forwardConnections(connectionOptions)
/* AMBLE_REACT_NATIVE_START */
  }

  private func forwardConnections(_ options: UIScene.ConnectionOptions) {
    for context in options.urlContexts { forwardURL(context) }
    for activity in options.userActivities { forwardActivity(activity) }
  }

  private func forwardURL(_ context: UIOpenURLContext) {
    var options: [UIApplication.OpenURLOptionsKey: Any] = [
      .openInPlace: context.options.openInPlace,
    ]
    options[.sourceApplication] = context.options.sourceApplication
    options[.annotation] = context.options.annotation
    _ = appDelegate?.application(UIApplication.shared, open: context.url, options: options)
  }

  private func forwardActivity(_ activity: NSUserActivity) {
    _ = appDelegate?.application(
      UIApplication.shared, continue: activity, restorationHandler: { _ in })
  }

  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    for context in URLContexts { forwardURL(context) }
  }

  func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    forwardActivity(userActivity)
  }

  func sceneDidBecomeActive(_ scene: UIScene) {
    appDelegate?.applicationDidBecomeActive(UIApplication.shared)
  }

  func sceneWillResignActive(_ scene: UIScene) {
    appDelegate?.applicationWillResignActive(UIApplication.shared)
  }

  func sceneWillEnterForeground(_ scene: UIScene) {
    appDelegate?.applicationWillEnterForeground(UIApplication.shared)
  }

  func sceneDidEnterBackground(_ scene: UIScene) {
    appDelegate?.applicationDidEnterBackground(UIApplication.shared)
  }

  func windowScene(
    _ windowScene: UIWindowScene,
    performActionFor shortcutItem: UIApplicationShortcutItem,
    completionHandler: @escaping (Bool) -> Void
  ) {
    guard let appDelegate else { completionHandler(false); return }
    appDelegate.application(
      UIApplication.shared, performActionFor: shortcutItem, completionHandler: completionHandler)
  }
}
