// Amble: registers the Bot picture step with expo-notifications. Expo sends every notification event
// to the app's highest-priority NOTIFICATION_EVENT receiver (NotificationsService
// .findDesignatedBroadcastReceiver); Expo's own is declared at priority -1 so an app can replace it.
// This subclass changes only how a notification is drawn (a sealed push opened, a Bot's picture);
// scheduling, handling, categories, taps and dismissal are Expo's. A tap still carries the envelope,
// which the app opens again before acting.
package net.lyrestudio.amble.notificationavatars

import android.content.Context
import expo.modules.notifications.notifications.interfaces.INotificationContent
import expo.modules.notifications.notifications.model.Notification
import expo.modules.notifications.notifications.model.NotificationBehaviorRecord
import expo.modules.notifications.notifications.model.NotificationContent
import expo.modules.notifications.notifications.model.NotificationRequest
import expo.modules.notifications.service.NotificationsService
import expo.modules.notifications.service.delegates.ExpoPresentationDelegate
import expo.modules.notifications.service.interfaces.PresentationDelegate
import org.json.JSONObject

class AmbleNotificationsService : NotificationsService() {
  override fun getPresentationDelegate(context: Context): PresentationDelegate =
    AmblePresentationDelegate(context)
}

class AmblePresentationDelegate(context: Context) : ExpoPresentationDelegate(context) {
  override suspend fun createNotification(
    notification: Notification,
    notificationBehavior: NotificationBehaviorRecord?
  ): android.app.Notification {
    val arrived = notification.notificationRequest.content
    val ring = NotificationPushKeys.ring(context)
    val envelope = arrived.body?.optJSONObject(NotificationSealedPush.DATA_KEY)
    if (envelope == null) {
      // A category that did not come out of an envelope offers nothing while encryption is on.
      val shown = if (ring?.enabled == true && arrived.categoryId != null) {
        redraw(notification, arrived, arrived.title, arrived.text, null)
      } else {
        notification
      }
      val built = super.createNotification(shown, notificationBehavior)
      return NotificationSenderPicture.apply(context, built, arrived)
    }

    val identifier = notification.notificationRequest.identifier
    val opened = ring
      ?.let { NotificationSealedPush.open(envelope, it, System.currentTimeMillis()) }
      ?.takeIf { NotificationPushKeys.firstDelivery(context, envelope, identifier) }
    if (ring == null || opened == null) {
      return super.createNotification(
        redraw(notification, arrived, arrived.title, arrived.text, null),
        notificationBehavior
      )
    }
    val shown = NotificationSealedPush.presentation(opened, ring.preview)
    val redrawn = redraw(notification, arrived, shown.title, shown.body, shown.category)
    val built = super.createNotification(redrawn, notificationBehavior)
    // A Bot's face would name it, which "generic" does not.
    if (ring.preview != "names" && ring.preview != "full") return built
    val named = NotificationContent.Builder()
      .setTitle(shown.title)
      .setText(shown.body)
      .setBody(opened.optJSONObject("data") ?: JSONObject())
      .build()
    return NotificationSenderPicture.apply(context, built, named)
  }

  /** The same notification with other words; its data stays as it arrived. */
  private fun redraw(
    notification: Notification,
    arrived: INotificationContent,
    title: String?,
    text: String?,
    category: String?
  ): Notification {
    val builder = NotificationContent.Builder()
      .setTitle(title)
      .setText(text)
      .setBody(arrived.body)
      .setAutoDismiss(arrived.isAutoDismiss)
      .setSticky(arrived.isSticky)
      .setCategoryId(category)
    arrived.priority?.let { builder.setPriority(it) }
    arrived.badgeCount?.let { builder.setBadgeCount(it) }
    arrived.color?.let { builder.setColor(it) }
    val request = notification.notificationRequest
    return Notification(
      NotificationRequest(request.identifier, builder.build(), request.trigger),
      notification.originDate
    )
  }
}
