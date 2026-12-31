package org.amble.wear

import android.content.Context
import android.net.Uri
import com.google.android.gms.wearable.CapabilityClient
import com.google.android.gms.wearable.DataClient
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.MessageClient
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject

const val SNAPSHOT_PATH = "/amble/snapshot"
const val CALL_PATH = "/amble/call"

fun parseSnapshotBytes(data: ByteArray?): Snapshot? =
  data?.let { runCatching { JSONObject(String(it, Charsets.UTF_8)) }.getOrNull() }?.let(::parseSnapshot)

/** The watch holds no sign-in or key. Everything goes through Amble on the paired phone. */
class PhoneLink(context: Context) {
  private val data = Wearable.getDataClient(context)
  private val messages = Wearable.getMessageClient(context)
  private val capabilities = Wearable.getCapabilityClient(context)
  private var listening = false

  /** What the phone publishes and rings while the app runs, and whether a phone is near. */
  fun listen(snapshot: (Snapshot) -> Unit, call: (String) -> Unit, reachable: (Boolean) -> Unit) {
    if (listening) return
    listening = true
    data.addListener(
      DataClient.OnDataChangedListener { events ->
        for (event in events) {
          if (event.type != DataEvent.TYPE_CHANGED || event.dataItem.uri.path != SNAPSHOT_PATH) continue
          parseSnapshotBytes(event.dataItem.data)?.let(snapshot)
        }
      },
    )
    messages.addListener(
      MessageClient.OnMessageReceivedListener { event ->
        if (event.path == CALL_PATH) call(String(event.data, Charsets.UTF_8))
      },
    )
    capabilities.addListener(
      CapabilityClient.OnCapabilityChangedListener { info -> reachable(info.nodes.any { it.isNearby }) },
      PHONE,
    )
  }

  /** The last snapshot the phone left, which may be old. */
  suspend fun last(): Snapshot? = try {
    val items = data.getDataItems(Uri.parse("wear://*$SNAPSHOT_PATH")).await()
    try {
      items.mapNotNull { parseSnapshotBytes(it.data) }.maxByOrNull { it.updatedAt }
    } finally {
      items.release()
    }
  } catch (error: CancellationException) {
    throw error
  } catch (_: Exception) {
    null
  }

  private suspend fun phone() =
    capabilities.getCapability(PHONE, CapabilityClient.FILTER_REACHABLE).await().nodes.firstOrNull { it.isNearby }

  suspend fun reachable(): Boolean = try {
    phone() != null
  } catch (error: CancellationException) {
    throw error
  } catch (_: Exception) {
    false
  }

  /**
   * One request and its reply, to a nearby phone only. A reply of null means no answer came, so
   * whether anything happened is unknown. Nothing is ever sent again by itself.
   */
  suspend fun request(body: JSONObject): Reply? = try {
    val node = phone()
    if (node == null) {
      Reply(ok = false, code = "WATCH_PHONE_UNAVAILABLE")
    } else {
      withTimeoutOrNull(25_000) {
        val reply = messages.sendRequest(node.id, "/amble/request", body.toString().toByteArray()).await()
        if (reply.size > MAX_MESSAGE_BYTES) null
        else parseReply(JSONObject(String(reply, Charsets.UTF_8)))
      }
    }
  } catch (error: CancellationException) {
    throw error
  } catch (_: Exception) {
    null
  }

  /** A batch of the problem log. True once the phone has stored it. */
  suspend fun sendLog(text: String): Boolean = try {
    val node = phone()
    node != null && withTimeoutOrNull(25_000) {
      String(messages.sendRequest(node.id, "/amble/log", text.toByteArray()).await()) == "ok"
    } == true
  } catch (error: CancellationException) {
    throw error
  } catch (_: Exception) {
    false
  }

  private companion object {
    const val PHONE = "amble_phone_app"
  }
}
