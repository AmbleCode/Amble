package org.amble.wear

import org.json.JSONArray
import org.json.JSONObject

// The snapshot and replies of src/features/mobile-viewer/watch-companion/contract.ts, with the
// same rules as the Apple Watch app (watchos/WatchModels.swift). Times are milliseconds.

const val RETAINED_MS = 24L * 60 * 60 * 1000
const val MAX_NOTE = 2000
const val MAX_BOTS = 24
const val MAX_ASKS = 8
const val MAX_ROUTINES = 8
const val MAX_MESSAGE_BYTES = 49_000

data class Approval(
  val id: String,
  val title: String,
  val detail: String,
  val command: String? = null,
  val truncated: Boolean = false,
  val redacted: Boolean = false,
)

data class Pending(val id: String, val expiresAt: Long)

data class Chat(
  val id: String,
  val conversationId: String,
  val title: String,
  val computer: String,
  val project: String = "",
  val status: String,
  val latestReply: String = "",
  val approval: Approval? = null,
  val pending: Pending? = null,
  val queueResult: String? = null,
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
  val mark: String get() = statusMark(status)

  /** Lower sorts first: what needs the person comes before what is only running. */
  val attentionRank: Int
    get() = when (status) {
      "needsInput" -> 0
      "error" -> 1
      "ready" -> 2
      "working" -> 3
      else -> 4
    }
}

fun statusMark(status: String): String = when (status) {
  "needsInput", "needsYou" -> "!"
  "ready" -> "✓"
  "working" -> "●"
  "error", "attention" -> "▲"
  else -> "○"
}

data class BotLook(
  val kind: String,
  val color: Int? = null,
  val colors: List<String> = emptyList(),
  val rev: String? = null,
  val credit: String? = null,
)

data class BotChat(
  val targetId: String,
  val conversationId: String,
  val pending: Pending? = null,
  val queueResult: String? = null,
)

data class Bot(
  val id: String,
  /** The same Bot across sessions. */
  val key: String,
  val name: String,
  val look: BotLook,
  val state: String,
  val waiting: Int = 0,
  val computer: String = "",
  val chat: BotChat? = null,
) {
  val stateLabel: String
    get() = when (state) {
      "needsYou" -> "Needs you"
      "attention" -> "Needs attention"
      "ready" -> "Ready to review"
      "working" -> "Working"
      "offline" -> "Computer offline"
      "noChat" -> "No chat yet"
      else -> "Idle"
    }

  val initial: String get() = name.trim().take(1).uppercase().ifEmpty { "?" }
}

/** One row of the requests inbox. What may be answered is decided on the phone. */
data class Ask(
  val id: String,
  val botKey: String? = null,
  val botName: String,
  val title: String,
  val summary: String,
  val command: String? = null,
  val truncated: Boolean = false,
  val redacted: Boolean = false,
  val computer: String,
  val project: String? = null,
  val askedAt: Long = 0,
  val expiresAt: Long? = null,
  val allow: Boolean,
  val deny: Boolean,
  val blocked: String? = null,
) {
  /** A cut command was not read whole, whatever else the row says. */
  val canAllow: Boolean get() = allow && !truncated

  fun expired(now: Long): Boolean = expiresAt != null && now >= expiresAt

  val blockedSentence: String?
    get() = when (blocked) {
      "lasting" -> "This gives lasting access, so it can only be allowed on your phone."
      "sensitive" -> "Payments, deletes and sign-in changes can only be allowed on your phone."
      "long" -> "The command is too long to show in full. Allow is off here; review it on your phone."
      "review" -> "Review on your phone."
      "question" -> "Answer on your phone."
      else -> null
    }
}

/** Why a control is unavailable. The phone sends only the code. */
data class Capability(val available: Boolean, val reason: String? = null)

data class Capabilities(
  val voiceNotes: Capability,
  val approvals: Capability,
  val queuedSend: Capability,
  val liveCalls: Capability,
)

