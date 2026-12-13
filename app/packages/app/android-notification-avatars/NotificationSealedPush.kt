// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit),
// Shared/NotificationE2E.swift (envelope and freshness window) and the preview levels and approval
// rule of ConduitNotificationService/NotificationService.swift, both at
// 83d70cc2f13fdbb123b24e513790870e8c5609a5. Modified by Amble: written in Kotlin on javax.crypto
// (AES-256-GCM). The iOS twin is NotificationSealedPush.swift.
package net.lyrestudio.amble.notificationavatars

import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import org.json.JSONObject

/** Opens a push the computer sealed for this phone (@getpaseo/protocol/push-encryption). */
object NotificationSealedPush {
  const val DATA_KEY = "ambleSealed"
  private const val APPROVE_CATEGORY = "lyre.agent-permission"
  private const val DENY_CATEGORY = "lyre.agent-permission.deny"
  private const val MAX_AGE_SECONDS = 24 * 60 * 60L
  private const val MAX_SKEW_SECONDS = 60 * 60L

  data class Key(val serverId: String, val keyId: String, val key: ByteArray)

  /** The record push-encryption/ring.ts describes. */
  data class Ring(val enabled: Boolean, val preview: String, val keys: List<Key>)

  data class Shown(val title: String, val body: String, val category: String?)

  fun parseRing(stored: String): Ring? = runCatching {
    val record = JSONObject(stored)
    require(record.getInt("v") == 1)
    val entries = record.getJSONObject("keys")
    val keys = entries.keys().asSequence().map { serverId ->
      val entry = entries.getJSONObject(serverId)
      Key(serverId, entry.getString("keyId"), decode(entry.getString("key")))
    }.toList()
    Ring(record.getBoolean("enabled"), record.getString("preview"), keys)
  }.getOrNull()

  /** The content, only if a key of the computer it names opens it and it is fresh. */
  fun open(envelope: JSONObject, ring: Ring, nowMillis: Long): JSONObject? = runCatching {
    require(envelope.getInt("v") == 1)
    val kid = envelope.getString("kid")
    val iat = envelope.getLong("iat")
    val entry = ring.keys.first { it.keyId == kid }
    val now = nowMillis / 1000
    require(iat >= now - MAX_AGE_SECONDS && iat <= now + MAX_SKEW_SECONDS)
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(
      Cipher.DECRYPT_MODE,
      SecretKeySpec(entry.key, "AES"),
      GCMParameterSpec(128, decode(envelope.getString("n")))
    )
    cipher.updateAAD("amble-push/1\nkid=$kid\niat=$iat".toByteArray(Charsets.UTF_8))
    val content = JSONObject(String(cipher.doFinal(decode(envelope.getString("ct"))), Charsets.UTF_8))
    require(content.getJSONObject("data").getString("serverId") == entry.serverId)
    content
  }.getOrNull()

  /** What the chosen preview level lets the lock screen show. An unknown level is "generic". */
  fun presentation(content: JSONObject, preview: String): Shown {
    val data = content.optJSONObject("data") ?: JSONObject()
    val category = content.optString("categoryId").ifEmpty { null }
    if (preview == "full") {
      // Approve only what is shown whole.
      val refused = content.optBoolean("cut") && category == APPROVE_CATEGORY
      return Shown(
        content.optString("title"),
        content.optString("body"),
        if (refused) DENY_CATEGORY else category
      )
    }
    val title = when (data.optString("reason")) {
      "permission" -> "Agent needs permission"
      "error" -> "Agent needs attention"
      "finished" -> "Agent finished"
      else -> "Amble"
    }
    var body = "Open Amble for details."
    if (preview == "names") {
      val name = data.optString("botName").ifEmpty { content.optString("name") }
      if (name.isNotEmpty()) body = name
    }
    return Shown(title, body, if (category == APPROVE_CATEGORY) DENY_CATEGORY else null)
  }

  private fun decode(value: String): ByteArray = Base64.getUrlDecoder().decode(value)
}
