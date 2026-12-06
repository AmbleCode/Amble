// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit),
// Shared/Notifications/NotificationAvatarFiles.swift and NotificationAvatars.swift at
// 7fd8c2127faad08ed6efb3f93be9543e0aa0e358. Modified by Amble: Conduit is iOS-only, so this is the
// same lookup in Kotlin for Android. The app writes the copies into its files directory
// (expo-file-system Paths.document); this reads them by the same names.
package net.lyrestudio.amble.notificationavatars

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import java.io.File

object NotificationAvatars {
  const val directoryName = "notification-avatars"
  /** Notifications draw the face at most about 60 dp; 3x plus headroom. */
  const val maxPixels = 256
  const val unscopedBucket = "unscoped"

  /** The Bot id as routing reads it, null when empty. */
  fun profileKey(profile: String?): String? {
    val key = profile?.trim()?.lowercase() ?: ""
    return key.ifEmpty { null }
  }

  fun fileName(profileKey: String): String {
    val encoded = Base64.encodeToString(
      profileKey.toByteArray(Charsets.UTF_8),
      Base64.NO_WRAP or Base64.URL_SAFE or Base64.NO_PADDING
    )
    return "profile-$encoded.png"
  }

  fun file(context: Context, profile: String?): File? {
    val key = profileKey(profile) ?: return null
    return File(File(File(context.filesDir, directoryName), unscopedBucket), fileName(key))
  }

  /** The copy for this push; null when the Bot has no picture here yet, which keeps the app icon. */
  fun picture(context: Context, profile: String?): Bitmap? {
    val file = file(context, profile) ?: return null
    if (!file.isFile) return null
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(file.path, bounds)
    // A copy the app wrote is at most maxPixels; refuse anything else before decoding it.
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
    if (bounds.outWidth > maxPixels * 2 || bounds.outHeight > maxPixels * 2) return null
    return BitmapFactory.decodeFile(file.path)
  }

  /** Who a push is from: the Bot, with its face, in a conversation per chat. */
  data class Sender(
    val handle: String,
    val displayName: String,
    val conversationID: String,
    val groupName: String?
  )

  fun sender(profile: String?, botName: String, title: String, conversation: String?): Sender? {
    val key = profileKey(profile) ?: return null
    val handle = "amble:$unscopedBucket/$key"
    val chat = conversation?.trim() ?: ""
    val heading = oneLine(title)
    return Sender(
      handle = handle,
      displayName = botName,
      conversationID = if (chat.isEmpty()) handle else "amble:$unscopedBucket/chat/$chat",
      groupName = if (heading.isEmpty() || heading == botName) null else heading
    )
  }

  fun oneLine(text: String): String = text.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }.joinToString(" ")
}