data class Snapshot(
  val sessionId: String,
  val updatedAt: Long,
  val expiresAt: Long,
  val total: Int,
  val chats: List<Chat>,
  val asks: List<Ask> = emptyList(),
  val quickAsks: List<String> = emptyList(),
  val accent: String? = null,
  val capabilities: Capabilities? = null,
  /** Null from an older phone app, or until it has read its Bots. */
  val bots: List<Bot>? = null,
  val botsTotal: Int = 0,
  val asksTotal: Int = 0,
  val hasRequests: Boolean = false,
  val voiceBytes: Int? = null,
  val phoneActive: Boolean? = null,
  val awayActions: Boolean = false,
) {
  /** The empty snapshot a phone sends to remove what it shared. */
  val isRetirement: Boolean get() = updatedAt == 0L && expiresAt == 0L && chats.isEmpty()

  val allowsActions: Boolean get() = phoneActive != false || awayActions

  private val bounded: Boolean
    get() = chats.size <= 20 && chats.map { it.id }.toSet().size == chats.size &&
      (bots?.size ?: 0) <= MAX_BOTS && asks.size <= MAX_ASKS && quickAsks.size <= 6

  /** Current enough to act on. */
  fun fresh(now: Long): Boolean =
    updatedAt <= now + 5_000 && expiresAt > now && expiresAt <= now + 90_000 && bounded

  /** Worth showing, read-only, even after it stops being fresh. */
  fun wellFormed(now: Long): Boolean =
    updatedAt > 0 && updatedAt <= now + 5_000 && expiresAt > updatedAt &&
      expiresAt <= updatedAt + 90_000 && bounded

  /** Old status stays readable for a day, then is dropped. */
  fun retained(now: Long): Boolean = now - updatedAt <= RETAINED_MS

  /** The chat a note goes to: its agent row, or a Bot's chat older than the agent list holds. */
  fun conversation(id: String): Chat? {
    chats.find { it.conversationId == id }?.let { return it }
    val bot = bots?.find { it.chat?.conversationId == id } ?: return null
    val chat = bot.chat ?: return null
    val status = when (bot.state) {
      "needsYou" -> "needsInput"
      "attention" -> "error"
      "ready" -> "ready"
      "working" -> "working"
      else -> "idle"
    }
    return Chat(
      id = chat.targetId, conversationId = chat.conversationId, title = bot.name,
      computer = bot.computer, status = status, pending = chat.pending,
      queueResult = chat.queueResult,
    )
  }

  fun holds(chat: Chat): Boolean = conversation(chat.conversationId)?.id == chat.id

  /** Attention first, then the phone's own order. */
  val ordered: List<Chat> get() = chats.sortedBy { it.attentionRank }

  fun count(status: String): Int = chats.count { it.status == status }
}

/** What a received snapshot does to the one on screen. Null means nothing is shown. */
fun nextSnapshot(current: Snapshot?, incoming: Snapshot, now: Long): Snapshot? = when {
  incoming.isRetirement -> null
  !incoming.wellFormed(now) || !incoming.retained(now) -> current
  current != null && current.updatedAt > incoming.updatedAt -> current
  else -> incoming
}

fun newlyNeedsInput(previous: Snapshot?, next: Snapshot): Boolean {
  if (previous == null) return false
  val waiting = previous.chats.filter { it.status == "needsInput" }.map { it.conversationId }.toSet()
  return next.chats.any { it.status == "needsInput" && it.conversationId !in waiting }
}

// Parsing

private fun JSONObject.text(key: String): String? =
  if (has(key) && !isNull(key)) getString(key) else null

private fun JSONObject.time(key: String): Long? =
  if (has(key) && !isNull(key)) getLong(key) else null

private fun <T> JSONArray?.rows(limit: Int, read: (JSONObject) -> T): List<T> =
  if (this == null) emptyList() else (0 until minOf(length(), limit)).map { read(getJSONObject(it)) }

private fun JSONArray?.strings(limit: Int): List<String> =
  if (this == null) emptyList() else (0 until minOf(length(), limit)).map { getString(it) }

private fun pending(value: JSONObject?): Pending? =
  value?.let { Pending(it.getString("id"), it.getLong("expiresAt")) }

private fun capability(value: JSONObject) =
  Capability(value.getBoolean("available"), value.text("reason"))

