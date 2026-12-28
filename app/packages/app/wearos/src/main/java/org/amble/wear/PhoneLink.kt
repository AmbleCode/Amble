package org.amble.wear

import android.content.Context
import android.net.Uri
import com.google.android.gms.wearable.CapabilityClient
import com.google.android.gms.wearable.DataClient
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject

private const val SNAPSHOT_PATH = "/amble/snapshot"

private fun parse(data: ByteArray?): Snapshot? =
  data?.let { runCatching { JSONObject(String(it, Charsets.UTF_8)) }.getOrNull() }?.let(::parseSnapshot)

/** The watch holds no sign-in or key. Everything goes through Amble on the paired phone. */
class PhoneLink(context: Context) {
  private val data = Wearable.getDataClient(context)
  private val messages = Wearable.getMessageClient(context)
  private val capabilities = Wearable.getCapabilityClient(context)

  /** Calls back for each snapshot the phone publishes while this is registered. */
  fun listener(receive: (Snapshot) -> Unit) = DataClient.OnDataChangedListener { events ->
    for (event in events) {
      if (event.type != DataEvent.TYPE_CHANGED || event.dataItem.uri.path != SNAPSHOT_PATH) continue
      parse(event.dataItem.data)?.let(receive)
    }
  }

  fun add(listener: DataClient.OnDataChangedListener) {
    data.addListener(listener)
  }

  fun remove(listener: DataClient.OnDataChangedListener) {
    data.removeListener(listener)
  }

  /** The last snapshot the phone left, which may be old. */
  suspend fun last(): Snapshot? = try {
    val items = data.getDataItems(Uri.parse("wear://*$SNAPSHOT_PATH")).await()
    try {
      items.mapNotNull { parse(it.data) }.maxByOrNull { it.updatedAt }
    } finally {
      items.release()
    }
  } catch (error: CancellationException) {
    throw error
  } catch (_: Exception) {
    null
  }

  /**
   * One request and its reply, to a nearby phone only. A reply of null means no answer came, so
   * whether anything happened is unknown. Nothing is ever sent again by itself.
   */
  suspend fun request(body: JSONObject): JSONObject? = try {
    val phone = capabilities.getCapability("amble_phone_app", CapabilityClient.FILTER_REACHABLE)
      .await().nodes.firstOrNull { it.isNearby }
    if (phone == null) {
      JSONObject().put("ok", false).put("code", "WATCH_PHONE_UNAVAILABLE")
    } else {
      withTimeoutOrNull(25_000) {
        val reply = messages.sendRequest(phone.id, "/amble/request", body.toString().toByteArray())
          .await()
        JSONObject(String(reply, Charsets.UTF_8))
      }
    }
  } catch (error: CancellationException) {
    throw error
  } catch (_: Exception) {
    null
  }
}
