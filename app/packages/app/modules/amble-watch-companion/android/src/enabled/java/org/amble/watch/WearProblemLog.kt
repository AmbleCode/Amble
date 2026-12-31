package org.amble.watch

import android.content.Context
import android.net.Uri
import java.io.File

private const val MAX_LOG_BYTES = 4_194_304
private const val MAX_BATCH_BYTES = 60_000

/**
 * The watch problem log on the phone, as PhoneWatchProblemLog does on the iPhone: metadata lines
 * the watch sends, at most 4 MB, read and shared from Amble's watch settings.
 */
object WearProblemLog {
  private fun file(context: Context) = File(context.filesDir, "amble-watch/problem-log.jsonl")

  private fun read(context: Context): String =
    file(context).takeIf { it.exists() }?.readText().orEmpty()

  /** The newest whole lines within a byte limit. */
  private fun tail(text: String, limit: Int): String {
    val bytes = text.toByteArray()
    if (bytes.size <= limit) return text
    val kept = String(bytes, bytes.size - limit, limit, Charsets.UTF_8)
    val newline = kept.indexOf('\n')
    return if (newline < 0) "" else kept.substring(newline + 1)
  }

  @Synchronized
  fun append(context: Context, batch: String): Boolean = runCatching {
    if (batch.toByteArray().size > MAX_BATCH_BYTES) return false
    val lines = batch.lines().filter { it.isNotBlank() }.joinToString("") { "$it\n" }
    val target = file(context)
    target.parentFile?.mkdirs()
    target.writeText(tail(read(context) + lines, MAX_LOG_BYTES))
  }.isSuccess

  @Synchronized
  fun preview(context: Context): String = tail(read(context), MAX_BATCH_BYTES)

  @Synchronized
  fun export(context: Context): String? {
    val text = read(context)
    if (text.isEmpty()) return null
    val target = File(context.cacheDir, "amble-watch-problem-log.jsonl")
    return runCatching {
      target.writeText(text)
      Uri.fromFile(target).toString()
    }.getOrNull()
  }

  @Synchronized
  fun clear(context: Context) {
    file(context).delete()
  }
}