private fun bot(row: JSONObject): Bot {
  val look = row.getJSONObject("look")
  return Bot(
    id = row.getString("id"),
    key = row.getString("key"),
    name = row.getString("name"),
    look = BotLook(
      kind = look.getString("kind"),
      color = if (look.has("color")) look.optInt("color") else null,
      colors = look.optJSONArray("colors").strings(3),
      rev = look.text("rev"),
      credit = look.text("credit"),
    ),
    state = row.getString("state"),
    waiting = row.optInt("waiting"),
    computer = row.optString("computer"),
    chat = row.optJSONObject("chat")?.let {
      BotChat(
        it.getString("targetId"), it.getString("conversationId"),
        pending(it.optJSONObject("pendingSend")), it.text("queueResult"),
      )
    },
  )
}

fun parseSnapshot(value: JSONObject): Snapshot? = try {
  if (value.getInt("version") != 1) null
  else {
    val chats = value.optJSONArray("agents").rows(20) { row ->
      val approval = row.optJSONObject("approval")
      Chat(
        id = row.getString("id"),
        conversationId = row.getString("conversationId"),
        title = row.getString("title"),
        computer = row.getString("computer"),
        project = row.optString("project"),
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
        pending = pending(row.optJSONObject("pendingSend")),
        queueResult = row.text("queueResult"),
      )
    }
    Snapshot(
      sessionId = value.getString("sessionId"),
      updatedAt = value.getLong("updatedAt"),
      expiresAt = value.getLong("expiresAt"),
      total = value.getInt("total"),
      chats = chats,
      asks = value.optJSONArray("requests").rows(MAX_ASKS) { row ->
        Ask(
          id = row.getString("id"),
          botKey = row.text("botKey"),
          botName = row.getString("botName"),
          title = row.getString("title"),
          summary = row.getString("summary"),
          command = row.text("command"),
          truncated = row.optBoolean("commandTruncated"),
          redacted = row.optBoolean("commandRedacted"),
          computer = row.getString("computer"),
          project = row.text("project"),
          askedAt = row.optLong("askedAt"),
          expiresAt = row.time("expiresAt"),
          allow = row.getBoolean("allow"),
          deny = row.getBoolean("deny"),
          blocked = row.text("blocked"),
        )
      },
      quickAsks = value.optJSONArray("quickAsks").strings(6),
      accent = value.text("accent"),
      capabilities = value.optJSONObject("capabilities")?.let {
        Capabilities(
          voiceNotes = capability(it.getJSONObject("voiceNotes")),
          approvals = capability(it.getJSONObject("approvals")),
          queuedSend = capability(it.getJSONObject("queuedSend")),
          liveCalls = capability(it.getJSONObject("liveCalls")),
        )
      },
      bots = value.optJSONArray("bots")?.rows(MAX_BOTS, ::bot),
      botsTotal = value.optInt("botsTotal"),
      asksTotal = value.optInt("requestsTotal"),
      hasRequests = value.has("requests"),
      voiceBytes = if (value.has("voiceBytes")) value.optInt("voiceBytes") else null,
      phoneActive = if (value.has("phoneActive")) value.optBoolean("phoneActive") else null,
      awayActions = value.optBoolean("awayActions"),
    )
  }
} catch (_: Exception) {
  null
}

// Replies

data class BotDetail(val id: String, val chatTitle: String, val reply: String, val updatedAt: Long)

data class Routine(val id: String, val name: String, val nextRunAt: Long?, val paused: Boolean)

data class RoutineRun(val status: String, val at: Long)

data class RoutineDetail(
  val id: String,
  val name: String,
  val nextRunAt: Long?,
  val paused: Boolean,
  val computer: String,
  val running: Boolean,
  val lastRun: RoutineRun?,
)

data class CallSummary(val id: String, val state: String)

data class Picture(val rev: String, val data: String)

data class Reply(
  val ok: Boolean,
  val code: String? = null,
  val snapshot: Snapshot? = null,
  val messageId: String? = null,
  val resolved: String? = null,
  val voiceId: String? = null,
  val text: String? = null,
  val queued: Pending? = null,
  val call: CallSummary? = null,
  val bot: BotDetail? = null,
  val picture: Picture? = null,
  val routines: List<Routine>? = null,
  val routine: RoutineDetail? = null,
)

