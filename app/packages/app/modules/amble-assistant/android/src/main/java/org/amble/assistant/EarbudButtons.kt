package org.amble.assistant

import android.content.Context
import android.content.Intent
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.KeyEvent

private const val TAP_WINDOW_MS = 450L

/**
 * Counts earbud taps while a call is live. Counting happens here because JavaScript timers stop
 * when the app leaves the front.
 */
internal class EarbudButtons(
  private val context: Context,
  private val onTaps: (Int) -> Unit,
) {
  private val handler = Handler(Looper.getMainLooper())
  private var session: MediaSession? = null
  private var taps = 0
  private val report = Runnable {
    val count = taps
    taps = 0
    if (count == 1 || count == 2) onTaps(count)
  }

  fun start() {
    handler.post {
      // The sender of a press can only be read from Android 9.
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P || session != null) return@post
      val next = MediaSession(context, "AmbleVoiceCall")
      next.setCallback(object : MediaSession.Callback() {
        override fun onMediaButtonEvent(mediaButtonIntent: Intent): Boolean {
          if (!isSystemCaller(context, next.currentControllerInfo.packageName)) return true
          @Suppress("DEPRECATION")
          val event = mediaButtonIntent.getParcelableExtra<KeyEvent>(Intent.EXTRA_KEY_EVENT)
            ?: return false
          return press(event)
        }
      }, handler)
      next.setPlaybackState(
        PlaybackState.Builder()
          .setActions(
            PlaybackState.ACTION_PLAY_PAUSE or PlaybackState.ACTION_PLAY or
              PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_SKIP_TO_NEXT,
          )
          .setState(PlaybackState.STATE_PLAYING, PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f)
          .build(),
      )
      next.isActive = true
      session = next
    }
  }

  fun stop() {
    handler.post {
      handler.removeCallbacks(report)
      taps = 0
      session?.release()
      session = null
    }
  }

  private fun press(event: KeyEvent): Boolean {
    val single = when (event.keyCode) {
      KeyEvent.KEYCODE_HEADSETHOOK,
      KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE,
      KeyEvent.KEYCODE_MEDIA_PLAY,
      KeyEvent.KEYCODE_MEDIA_PAUSE -> true
      // Many earbuds send "next" themselves for a double tap.
      KeyEvent.KEYCODE_MEDIA_NEXT -> false
      else -> return false
    }
    if (event.action != KeyEvent.ACTION_DOWN || event.repeatCount != 0) return true
    handler.removeCallbacks(report)
    if (single) {
      taps += 1
      handler.postDelayed(report, TAP_WINDOW_MS)
    } else {
      taps = 2
      report.run()
    }
    return true
  }
}
