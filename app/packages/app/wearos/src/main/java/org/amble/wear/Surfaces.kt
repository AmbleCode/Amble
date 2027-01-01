package org.amble.wear

import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.os.Handler
import android.os.Looper
import androidx.concurrent.futures.CallbackToFutureAdapter
import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.ColorBuilders.argb
import androidx.wear.protolayout.DimensionBuilders
import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.protolayout.ModifiersBuilders
import androidx.wear.protolayout.ResourceBuilders
import androidx.wear.protolayout.TimelineBuilders
import androidx.wear.tiles.RequestBuilders
import androidx.wear.tiles.TileBuilders
import androidx.wear.tiles.TileService
import androidx.wear.watchface.complications.data.ComplicationData
import androidx.wear.watchface.complications.data.ComplicationType
import androidx.wear.watchface.complications.data.LongTextComplicationData
import androidx.wear.watchface.complications.data.MonochromaticImage
import androidx.wear.watchface.complications.data.MonochromaticImageComplicationData
import androidx.wear.watchface.complications.data.PlainComplicationText
import androidx.wear.watchface.complications.data.ShortTextComplicationData
import androidx.wear.watchface.complications.datasource.ComplicationDataSourceUpdateRequester
import androidx.wear.watchface.complications.datasource.ComplicationDataTimeline
import androidx.wear.watchface.complications.datasource.ComplicationRequest
import androidx.wear.watchface.complications.datasource.SuspendingTimelineComplicationDataSourceService
import androidx.wear.watchface.complications.datasource.TimeInterval
import androidx.wear.watchface.complications.datasource.TimelineEntry
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.WearableListenerService
import java.time.Instant

/** The watch face, tiles, background refresh and what arrives while the app is closed. */
object Surfaces {
  /** An unchanged count redraws the face this often, before it would expire. */
  private const val RECONFIRM_MS = 5 * 60 * 1000L

  /** Saves the counts the face and tiles show. Null removes them. */
  fun save(context: Context, store: Store, value: Glance?) {
    val old = store.glance
    if (value == null) {
      if (old == null) return
    } else if (old != null) {
      if (old.updatedAt > value.updatedAt) return
      // Keep the older time, so the next reconfirmation is measured from the last redraw.
      if (old.copy(updatedAt = value.updatedAt) == value && value.updatedAt - old.updatedAt < RECONFIRM_MS) return
    }
    store.glance = value
    runCatching {
      TileService.getUpdater(context).requestUpdate(AmbleTile::class.java)
      ComplicationDataSourceUpdateRequester
        .create(context, ComponentName(context, AmbleComplication::class.java))
        .requestUpdateAll()
    }
  }

  /** Opens the app, on a call when asked. */
  fun open(context: Context, talk: Boolean): PendingIntent = PendingIntent.getActivity(
    context, if (talk) 1 else 0,
    Intent(context, MainActivity::class.java).putExtra(EXTRA_TALK, talk)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
  )
}

/** Asks the phone for fresh status every so often while Run in background is on. */
class Refresh : JobService() {
  override fun onStartJob(params: JobParameters): Boolean {
    val client = WatchClient.shared(this)
    if (!client.backgroundEnabled) return false
    client.refresh {
      client.flushProblems()
      jobFinished(params, false)
    }
    return true
  }

  override fun onStopJob(params: JobParameters) = false

  companion object {
    private const val ID = 1

    fun schedule(context: Context, enabled: Boolean) {
      val jobs = context.getSystemService(JobScheduler::class.java) ?: return
      if (!enabled) return jobs.cancel(ID)
      jobs.schedule(
        JobInfo.Builder(ID, ComponentName(context, Refresh::class.java))
          .setPeriodic(15 * 60 * 1000L)
          .build(),
      )
    }
  }
}

/** Snapshots and rings that reach the watch while the app is not open. */
class Events : WearableListenerService() {
  private val main = Handler(Looper.getMainLooper())

  override fun onDataChanged(events: DataEventBuffer) {
    for (event in events) {
      if (event.type != DataEvent.TYPE_CHANGED || event.dataItem.uri.path != SNAPSHOT_PATH) continue
      val snapshot = parseSnapshotBytes(event.dataItem.data) ?: continue
      main.post {
        val client = WatchClient.shared(this)
        // Removing what was shared always applies; counts follow only with Run in background.
        if (client.backgroundEnabled || snapshot.isRetirement) client.accept(snapshot)
      }
    }
  }

  override fun onMessageReceived(event: MessageEvent) {
    if (event.path != CALL_PATH) return
    val json = String(event.data, Charsets.UTF_8)
    main.post { WatchClient.shared(this).receiveCall(json) }
  }
}

private fun <T> ready(value: T) = CallbackToFutureAdapter.getFuture<T> { it.set(value); "amble" }