fun parseReply(value: JSONObject): Reply? = try {
  Reply(
    ok = value.getBoolean("ok"),
    code = value.text("code"),
    snapshot = value.optJSONObject("snapshot")?.let(::parseSnapshot),
    messageId = value.text("messageId"),
    resolved = value.text("resolved"),
    voiceId = value.text("voiceId"),
    text = value.text("text"),
    queued = pending(value.optJSONObject("queued")),
    call = value.optJSONObject("call")?.let { CallSummary(it.getString("id"), it.getString("state")) },
    bot = value.optJSONObject("bot")?.let {
      BotDetail(
        it.getString("id"), it.getString("chatTitle"), it.getString("reply"),
        it.getLong("updatedAt"),
      )
    },
    picture = value.optJSONObject("picture")?.let {
      Picture(it.getString("rev"), it.getString("data"))
    },
    routines = value.optJSONArray("routines")?.rows(MAX_ROUTINES) {
      Routine(it.getString("id"), it.getString("name"), it.time("nextRunAt"), it.getBoolean("paused"))
    },
    routine = value.optJSONObject("routine")?.let {
      RoutineDetail(
        it.getString("id"), it.getString("name"), it.time("nextRunAt"), it.getBoolean("paused"),
        it.getString("computer"), it.getBoolean("running"),
        it.optJSONObject("lastRun")?.let { run -> RoutineRun(run.getString("status"), run.getLong("at")) },
      )
    },
  )
} catch (_: Exception) {
  null
}

/** Refusals made before anything was sent. Any other failure leaves the outcome unknown. */
private val REFUSED = setOf(
  "WATCH_APPROVAL_UNAVAILABLE", "WATCH_CONSENT_REQUIRED", "WATCH_BUSY",
  "WATCH_INVALID_REQUEST", "WATCH_LIMIT_REACHED", "WATCH_PHONE_UNAVAILABLE",
)

/** A Send the phone refused before dispatch, so the note can be tried again. */
val SEND_DENIED = setOf(
  "WATCH_TARGET_UNAVAILABLE", "WATCH_CONSENT_REQUIRED", "WATCH_BUSY", "WATCH_INVALID_REQUEST",
  "WATCH_LIMIT_REACHED", "WATCH_PHONE_UNAVAILABLE",
)

enum class Outcome { ALLOWED, DENIED, UNCONFIRMED }

/** Only a matching confirmation counts. Null means it was refused and can be tried again. */
fun answerOutcome(reply: Reply?, messageId: String, decision: String): Outcome? {
  if (reply != null && reply.ok && reply.messageId == messageId && reply.resolved == decision) {
    return if (decision == "allow") Outcome.ALLOWED else Outcome.DENIED
  }
  return if (reply?.code != null && reply.code in REFUSED) null else Outcome.UNCONFIRMED
}

enum class RunOutcome { STARTED, UNCONFIRMED }

/** Null when the phone said nothing was started. No answer leaves the run unconfirmed. */
fun runOutcome(reply: Reply?, messageId: String): RunOutcome? {
  if (reply != null && reply.ok && reply.messageId == messageId) return RunOutcome.STARTED
  val refused = setOf(
    "WATCH_ROUTINE_RUNNING", "WATCH_TARGET_UNAVAILABLE", "WATCH_CONSENT_REQUIRED", "WATCH_BUSY",
    "WATCH_INVALID_REQUEST", "WATCH_LIMIT_REACHED", "WATCH_PHONE_UNAVAILABLE",
  )
  return if (reply?.code != null && reply.code in refused) null else RunOutcome.UNCONFIRMED
}

data class Draft(
  val text: String = "",
  val messageId: String = java.util.UUID.randomUUID().toString(),
  /** Saved before sending, so a restart never replays a possibly delivered note. */
  val attempted: Boolean = false,
  val sent: Boolean = false,
) {
  val canSend: Boolean get() = !attempted && text.isNotBlank() && text.length <= MAX_NOTE
}

