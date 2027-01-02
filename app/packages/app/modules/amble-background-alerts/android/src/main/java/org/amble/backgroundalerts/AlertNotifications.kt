// Posts the alerts the background connection delivers and the Android 16 Live status.
package org.amble.backgroundalerts

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

object AlertNotifications {
  private const val ALERT_CHANNEL = "amble-background-alerts"
  // The channel and tag the existing "Chats running" notification already uses.
  private const val STATUS_CHANNEL = "amble-ongoing-chats"
  private const val STATUS_TAG = "amble-ongoing-chats"
  // Not Expo's id (0), so dismissing the quiet notification cannot take the Live status with it.
  private const val STATUS_ID = 1
  private const val STATUS_CHATS = "amble.chats"
  private const val REQUEST_PROMOTED = "android.requestPromotedOngoing"

  fun liveStatusSupported() = Build.VERSION.SDK_INT >= 36

  private fun manager(context: Context) = context.getSystemService(NotificationManager::class.java)

  fun smallIcon(context: Context): Int {
    val named = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
    return if (named != 0) named else context.applicationInfo.icon
  }

  fun openApp(context: Context, url: String?): PendingIntent? {
    val intent = if (url.isNullOrBlank()) {
      context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    } else {
      Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage(context.packageName)
    }
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(
      context,
      url.hashCode(),
      intent,
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )
  }

  fun channel(context: Context, id: String, name: String, importance: Int) {
    val channel = NotificationChannel(id, name, importance)
    if (importance <= NotificationManager.IMPORTANCE_LOW) channel.setShowBadge(false)
    manager(context).createNotificationChannel(channel)
  }

  fun alertTag(key: String) = "amble-alert:" + key.substringBeforeLast('\u0000')

  fun postAlert(context: Context, title: String, body: String, url: String?, key: String) {
    if (AlertStore.claim(context, "local", key)) return
    channel(context, ALERT_CHANNEL, "Background alerts", NotificationManager.IMPORTANCE_DEFAULT)
    val notification = Notification.Builder(context, ALERT_CHANNEL)
      .setSmallIcon(smallIcon(context))
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(Notification.BigTextStyle().bigText(body))
      .setContentIntent(openApp(context, url))
      .setAutoCancel(true)
      .setVisibility(Notification.VISIBILITY_PRIVATE)
      .build()
    manager(context).notify(alertTag(key), 0, notification)
  }

  fun cancelAlert(context: Context, key: String) = manager(context).cancel(alertTag(key), 0)

  /** `chats` is a JSON list of the running chats, kept on the notification so a push can retire one. */
  fun showStatus(context: Context, title: String, body: String, url: String?, chats: String) {
    if (!liveStatusSupported() || !AlertStore.liveStatus(context)) return
    channel(context, STATUS_CHANNEL, "Chats running", NotificationManager.IMPORTANCE_LOW)
    val builder = Notification.Builder(context, STATUS_CHANNEL)
      .setSmallIcon(smallIcon(context))
      .setContentTitle(title)
      .setContentText(body)
      .setContentIntent(openApp(context, url))
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setCategory(Notification.CATEGORY_PROGRESS)
      .setVisibility(Notification.VISIBILITY_PRIVATE)
    builder.extras.putBoolean(REQUEST_PROMOTED, true)
    builder.extras.putString(STATUS_CHATS, chats)
    manager(context).notify(STATUS_TAG, STATUS_ID, builder.build())
  }

  fun dismissStatus(context: Context) = manager(context).cancel(STATUS_TAG, STATUS_ID)

  /** A push said this chat finished; take it off the Live status even if no code of ours is connected. */
  fun retire(context: Context, serverId: String, agentId: String) {
    val shown = manager(context).activeNotifications.firstOrNull { it.tag == STATUS_TAG } ?: return
    val stored = shown.notification.extras.getString(STATUS_CHATS) ?: return
    val chats = runCatching { JSONArray(stored) }.getOrNull() ?: return
    val rest = (0 until chats.length())
      .map { chats.getJSONObject(it) }
      .filter { it.optString("serverId") != serverId || it.optString("agentId") != agentId }
    if (rest.size == chats.length()) return
    if (rest.isEmpty()) return dismissStatus(context)
    val next: JSONObject = rest.first()
    val title = if (rest.size == 1) "Chat running" else "${rest.size} chats running"
    showStatus(
      context,
      title,
      next.optString("title").ifBlank { "Tap to reopen the chat." },
      next.optString("url"),
      JSONArray(rest).toString()
    )
  }
}
