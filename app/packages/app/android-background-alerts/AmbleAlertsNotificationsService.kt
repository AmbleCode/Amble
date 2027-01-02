// Sits in front of Expo's notification receiver, for two things only: a push and a
// background-connection alert for the same event show once, and a push that says a chat finished
// takes it off the Live status. The push itself, its actions and its channel stay Expo's; when the
// live alert came first the push replaces it quietly, so those actions are never lost.
package net.lyrestudio.amble.backgroundalerts

import android.app.Notification as AndroidNotification
import android.content.Context
import expo.modules.notifications.notifications.model.Notification
import expo.modules.notifications.notifications.model.NotificationBehaviorRecord
import expo.modules.notifications.service.NotificationsService
import expo.modules.notifications.service.delegates.ExpoPresentationDelegate
import expo.modules.notifications.service.interfaces.PresentationDelegate
import org.amble.backgroundalerts.AlertNotifications
import org.amble.backgroundalerts.AlertStore

class AmbleAlertsNotificationsService : NotificationsService() {
  override fun getPresentationDelegate(context: Context): PresentationDelegate =
    AmbleAlertsPresentationDelegate(context)
}

open class AmbleAlertsPresentationDelegate(context: Context) : ExpoPresentationDelegate(context) {
  private var replacesLiveAlert = false

  override fun presentNotification(notification: Notification, behavior: NotificationBehaviorRecord?) {
    if (behavior?.shouldPresentAlert != false) runCatching { settle(notification) }
    super.presentNotification(notification, behavior)
  }

  private fun settle(notification: Notification) {
    val content = notification.notificationRequest.content
    val data = content.body ?: return
    val serverId = data.optString("serverId").takeIf { it.isNotEmpty() } ?: return
    val agentId = data.optString("agentId")
    val target = agentId.ifEmpty { data.optString("terminalId") }
    if (target.isEmpty()) return
    val reason = data.optString("reason")
    if (agentId.isNotEmpty() && (reason == "finished" || reason == "error")) {
      AlertNotifications.retire(context, serverId, agentId)
    }
    val key = AlertStore.alertKey(serverId, target, reason, content.text ?: "")
    if (AlertStore.claim(context, "push", key)) {
      AlertNotifications.cancelAlert(context, key)
      replacesLiveAlert = true
    }
  }

  override suspend fun createNotification(
    notification: Notification,
    notificationBehavior: NotificationBehaviorRecord?
  ): AndroidNotification {
    val built = super.createNotification(notification, notificationBehavior)
    if (!replacesLiveAlert) return built
    return AndroidNotification.Builder.recoverBuilder(context, built)
      .setGroup("amble-replaced-alert")
      .setGroupAlertBehavior(AndroidNotification.GROUP_ALERT_SUMMARY)
      .build()
  }
}
