package org.amble.watch

import android.content.Context
import com.google.android.gms.tasks.Tasks
import com.google.android.gms.wearable.CapabilityClient
import com.google.android.gms.wearable.PutDataRequest
import com.google.android.gms.wearable.Wearable
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.TimeUnit

private const val SNAPSHOT_PATH = "/amble/snapshot"
private const val MAX_BYTES = 48_000
private const val MAX_CALL_BYTES = 8_000
private const val RETIRED = "{\"version\":1,\"sessionId\":\"00000000-0000-4000-8000-000000000000\"," +
  "\"updatedAt\":0,\"expiresAt\":0,\"total\":0,\"agents\":[]}"

/** The phone end of the Wear OS link: the same surface the iPhone module gives JavaScript. */
class AmbleWatchCompanionModule : Module() {
  private var lastSnapshotAt = 0L

  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private fun publish(value: String) {
    val bytes = value.toByteArray()
    if (bytes.size > MAX_BYTES) return
    // One data item, replaced each time, so no backlog builds up on the watch.
    val request = PutDataRequest.create(SNAPSHOT_PATH).setData(bytes).setUrgent()
    Wearable.getDataClient(context).putDataItem(request)
  }

  /** A ring or its end, to every nearby watch. One that is away hears nothing: a ring is brief. */
  private fun ring(value: String) {
    val bytes = value.toByteArray()
    if (bytes.size > MAX_CALL_BYTES) return
    Wearable.getCapabilityClient(context)
      .getCapability("amble_watch_app", CapabilityClient.FILTER_REACHABLE)
      .addOnSuccessListener { info ->
        for (node in info.nodes) Wearable.getMessageClient(context).sendMessage(node.id, "/amble/call", bytes)
      }
  }

  private fun status(): Map<String, Any> {
    fun <T> read(block: () -> com.google.android.gms.tasks.Task<T>): T? =
      try {
        Tasks.await(block(), 3, TimeUnit.SECONDS)
      } catch (_: Exception) {
        null
      }
    val nodes = read { Wearable.getNodeClient(context).connectedNodes }
    val watches = read {
      Wearable.getCapabilityClient(context)
        .getCapability("amble_watch_app", CapabilityClient.FILTER_ALL)
    }?.nodes.orEmpty()
    return mapOf(
      "supported" to (nodes != null),
      "paired" to (!nodes.isNullOrEmpty() || watches.isNotEmpty()),
      "installed" to watches.isNotEmpty(),
      "reachable" to watches.any { it.isNearby },
      "lastSnapshotAt" to lastSnapshotAt,
    )
  }

  override fun definition() = ModuleDefinition {
    Name("AmbleWatchCompanion")
    Events("onRequest", "onStatus")

    AsyncFunction("start") {
      WearRequests.attach { id, request ->
        sendEvent("onRequest", mapOf("requestId" to id, "request" to request))
      }
    }
    AsyncFunction("publish") { snapshot: String ->
      publish(snapshot)
      lastSnapshotAt = System.currentTimeMillis()
    }
    AsyncFunction("reply") { id: String, response: String -> WearRequests.reply(id, response) }
    AsyncFunction("stop") {
      WearRequests.detach()
      publish(RETIRED)
    }
    AsyncFunction("getStatus") { status() }

    AsyncFunction("ring") { payload: String -> ring(payload) }
    // Android needs no extra background time for a waiting note.
    AsyncFunction("holdForPending") { _: Boolean -> }
    AsyncFunction("getProblemLog") { WearProblemLog.preview(context) }
    AsyncFunction("exportProblemLog") { WearProblemLog.export(context) }
    AsyncFunction("clearProblemLog") { WearProblemLog.clear(context) }

    OnDestroy { WearRequests.detach() }
  }
}
