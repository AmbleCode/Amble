package org.amble.wear

import java.io.File
import java.util.UUID
import org.json.JSONObject

/**
 * Metadata-only events: a kind, a code, counts and durations. A note, title, path, command or
 * audio has no field here. As watchos/WatchProblemLog.swift.
 */
data class ProblemEvent(
  val at: Long,
  val kind: String,
  val code: String? = null,
  val count: Int? = null,
  val bytes: Int? = null,
  val durationMs: Long? = null,
) {
  val summary: String
    get() = listOfNotNull(
      kind, code, count?.let { "count $it" }, bytes?.let { "$it bytes" }, durationMs?.let { "$it ms" },
    ).joinToString(" ")

  fun line(): String? {
    if (at < 0 || kind !in KINDS || (code != null && !CODE.matches(code))) return null
    if (listOf(count?.toLong(), bytes?.toLong(), durationMs).any { it != null && (it < 0 || it > MAX_METRIC) }) return null
    return JSONObject().put("at", at).put("kind", kind).apply {
      code?.let { put("code", it) }
      count?.let { put("count", it) }
      bytes?.let { put("bytes", it) }
      durationMs?.let { put("durationMs", it) }
    }.toString()
  }

  companion object {
    private const val MAX_METRIC = 1_000_000_000L
    private val CODE = Regex("^[A-Z][A-Z0-9_]{2,47}$")
    val KINDS = setOf("link", "snapshot", "voice", "approval", "send", "queue", "call", "background", "failure")

    fun parse(line: String): ProblemEvent? = try {
      val value = JSONObject(line)
      val allowed = setOf("at", "kind", "code", "count", "bytes", "durationMs")
      if (value.keys().asSequence().any { it !in allowed }) null
      else ProblemEvent(
        value.getLong("at"), value.getString("kind"),
        if (value.has("code")) value.getString("code") else null,
        if (value.has("count")) value.getInt("count") else null,
        if (value.has("bytes")) value.getInt("bytes") else null,
        if (value.has("durationMs")) value.getLong("durationMs") else null,
      ).takeIf { it.line() != null }
    } catch (_: Exception) {
      null
    }

    /** A sentence for one call event, or null for another kind. */
    fun callText(event: ProblemEvent): String? = if (event.kind != "call") null else when (event.code) {
      "START" -> "Call started"
      "RING" -> "Incoming call"
      "RING_LATE" -> "Late ring ignored"
      "RING_EXPIRED" -> "Missed call"
      "ANSWERED" -> "Call answered"
      "DECLINED" -> "Call declined"
      "CANCELLED" -> "Call cancelled"
      "ENDED" -> event.durationMs?.let { "Call ended after ${durationText(it)}" } ?: "Call ended"
      "FAILED" -> "Call could not connect"
      "ON_OPEN" -> "Call started when Amble opened"
      "REQUESTED" -> "Call requested"
      "REQUEST_UNAVAILABLE" -> "Call unavailable"
      "REQUEST_EXPIRED" -> "Call request expired"
      "NO_TARGET" -> "No Bot chat to call"
      else -> null
    }
  }
}

data class LogBatch(val id: String, val text: String)

/** About 1 MB of events, handed to the phone in batches kept until the phone confirms them. */
class ProblemLog(
  private val file: File,
  private val maxBytes: Int = 1_048_576,
  private val maxEvents: Int = 20_000,
) {
  private data class Entry(val id: Long, val line: String)

  private val entries = ArrayList<Entry>()
  private val inFlight = HashMap<String, Set<Long>>()
  private var nextId = 0L

  init {
    runCatching { file.takeIf { it.exists() }?.readLines()?.filter { it.isNotBlank() }?.forEach(::append) }
  }

  private fun append(line: String) {
    entries.add(Entry(nextId++, line))
  }

  private fun waiting(): List<Entry> {
    val sending = inFlight.values.flatten().toSet()
    return entries.filter { it.id !in sending }
  }

  val count: Int @Synchronized get() = entries.size

  val shouldSendNow: Boolean
    @Synchronized get() = waiting().let { pending ->
      pending.size >= 50 || pending.sumOf { it.line.toByteArray().size + 1 } >= 32_000
    }

  @Synchronized
  fun record(event: ProblemEvent) {
    val line = event.line() ?: return
    append(line)
    var bytes = entries.sumOf { it.line.toByteArray().size + 1 }
    var drop = 0
    while (drop < entries.size && (bytes > maxBytes || entries.size - drop > maxEvents)) {
      bytes -= entries[drop].line.toByteArray().size + 1
      drop++
    }
    entries.subList(0, drop).clear()
    save()
  }

  /** The newest events first. */
  @Synchronized
  fun recent(limit: Int): List<ProblemEvent> =
    entries.takeLast(limit).asReversed().mapNotNull { ProblemEvent.parse(it.line) }

  @Synchronized
  fun nextBatch(limit: Int = 40_000): LogBatch? {
    val selected = ArrayList<Entry>()
    var size = 0
    for (entry in waiting()) {
      val bytes = entry.line.toByteArray().size + 1
      if (size + bytes > limit) break
      selected.add(entry)
      size += bytes
    }
    if (selected.isEmpty()) return null
    val batch = LogBatch(UUID.randomUUID().toString(), selected.joinToString("\n") { it.line })
    inFlight[batch.id] = selected.map { it.id }.toSet()
    return batch
  }

  @Synchronized
  fun acknowledge(id: String) {
    val sent = inFlight.remove(id) ?: return
    entries.removeAll { it.id in sent }
    save()
  }

  @Synchronized
  fun requeue(id: String) {
    inFlight.remove(id)
  }

  @Synchronized
  fun clear(kind: String? = null) {
    if (kind == null) {
      entries.clear()
      inFlight.clear()
    } else {
      entries.removeAll { ProblemEvent.parse(it.line)?.kind == kind }
    }
    save()
  }

  private fun save() {
    runCatching { file.writeText(entries.joinToString("\n") { it.line }) }
  }
}
