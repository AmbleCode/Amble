package org.amble.watch

import android.os.Handler
import android.os.Looper
import com.google.android.gms.tasks.Task
import com.google.android.gms.tasks.Tasks
import com.google.android.gms.tasks.TaskCompletionSource
import com.google.android.gms.wearable.WearableListenerService
import java.util.UUID

// The phone budgets a snapshot at 48,000 bytes, and the reply that carries it adds a few more.
private const val MAX_BYTES = 49_000
private const val MAX_REQUEST_BYTES = 48_000
private const val MAX_PENDING = 8
private const val ANSWER_MS = 20_000L

private fun failure(code: String) = "{\"ok\":false,\"code\":\"$code\"}".toByteArray()

/** Watch requests waiting for JavaScript. Nothing is queued for later or sent again. */
object WearRequests {
  private val pending = HashMap<String, TaskCompletionSource<ByteArray>>()
  private val main = Handler(Looper.getMainLooper())
  private var receive: ((String, String) -> Unit)? = null

  @Synchronized
  fun attach(receiver: (String, String) -> Unit) {
    receive = receiver
  }

  @Synchronized
  fun detach() {
    receive = null
    for (id in pending.keys.toList()) finish(id, failure("WATCH_DELIVERY_UNKNOWN"))
  }

  @Synchronized
  fun accept(data: ByteArray): Task<ByteArray> {
    val source = TaskCompletionSource<ByteArray>()
    val receiver = receive
    // Amble is not running here, so the request reaches nothing and nothing is done with it.
    if (receiver == null || pending.size >= MAX_PENDING || data.size > MAX_REQUEST_BYTES) {
      source.setResult(failure("WATCH_PHONE_UNAVAILABLE"))
      return source.task
    }
    val id = UUID.randomUUID().toString()
    pending[id] = source
    main.postDelayed({ finish(id, failure("WATCH_DELIVERY_UNKNOWN")) }, ANSWER_MS)
    receiver(id, String(data, Charsets.UTF_8))
    return source.task
  }

  fun reply(id: String, response: String) {
    val bytes = response.toByteArray()
    finish(id, if (bytes.size <= MAX_BYTES) bytes else failure("WATCH_PHONE_UNAVAILABLE"))
  }

  @Synchronized
  private fun finish(id: String, response: ByteArray) {
    pending.remove(id)?.trySetResult(response)
  }
}

class AmbleWearListenerService : WearableListenerService() {
  override fun onRequest(nodeId: String, path: String, request: ByteArray): Task<ByteArray>? =
    when (path) {
      "/amble/request" -> WearRequests.accept(request)
      // Stored here, so the log arrives even while Amble is not running.
      "/amble/log" -> Tasks.forResult(
        (if (WearProblemLog.append(this, String(request, Charsets.UTF_8))) "ok" else "no").toByteArray(),
      )
      else -> null
    }
}
