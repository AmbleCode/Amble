package org.amble.preview

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.Promise
import java.net.Inet4Address

/** Bounded DNS-SD browser for the existing Amble client module. */
class AmbleHostBrowser(private val context: Context) {
  private val handler = Handler(Looper.getMainLooper())
  private val manager = context.getSystemService(Context.NSD_SERVICE) as NsdManager
  private var listener: NsdManager.DiscoveryListener? = null
  private var promise: Promise? = null
  private var generation = 0
  private var resolving = false
  private val waiting = ArrayDeque<NsdServiceInfo>()
  private val hosts = linkedMapOf<String, Map<String, Any>>()
  private val seen = mutableSetOf<String>()
  private val deadline = Runnable { stop() }
  /** Streams each resolved host so the client does not wait for the deadline. */
  var onUpdate: ((List<Map<String, Any>>) -> Unit)? = null

  fun start(pending: Promise) {
    stop()
    promise = pending
    val current = generation
    val discovery = object : NsdManager.DiscoveryListener {
      override fun onDiscoveryStarted(type: String) {}
      override fun onDiscoveryStopped(type: String) {}
      override fun onStartDiscoveryFailed(type: String, code: Int) {
        handler.post { if (current == generation) stop(true) }
      }
      override fun onStopDiscoveryFailed(type: String, code: Int) {}
      override fun onServiceLost(service: NsdServiceInfo) {
        handler.post {
          if (current == generation && hosts.remove(service.serviceName) != null) {
            onUpdate?.invoke(hosts.values.toList())
          }
        }
      }
      override fun onServiceFound(service: NsdServiceInfo) {
        handler.post {
          if (current == generation && seen.size < 32 && seen.add(service.serviceName)) {
            waiting.add(service)
            resolveNext(current)
          }
        }
      }
    }
    listener = discovery
    try {
      manager.discoverServices("_originai._tcp.", NsdManager.PROTOCOL_DNS_SD, discovery)
      handler.postDelayed(deadline, 6000)
    } catch (_: Exception) {
      stop(true)
    }
  }

  @Suppress("DEPRECATION")
  private fun resolveNext(current: Int) {
    if (resolving || waiting.isEmpty() || current != generation) return
    resolving = true
    val service = waiting.removeFirst()
    try {
      manager.resolveService(service, object : NsdManager.ResolveListener {
        override fun onResolveFailed(info: NsdServiceInfo, code: Int) {
          handler.post {
            if (current == generation) {
              resolving = false
              resolveNext(current)
            }
          }
        }

        override fun onServiceResolved(info: NsdServiceInfo) {
          handler.post {
            if (current != generation) return@post
            val transport = info.attributes["transport"]?.toString(Charsets.UTF_8)
            val address = info.host
            if (
              address is Inet4Address &&
                info.port in 1..65535 &&
                (transport == "http" || transport == "https")
            ) {
              hosts[info.serviceName] =
                mapOf(
                  "name" to (info.attributes["name"]?.toString(Charsets.UTF_8) ?: info.serviceName),
                  "address" to address.hostAddress.orEmpty(),
                  "port" to info.port,
                  "transport" to transport,
                  "platform" to (info.attributes["platform"]?.toString(Charsets.UTF_8) ?: ""),
                )
              onUpdate?.invoke(hosts.values.toList())
            }
            resolving = false
            resolveNext(current)
          }
        }
      })
    } catch (_: Exception) {
      resolving = false
      resolveNext(current)
    }
  }

  fun stop(failed: Boolean = false) {
    generation++
    handler.removeCallbacks(deadline)
    listener?.let { try { manager.stopServiceDiscovery(it) } catch (_: Exception) {} }
    listener = null
    val pending = promise
    promise = null
    if (failed) {
      pending?.reject(
        "NET_DISCOVERY_BLOCKED",
        "Nearby computer search is unavailable. Check local network permission.",
        null,
      )
    } else {
      pending?.resolve(hosts.values.toList())
    }
    waiting.clear()
    hosts.clear()
    seen.clear()
    resolving = false
  }
}
