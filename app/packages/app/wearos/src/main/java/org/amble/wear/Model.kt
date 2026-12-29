package org.amble.wear

import org.json.JSONArray
import org.json.JSONObject

// The snapshot and replies of src/features/mobile-viewer/watch-companion/contract.ts, with the
// same freshness rules as the Apple Watch app (watchos/WatchModels.swift).

const val RETAINED_MS = 24L * 60 * 60 * 1000

data class Approval(
  val id: String,
  val title: String,
  val detail: String,
  val command: String?,
  val truncated: Boolean,
  val redacted: Boolean,
)

data class Chat(
  val id: String,
  val conversationId: String,
  val title: String,
  val computer: String,
  val status: String,
  val latestReply: String,
  val approval: Approval?,
  val queuedId: String?,
  val queueResult: String?,
) {
  val statusLabel: String
    get() = when (status) {
      "needsInput" -> "Needs your input"
      "ready" -> "Ready to review"
      "working" -> "Working"
      "error" -> "Needs attention"
      else -> "Idle"
    }

  /** A shape per status, so state never depends on color alone. */
  val mark: String
    get() = when (status) {
      "needsInput" -> "!"
      "ready" -> "✓"
      "working" -> "●"
      "error" -> "▲"
      else -> "○"
    }
}

/** One row of the requests inbox. What may be answered is decided on the phone. */
data class Ask(
  val id: String,
  val botName: String,
  val title: String,
  val summary: String,
  val command: String?,
  val truncated: Boolean,
  val redacted: Boolean,
  val computer: String,
  val expiresAt: Long?,
  val allow: Boolean,
  val deny: Boolean,
  val blocked: String?,
) {
  /** A cut command was not read whole, whatever else the row says. */
  val canAllow: Boolean get() = allow && !truncated

  fun expired(now: Long): Boolean = expiresAt != null && now >= expiresAt

  val blockedSentence: String?
    get() = when (blocked) {
      "lasting" -> "This gives lasting access, so it can only be allowed on your phone."
      "sensitive" -> "Payments, deletes and sign-in changes can only be allowed on your phone."
      "long" -> "The command is too long to show in full. Review it on your phone."
      "review" -> "Review on your phone."
      "question" -> "Answer on your phone."
      else -> null
    }
}

data class Snapshot(
  val sessionId: String,
  val updatedAt: Long,
  val expiresAt: Long,
  val total: Int,
  val chats: List<Chat>,
  val asks: List<Ask>,
  val quickAsks: List<String>,
) {
  /** The empty snapshot a phone sends to remove what it shared. */
  val isRetirement: Boolean get() = updatedAt == 0L && expiresAt == 0L && chats.isEmpty()

  /** Current enough to act on. */
  fun fresh(now: Long): Boolean =
    updatedAt <= now + 5_000 && expiresAt > now && expiresAt <= now + 90_000

  /** Old status stays readable for a day, then is dropped. */
  fun retained(now: Long): Boolean =
    updatedAt > 0 && updatedAt <= now + 5_000 && now - updatedAt <= RETAINED_MS
}

private fun JSONObject.text(key: String): String? =
  if (has(key) && !isNull(key)) getString(key) else null

private fun <T> JSONArray?.rows(limit: Int, read: (JSONObject) -> T): List<T> =
  if (this == null) emptyList() else (0 until minOf(length(), limit)).map { read(getJSONObject(it)) }

