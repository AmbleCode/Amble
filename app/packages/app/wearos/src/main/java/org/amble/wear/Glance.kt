package org.amble.wear

import org.json.JSONObject

/**
 * What the watch face and tiles may show: counts and when they were read. No title, reply,
 * project or computer name. A Bot's name is shown only when the person turns that on.
 * As watchos/WatchGlance.swift.
 */
data class Glance(
  val needsInput: Int,
  val ready: Int,
  val working: Int,
  val attention: Int,
  val updatedAt: Long,
  val botsNeedYou: Int? = null,
  /** The Bot shown when the person turned that on, and only while it still needs them. */
  val botName: String? = null,
) {
  fun current(now: Long): Boolean =
    updatedAt > 0 && updatedAt <= now + 5_000 && now - updatedAt < CURRENT_MS

  val expiresAt: Long get() = updatedAt + CURRENT_MS

  /** The one number a small face shows, most urgent first, or null when nothing is happening. */
  val headline: Pair<Int, String>?
    get() = botsNeedYou?.let { if (it > 0) it to (if (it == 1) "needs you" else "need you") else null }
      ?: if (botsNeedYou != null) null
      else if (needsInput > 0) needsInput to (if (needsInput == 1) "needs you" else "need you")
      else if (attention > 0) attention to "to check"
      else if (ready > 0) ready to "ready"
      else if (working > 0) working to "working"
      else null

  val summary: String
    get() {
      botName?.let { return "$it needs you" }
      botsNeedYou?.let {
        return if (it == 0) "Nothing waiting" else if (it == 1) "1 Bot needs you" else "$it Bots need you"
      }
      val parts = buildList {
        if (needsInput > 0) add("$needsInput ${if (needsInput == 1) "needs you" else "need you"}")
        if (attention > 0) add("$attention to check")
        if (ready > 0) add("$ready ready")
        if (working > 0) add("$working working")
      }
      return if (parts.isEmpty()) "Nothing waiting" else parts.take(2).joinToString(" · ")
    }

  fun json(): String = JSONObject()
    .put("needsInput", needsInput).put("ready", ready).put("working", working)
    .put("attention", attention).put("updatedAt", updatedAt)
    .apply {
      botsNeedYou?.let { put("botsNeedYou", it) }
      botName?.let { put("botName", it) }
    }.toString()

  companion object {
    /** Counts older than this are not shown. */
    const val CURRENT_MS = 30L * 60 * 1000

    fun decode(json: String?): Glance? = try {
      JSONObject(json!!).let {
        Glance(
          it.getInt("needsInput"), it.getInt("ready"), it.getInt("working"), it.getInt("attention"),
          it.getLong("updatedAt"),
          if (it.has("botsNeedYou")) it.getInt("botsNeedYou") else null,
          if (it.has("botName")) it.getString("botName") else null,
        )
      }
    } catch (_: Exception) {
      null
    }

    fun of(snapshot: Snapshot, showBot: Boolean): Glance {
      val waiting = snapshot.bots?.filter { it.state == "needsYou" }.orEmpty()
      return Glance(
        snapshot.count("needsInput"), snapshot.count("ready"), snapshot.count("working"),
        snapshot.count("error"), snapshot.updatedAt,
        snapshot.bots?.takeIf { it.isNotEmpty() }?.let { waiting.size },
        waiting.firstOrNull()?.name?.takeIf { showBot },
      )
    }
  }
}
