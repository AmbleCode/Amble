// Amble: reads the key record the app stored with expo-secure-store (its AES scheme: the value
// encrypted under an Android Keystore key, kept in the "SecureStore" preferences, which Android
// backup already excludes), so a sealed push can be opened while the app is not running. The names
// here are checked against the installed expo-secure-store by with-notification-avatars.test.cjs.
package net.lyrestudio.amble.notificationavatars

import android.content.Context
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import org.json.JSONObject

object NotificationPushKeys {
  private const val SERVICE = "amble-push"
  private const val ITEM = "amble-push-keys"
  private const val SEEN = "amble.sealedPush"
  private const val SEEN_LIMIT = 200

  fun ring(context: Context): NotificationSealedPush.Ring? = runCatching {
    val preferences = context.getSharedPreferences("SecureStore", Context.MODE_PRIVATE)
    val item = JSONObject(preferences.getString("$SERVICE-$ITEM", null) ?: return null)
    require(item.getString("scheme") == "aes")
    var alias = "AES/GCM/NoPadding:$SERVICE"
    if (item.optBoolean("usesKeystoreSuffix")) alias += ":keystoreUnauthenticated"
    val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    val entry = keyStore.getEntry(alias, null) as KeyStore.SecretKeyEntry
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(
      Cipher.DECRYPT_MODE,
      entry.secretKey,
      GCMParameterSpec(item.getInt("tlen"), Base64.decode(item.getString("iv"), Base64.DEFAULT))
    )
    val stored = cipher.doFinal(Base64.decode(item.getString("ct"), Base64.DEFAULT))
    NotificationSealedPush.parseRing(String(stored, Charsets.UTF_8))
  }.getOrNull()

  /** False when the same sealed message already arrived as another notification. */
  @Synchronized
  fun firstDelivery(context: Context, envelope: JSONObject, identifier: String): Boolean {
    val preferences = context.getSharedPreferences(SEEN, Context.MODE_PRIVATE)
    val nonce = envelope.optString("n")
    val seen = preferences.getString("seen", "").orEmpty().split('\n').filter { it.isNotEmpty() }
    val earlier = seen.firstOrNull { it.startsWith("$nonce ") }
    if (earlier != null) return earlier == "$nonce $identifier"
    val next = (seen + "$nonce $identifier").takeLast(SEEN_LIMIT)
    preferences.edit().putString("seen", next.joinToString("\n")).apply()
    return true
  }
}