fun parseSnapshot(value: JSONObject): Snapshot? = try {
  if (value.getInt("version") != 1) null
  else Snapshot(
    sessionId = value.getString("sessionId"),
    updatedAt = value.getLong("updatedAt"),
    expiresAt = value.getLong("expiresAt"),
    total = value.getInt("total"),
    chats = value.optJSONArray("agents").rows(20) { row ->
      val approval = row.optJSONObject("approval")
      Chat(
        id = row.getString("id"),
        conversationId = row.getString("conversationId"),
        title = row.getString("title"),
        computer = row.getString("computer"),
        status = row.getString("status"),
        latestReply = row.getString("latestReply"),
        approval = approval?.let {
          Approval(
            id = it.getString("id"),
            title = it.getString("title"),
            detail = it.getString("detail"),
            command = it.text("command"),
            truncated = it.optBoolean("commandTruncated"),
            redacted = it.optBoolean("commandRedacted"),
          )
        },
        queuedId = row.optJSONObject("pendingSend")?.text("id"),
        queueResult = row.text("queueResult"),
      )
    },
    asks = value.optJSONArray("requests").rows(8) { row ->
      Ask(
        id = row.getString("id"),
        botName = row.getString("botName"),
        title = row.getString("title"),
        summary = row.getString("summary"),
        command = row.text("command"),
        truncated = row.optBoolean("commandTruncated"),
        redacted = row.optBoolean("commandRedacted"),
        computer = row.getString("computer"),
        expiresAt = if (row.has("expiresAt") && !row.isNull("expiresAt")) row.getLong("expiresAt") else null,
        allow = row.getBoolean("allow"),
        deny = row.getBoolean("deny"),
        blocked = row.text("blocked"),
      )
    },
    quickAsks = value.optJSONArray("quickAsks").let { list ->
      if (list == null) emptyList() else (0 until minOf(list.length(), 6)).map { list.getString(it) }
    },
  )
} catch (_: Exception) {
  null
}

/** What a received snapshot does to the one on screen. Null means nothing is shown. */
fun nextSnapshot(current: Snapshot?, incoming: Snapshot, now: Long): Snapshot? = when {
  incoming.isRetirement -> null
  !incoming.retained(now) -> current
  current != null && current.updatedAt > incoming.updatedAt -> current
  else -> incoming
}

const val WAITING_SENTENCE = "Waiting for the chat to be free."

/**
 * What became of a note that was waiting for its chat, so it does not just disappear. A cancelled
 * one was cancelled from this watch, which already says so.
 */
fun queueSentence(result: String?): String? = when (result) {
  "sent" -> "The waiting message was sent."
  "expired" -> "The waiting message expired and was not sent."
  "unknown" -> "The waiting message is unconfirmed. Check on your phone."
  else -> null
}

/** Refusals made before anything was sent. Any other failure leaves the outcome unknown. */
private val REFUSED = setOf(
  "WATCH_APPROVAL_UNAVAILABLE", "WATCH_TARGET_UNAVAILABLE", "WATCH_CONSENT_REQUIRED",
  "WATCH_BUSY", "WATCH_INVALID_REQUEST", "WATCH_LIMIT_REACHED", "WATCH_PHONE_UNAVAILABLE",
)

/** The sentence to show for a reply to an answer or a note. Only a matching confirmation counts. */
fun outcomeSentence(reply: JSONObject?, messageId: String, decision: String?): String {
  if (reply != null && reply.optBoolean("ok") && reply.text("messageId") == messageId) {
    if (reply.has("queued")) return WAITING_SENTENCE
    if (decision == null) return "Sent."
    if (reply.text("resolved") == decision) return if (decision == "allow") "Allowed." else "Denied."
  }
  val code = reply?.text("code")
  return if (code != null && code in REFUSED) recovery(code)
  else "Delivery is unconfirmed. Check on your phone before trying again."
}

fun recovery(code: String?): String = when (code) {
  "WATCH_TARGET_UNAVAILABLE" -> "This chat or its access changed. Refresh."
  "WATCH_CONSENT_REQUIRED" -> "Open Amble on your phone to continue."
  "WATCH_BUSY" -> "The chat is busy."
  "WATCH_INVALID_REQUEST" -> "Update Amble on your phone and watch."
  "WATCH_LIMIT_REACHED" -> "Open Amble on your phone to continue messaging."
  "WATCH_APPROVAL_UNAVAILABLE" -> "This request was answered or changed."
  else -> "Open Amble on your phone and connect to your computer, then refresh."
}
