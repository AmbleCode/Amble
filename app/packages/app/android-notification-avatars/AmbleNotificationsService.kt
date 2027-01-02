// Amble: registers the Bot picture step with expo-notifications. Expo sends every notification event
// to the app's highest-priority NOTIFICATION_EVENT receiver (NotificationsService
// .findDesignatedBroadcastReceiver); Expo's own is declared at priority -1 so an app can replace it.
// This subclass changes only how a notification is drawn (NotificationSenderPicture); scheduling,
// handling, categories, taps and dismissal are Expo's.
package net.lyrestudio.amble.notificationavatars

import android.content.Context
import expo.modules.notifications.notifications.model.Notification
import expo.modules.notifications.notifications.model.NotificationBehaviorRecord
import expo.modules.notifications.service.NotificationsService
import net.lyrestudio.amble.backgroundalerts.AmbleAlertsPresentationDelegate
import expo.modules.notifications.service.interfaces.PresentationDelegate

class AmbleNotificationsService : NotificationsService() {
  override fun getPresentationDelegate(context: Context): PresentationDelegate =
    AmblePresentationDelegate(context)
}

class AmblePresentationDelegate(context: Context) : AmbleAlertsPresentationDelegate(context) {
  override suspend fun createNotification(
    notification: Notification,
    notificationBehavior: NotificationBehaviorRecord?
  ): android.app.Notification {
    val built = super.createNotification(notification, notificationBehavior)
    return NotificationSenderPicture.apply(context, built, notification.notificationRequest.content)
  }
}