fun recovery(code: String?): String = when (code) {
  "WATCH_TARGET_UNAVAILABLE" -> "Refresh. This chat or its access changed."
  "WATCH_CONSENT_REQUIRED" -> "Sending from the watch is unavailable. Open Amble on your phone to continue."
  "WATCH_BUSY" -> "Another note is being sent. Wait, then try again."
  "WATCH_INVALID_REQUEST" -> "Keep your note under 2,000 characters. Update Amble on both devices if this continues."
  "WATCH_LIMIT_REACHED" -> "Open Amble on your phone to continue messaging."
  "WATCH_ROUTINE_RUNNING" -> "This routine is still running."
  "WATCH_APPROVAL_UNAVAILABLE" -> "Refresh. This request was answered or changed. Review it on your phone."
  "WATCH_VOICE_UNAVAILABLE" -> "Voice notes are unavailable right now. Check Voice and AI consent in Amble on your phone, or type your note."
  "WATCH_VOICE_FAILED" -> "Could not turn that into text. Record again or type your note."
  "WATCH_DELIVERY_UNKNOWN" -> "Delivery is unconfirmed. Check this chat on your phone before sending again."
  else -> "Open Amble on your phone and connect to your computer, then refresh."
}

fun capabilityReason(reason: String?): String? = when (reason) {
  "connection" -> "Connect to your computer on your phone."
  "permission" -> "This device needs workspace access on your computer."
  "consent" -> "Turn on third-party AI consent in Amble on your phone."
  "provider" -> "Set up a speech provider on your computer."
  "plan" -> "Your plan does not include this."
  "runtime" -> "The optional voice runtime is not installed on your computer."
  "background" -> "Turn on Run in background in this watch app."
  "phone" -> "Open Amble on your phone to do this."
  "unavailable" -> "Not available in this build."
  else -> null
}

// Voice

sealed interface VoiceState {
  data object Idle : VoiceState
  data object Starting : VoiceState
  data class Recording(val since: Long) : VoiceState
  data object Sending : VoiceState
  data class Failed(val message: String) : VoiceState

  val busy: Boolean get() = this is Starting || this is Recording || this is Sending
}

enum class VoiceScene { KEEP, FINISH, CANCEL }

/** A recording that leaves the screen is turned into text. The text only fills the draft. */
fun voiceSceneAction(
  state: VoiceState, background: Boolean, inCall: Boolean, askingMicrophone: Boolean,
): VoiceScene = when (state) {
  VoiceState.Starting -> if (askingMicrophone) VoiceScene.KEEP else VoiceScene.CANCEL
  is VoiceState.Recording ->
    if (inCall) { if (background) VoiceScene.CANCEL else VoiceScene.KEEP } else VoiceScene.FINISH
  else -> VoiceScene.KEEP
}

/** Joins waiting chunks into one message of at most `limit` bytes. The first always goes. */
fun takeVoiceMessage(queue: ArrayDeque<ByteArray>, limit: Int): ByteArray {
  var message = queue.removeFirst()
  while (queue.isNotEmpty() && message.size + queue.first().size <= limit) {
    message += queue.removeFirst()
  }
  return message
}

fun durationText(millis: Long): String {
  val whole = minOf(maxOf((millis + 500) / 1000, 1), 1_000_000)
  if (whole < 60) return if (whole == 1L) "1 second" else "$whole seconds"
  val minutes = whole / 60
  return if (minutes == 1L) "1 minute" else "$minutes minutes"
}

/** What stopped, how long it ran. Recorded audio is discarded. */
data class Failure(val conversation: String, val title: String, val detail: String)

