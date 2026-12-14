package org.amble.assistant

import android.os.SystemClock

/** The one waiting gesture. Held in memory, so only this app's own activity can set it. */
internal object AssistantRequests {
  private var requestedAt: Long? = null

  @Volatile
  var listener: (() -> Unit)? = null

  fun add() {
    synchronized(this) { requestedAt = SystemClock.elapsedRealtime() }
    listener?.invoke()
  }

  /** Milliseconds since the gesture, once. */
  fun take(): Long? = synchronized(this) {
    val at = requestedAt ?: return null
    requestedAt = null
    SystemClock.elapsedRealtime() - at
  }
}
