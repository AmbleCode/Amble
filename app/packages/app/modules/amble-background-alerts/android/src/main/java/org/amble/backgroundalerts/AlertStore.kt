// The two Settings switches and the record that keeps a push and a local alert from both showing.
package org.amble.backgroundalerts

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

object AlertStore {
  private const val FILE = "amble-background-alerts"
  private const val BACKGROUND = "backgroundAlerts"
  private const val LIVE = "liveStatus"
  private const val SHOWN = "shown"
  // A push held back by the phone's power saving can arrive minutes after the live alert.
  private const val SHOWN_FOR_MS = 15 * 60 * 1000L
  private const val SHOWN_MAX = 64

  private fun prefs(context: Context) = context.getSharedPreferences(FILE, Context.MODE_PRIVATE)

  fun backgroundAlerts(context: Context) = prefs(context).getBoolean(BACKGROUND, false)
  fun liveStatus(context: Context) = prefs(context).getBoolean(LIVE, false)

  fun setBackgroundAlerts(context: Context, on: Boolean) {
    prefs(context).edit().putBoolean(BACKGROUND, on).apply()
  }

  fun setLiveStatus(context: Context, on: Boolean) {
    prefs(context).edit().putBoolean(LIVE, on).apply()
  }

  /** The same words for the same chat are the same alert, whichever way they arrived. */
  fun alertKey(serverId: String, target: String, reason: String, body: String) =
    listOf(serverId, target, reason, body).joinToString("\u0000")

  /**
   * Records that `source` is about to show this alert. Returns true, and forgets the record, when
   * the other source already showed it.
   */
  @Synchronized
  fun claim(context: Context, source: String, key: String): Boolean {
    val now = System.currentTimeMillis()
    val stored = runCatching { JSONArray(prefs(context).getString(SHOWN, "[]")) }.getOrDefault(JSONArray())
    val kept = mutableListOf<JSONObject>()
    var seen = false
    for (index in 0 until stored.length()) {
      val entry = stored.optJSONObject(index) ?: continue
      if (now - entry.optLong("at") > SHOWN_FOR_MS) continue
      if (!seen && entry.optString("key") == key && entry.optString("source") != source) seen = true
      else kept.add(entry)
    }
    if (!seen) kept.add(JSONObject().put("key", key).put("source", source).put("at", now))
    prefs(context).edit().putString(SHOWN, JSONArray(kept.takeLast(SHOWN_MAX)).toString()).apply()
    return seen
  }
}