fun failureSummary(conversation: String, transcription: Boolean, millis: Long?, code: String?): Failure {
  val detail = when (code) {
    "WATCH_VOICE_FAILED", "WATCH_VOICE_UNAVAILABLE" -> "Could not turn that into text. Nothing was sent."
    "WATCH_TARGET_UNAVAILABLE" -> "This chat or its access changed. Nothing was sent."
    "WATCH_CONSENT_REQUIRED" -> "Sending from the watch is unavailable. Nothing was sent."
    "WATCH_BUSY" -> "The chat was busy. Nothing was sent."
    "WATCH_PHONE_UNAVAILABLE" -> "Your phone did not answer. Nothing was sent."
    "AUDIO_INTERRUPTED" -> "The audio session stopped. Nothing was sent."
    "MIC_DENIED" -> "The microphone is not allowed. Nothing was sent."
    "MIC_UNAVAILABLE" -> "The microphone is unavailable. Nothing was sent."
    "EMPTY_RECORDING" -> "Nothing was recorded."
    else -> "Recording stopped. Nothing was sent."
  }
  val title = when {
    transcription -> "Your recording was not turned into text."
    millis != null -> "Recording stopped after ${durationText(millis)}."
    else -> "Recording did not start."
  }
  return Failure(conversation, title, detail)
}

/** What to say aloud after a note was sent, or null to keep waiting. */
fun spokenLine(chat: Chat, baseline: String): String? = when (chat.status) {
  "working" -> null
  "needsInput" -> "Amble needs your input."
  "error" -> "Something went wrong."
  else -> chat.latestReply.takeIf { it.isNotEmpty() && it != baseline }
}

// Calls

data class CallInfo(
  val id: String,
  val title: String,
  val state: String,
  val startedAt: Long = 0,
  val botKey: String? = null,
)

fun parseCall(json: String): CallInfo? = try {
  if (json.toByteArray().size > 8_000) null
  else JSONObject(json).let {
    CallInfo(
      it.getString("id"), it.getString("title"), it.getString("state"),
      it.optLong("startedAt"), it.text("botKey"),
    )
  }
} catch (_: Exception) {
  null
}

/** The phone drops an unanswered ring after this long. */
const val RING_MS = 30_000L

/** How long a received ring should still show, or null when it arrived too late. */
fun ringRemaining(startedAt: Long, now: Long): Long? {
  if (startedAt <= 0) return RING_MS
  val remaining = RING_MS - maxOf(0, now - startedAt)
  return remaining.takeIf { it > 0 }
}

data class CallAttempt(
  val id: String = java.util.UUID.randomUUID().toString(),
  val conversation: String,
  val title: String,
  val botKey: String? = null,
  val reason: String? = null,
)

/** One line of the current call's transcript. Kept only in memory. */
data class CallTurn(val person: Boolean, val text: String)

fun callTranscript(turns: List<CallTurn>, turn: CallTurn, limit: Int = 100): List<CallTurn> {
  val line = turn.copy(text = turn.text.trim())
  if (line.text.isEmpty() || turns.lastOrNull() == line) return turns
  return (turns + line).takeLast(limit)
}

/** The newest whole words of a caption, so the words being said now stay on screen. */
fun newestWords(text: String, limit: Int): String {
  val trimmed = text.trim()
  if (limit <= 0 || trimmed.length <= limit) return trimmed
  val tail = trimmed.takeLast(limit)
  val space = tail.indexOf(' ')
  return "..." + if (space < 0) tail else tail.substring(space + 1)
}

data class EndedCall(
  val who: String,
  val botKey: String?,
  val conversation: String,
  val durationMs: Long?,
  val discardedRecording: Boolean,
) {
  val title: String
    get() = durationMs?.let { "Call ended after ${durationText(it)}." } ?: "Call ended."
}

// Pictures

fun pictureRev(rev: String?): String? =
  rev?.takeIf { it.length == 16 && it.all { c -> c in "0123456789abcdef" } }

data class PictureFile(val rev: String, val bytes: Long, val modified: Long)

/** First those no Bot uses, then the oldest, until within 40 files and 2 MB. */
fun picturesToDelete(
  files: List<PictureFile>, used: Set<String>, maxFiles: Int = 40, maxBytes: Long = 2L * 1024 * 1024,
): List<String> {
  val delete = files.filter { it.rev !in used }.map { it.rev }.toMutableList()
  val kept = ArrayDeque(files.filter { it.rev in used }.sortedBy { it.modified })
  var bytes = kept.sumOf { it.bytes }
  while (kept.isNotEmpty() && (kept.size > maxFiles || bytes > maxBytes)) {
    val oldest = kept.removeFirst()
    bytes -= oldest.bytes
    delete.add(oldest.rev)
  }
  return delete
}
