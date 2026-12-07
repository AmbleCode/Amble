// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit),
// Shared/Notifications/NotificationSenderPicture.swift at 7fd8c2127faad08ed6efb3f93be9543e0aa0e358.
// Modified by Amble: Conduit makes the push a message from the bot (INSendMessageIntent with the
// bot as sender and its picture). Android's equivalent is a MessagingStyle whose sender Person
// carries the picture, plus the large icon for launchers that show no style.
package net.lyrestudio.amble.notificationavatars

import android.app.Notification
import android.app.Person
import android.content.Context
import android.graphics.drawable.Icon
import android.os.Build
import expo.modules.notifications.notifications.interfaces.INotificationContent

object NotificationSenderPicture {
  /**
   * The notification Expo built, as a message from the Bot with its face. One that names no Bot,
   * whose Bot has no picture on this device, or that Android won't rebuild, is returned unchanged:
   * the app icon, its words, actions, channel and badge stay as they were.
   */
  fun apply(context: Context, built: Notification, content: INotificationContent): Notification {
    val data = content.body ?: return built
    val profile = data.optString("profile").takeIf { it.isNotBlank() } ?: return built
    val botName = NotificationAvatars.oneLine(data.optString("botName")).takeIf { it.isNotEmpty() }
      ?: return built
    val sender = NotificationAvatars.sender(profile, botName, content.title ?: "", data.optString("agentId"))
      ?: return built
    val picture = NotificationAvatars.picture(context, profile) ?: return built
    return runCatching {
      val icon = Icon.createWithBitmap(picture)
      val builder = Notification.Builder.recoverBuilder(context, built)
      builder.setLargeIcon(icon)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        val me = Person.Builder().setKey("amble:me").setName(meName(context)).build()
        val bot = Person.Builder().setKey(sender.handle).setName(sender.displayName).setIcon(icon).build()
        val style = Notification.MessagingStyle(me)
          .setConversationTitle(sender.groupName)
          .setGroupConversation(sender.groupName != null)
          .addMessage(content.text ?: "", built.`when`, bot)
        builder.setStyle(style)
      }
      builder.build()
    }.getOrDefault(built)
  }

  private fun meName(context: Context): String =
    context.applicationInfo.loadLabel(context.packageManager).toString().ifBlank { "Amble" }
}
