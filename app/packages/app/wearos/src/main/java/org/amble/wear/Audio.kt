package org.amble.wear

import android.annotation.SuppressLint
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import kotlin.concurrent.thread

private val speech = AudioAttributes.Builder()
  .setUsage(AudioAttributes.USAGE_ASSISTANT)
  .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
  .build()

/** Takes the audio while recording or speaking and reports when something else takes it away. */
class AudioWatch(private val context: Context, private val interrupted: () -> Unit) {
  private val manager = context.getSystemService(AudioManager::class.java)
  private var request: AudioFocusRequest? = null
  private val noisy = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) = interrupted()
  }

  fun take(): Boolean {
    drop()
    val next = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
      .setAudioAttributes(speech)
      .setOnAudioFocusChangeListener({ change ->
        if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) interrupted()
      }, Handler(Looper.getMainLooper()))
      .build()
    if (manager.requestAudioFocus(next) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) return false
    request = next
    // A headset taken off moves the audio to the speaker.
    context.registerReceiver(noisy, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY))
    return true
  }

  fun drop() {
    val held = request ?: return
    request = null
    manager.abandonAudioFocusRequest(held)
    runCatching { context.unregisterReceiver(noisy) }
  }
}

/**
 * Records 16 kHz mono PCM16 and hands out 0.2 s chunks (6,400 bytes) in order. Never written to
 * disk. Both callbacks run on the main thread.
 */
class Recorder {
  private val main = Handler(Looper.getMainLooper())
  private var record: AudioRecord? = null
  private var reader: Thread? = null
  @Volatile private var running = false
  private var tail: ByteArray? = null

  @SuppressLint("MissingPermission") // The caller asks for the microphone first.
  fun start(onChunk: (ByteArray) -> Unit, onLimit: () -> Unit) {
    val minimum = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
    check(minimum > 0)
    val next = AudioRecord(
      MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO,
      AudioFormat.ENCODING_PCM_16BIT, maxOf(minimum, CHUNK_BYTES * 2),
    )
    if (next.state != AudioRecord.STATE_INITIALIZED) {
      next.release()
      error("The microphone is unavailable.")
    }
    next.startRecording()
    record = next
    running = true
    tail = null
    reader = thread(name = "amble.watch.voice") {
      val chunk = ByteArray(CHUNK_BYTES)
      var filled = 0
      var emitted = 0
      while (running && emitted < MAX_CHUNKS) {
        val read = next.read(chunk, filled, chunk.size - filled)
        if (read <= 0) break
        filled += read
        if (filled < chunk.size) continue
        val whole = chunk.copyOf()
        main.post { onChunk(whole) }
        filled = 0
        emitted++
        if (emitted == MAX_CHUNKS) main.post(onLimit)
      }
      // The last partial chunk, with whole samples only.
      val even = filled - filled % 2
      if (even >= 2 && emitted < MAX_CHUNKS) tail = chunk.copyOf(even)
    }
  }

  /** Stops and returns the last partial chunk, if any. */
  fun stop(): ByteArray? {
    val current = record ?: return null
    record = null
    running = false
    runCatching { current.stop() }
    reader?.join(500)
    reader = null
    current.release()
    return tail.also { tail = null }
  }

  companion object {
    const val RATE = 16_000
    const val CHUNK_BYTES = 6_400
    /** 30 s. The phone accepts 160 chunks. */
    const val MAX_CHUNKS = 150
  }
}

/** Reads a reply aloud with the watch's own voice. No provider, key or audio leaves the watch. */
class Speaker(context: Context, private val change: (Boolean) -> Unit) {
  private val main = Handler(Looper.getMainLooper())
  private var ready = false
  private var waiting: String? = null
  private var current = 0
  private val engine: TextToSpeech = TextToSpeech(context.applicationContext) { status ->
    main.post {
      ready = status == TextToSpeech.SUCCESS
      val text = waiting
      waiting = null
      if (ready && text != null) say(text) else if (!ready) change(false)
    }
  }

  init {
    engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
      override fun onStart(utteranceId: String?) {}
      override fun onDone(utteranceId: String?) = finished(utteranceId)
      @Deprecated("Deprecated in Java")
      override fun onError(utteranceId: String?) = finished(utteranceId)
    })
  }

  private fun finished(id: String?) {
    main.post { if (id == current.toString()) change(false) }
  }

  private fun say(text: String) {
    current++
    engine.setAudioAttributes(speech)
    change(true)
    if (engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, current.toString()) != TextToSpeech.SUCCESS) change(false)
  }

  fun speak(text: String) {
    val spoken = text.take(600).trim()
    if (spoken.isEmpty()) return
    if (ready) say(spoken) else waiting = spoken
  }

  fun stop() {
    waiting = null
    current++
    engine.stop()
    change(false)
  }
}

enum class Haptic { CLICK, SUCCESS, FAILURE, NOTIFY, START, STOP }

fun vibrate(context: Context, haptic: Haptic) {
  val vibrator = context.getSystemService(Vibrator::class.java) ?: return
  val effect = when (haptic) {
    Haptic.CLICK -> VibrationEffect.createPredefined(VibrationEffect.EFFECT_CLICK)
    Haptic.SUCCESS -> VibrationEffect.createPredefined(VibrationEffect.EFFECT_DOUBLE_CLICK)
    Haptic.FAILURE -> VibrationEffect.createWaveform(longArrayOf(0, 120, 80, 120, 80, 120), -1)
    Haptic.NOTIFY -> VibrationEffect.createWaveform(longArrayOf(0, 200, 120, 200), -1)
    Haptic.START, Haptic.STOP -> VibrationEffect.createPredefined(VibrationEffect.EFFECT_HEAVY_CLICK)
  }
  runCatching { vibrator.vibrate(effect) }
}