abstract class AmbleTileBase(private val talk: Boolean) : TileService() {
  private fun text(value: String, size: Float, color: Long = 0xFFFFFFFF) =
    LayoutElementBuilders.Text.Builder()
      .setText(value)
      .setMaxLines(3)
      .setFontStyle(
        LayoutElementBuilders.FontStyle.Builder()
          .setSize(DimensionBuilders.sp(size))
          .setColor(argb(color.toInt()))
          .build(),
      )
      .build()

  override fun onTileRequest(requestParams: RequestBuilders.TileRequest) = ready(tile())

  private fun tile(): TileBuilders.Tile {
    val now = System.currentTimeMillis()
    val glance = if (talk) null else Store(this).glance?.takeIf { it.current(now) }
    val open = ModifiersBuilders.Clickable.Builder()
      .setId("open")
      .setOnClick(
        ActionBuilders.LaunchAction.Builder()
          .setAndroidActivity(
            ActionBuilders.AndroidActivity.Builder()
              .setPackageName(packageName)
              .setClassName(MainActivity::class.java.name)
              .addKeyToExtraMapping(EXTRA_TALK, ActionBuilders.booleanExtra(talk))
              .build(),
          )
          .build(),
      )
      .build()
    val column = LayoutElementBuilders.Column.Builder()
      .addContent(text(if (talk) "Talk to Amble" else "Amble", 16f, 0xFF6B9EFA))
      .addContent(text(if (talk) "Tap to start a call" else glance?.summary ?: "Check agents", 14f))
      .build()
    val root = LayoutElementBuilders.Box.Builder()
      .setWidth(DimensionBuilders.expand())
      .setHeight(DimensionBuilders.expand())
      .setModifiers(ModifiersBuilders.Modifiers.Builder().setClickable(open).build())
      .addContent(column)
      .build()
    return TileBuilders.Tile.Builder()
      .setResourcesVersion("1")
      // Redrawn when the counts become too old to show.
      .setFreshnessIntervalMillis(glance?.let { maxOf(60_000, it.expiresAt - now) } ?: 0)
      .setTileTimeline(TimelineBuilders.Timeline.fromLayoutElement(root))
      .build()
  }

  override fun onTileResourcesRequest(requestParams: RequestBuilders.ResourcesRequest) =
    ready(ResourceBuilders.Resources.Builder().setVersion("1").build())
}

class AmbleTile : AmbleTileBase(talk = false)
class TalkTile : AmbleTileBase(talk = true)

private fun plain(value: String) = PlainComplicationText.Builder(value).build()

abstract class AmbleComplicationBase(private val talk: Boolean) : SuspendingTimelineComplicationDataSourceService() {
  private fun data(type: ComplicationType, glance: Glance?): ComplicationData? {
    val image = MonochromaticImage.Builder(
      Icon.createWithResource(this, if (talk) R.drawable.ic_talk else R.drawable.ic_amble),
    ).build()
    val long = if (talk) "Talk to Amble" else glance?.summary ?: "Check agents"
    val short = if (talk) "Talk" else glance?.headline?.first?.toString() ?: "Amble"
    val spoken = plain(if (talk) "Talk to Amble" else "Amble: ${glance?.summary ?: "Check agents"}")
    val tap = Surfaces.open(this, talk)
    return when (type) {
      ComplicationType.SHORT_TEXT ->
        ShortTextComplicationData.Builder(plain(short), spoken).setMonochromaticImage(image).setTapAction(tap).build()
      ComplicationType.LONG_TEXT ->
        LongTextComplicationData.Builder(plain(long), spoken).setTitle(plain("Amble"))
          .setMonochromaticImage(image).setTapAction(tap).build()
      ComplicationType.MONOCHROMATIC_IMAGE ->
        MonochromaticImageComplicationData.Builder(image, spoken).setTapAction(tap).build()
      else -> null
    }
  }

  override fun getPreviewData(type: ComplicationType) = data(type, null)

  /** The current counts, then plain Amble from the moment they are too old. */
  override suspend fun onComplicationRequest(request: ComplicationRequest): ComplicationDataTimeline? {
    val plain = data(request.complicationType, null) ?: return null
    val now = System.currentTimeMillis()
    val glance = if (talk) null else Store(this).glance?.takeIf { it.current(now) }
    val entries = if (glance == null) emptyList() else listOf(
      TimelineEntry(
        TimeInterval(Instant.ofEpochMilli(now - 1_000), Instant.ofEpochMilli(glance.expiresAt)),
        data(request.complicationType, glance)!!,
      ),
    )
    return ComplicationDataTimeline(plain, entries)
  }
}

class AmbleComplication : AmbleComplicationBase(talk = false)
class TalkComplication : AmbleComplicationBase(talk = true)
