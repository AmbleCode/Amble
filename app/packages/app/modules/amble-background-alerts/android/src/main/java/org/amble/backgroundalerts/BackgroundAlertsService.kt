// Keeps the app's process, and with it the connection to the computer, running in the background.
// The use of a remoteMessaging service for this follows Paseo-Android-Kotlin's TaskSyncService
// (Apache-2.0, github.com/stuartreckase/Paseo-Android-Kotlin); this code is Amble's own.
package org.amble.backgroundalerts

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder

class BackgroundAlertsService : Service() {
  companion object {
    private const val CHANNEL = "amble-background-connection"
    private const val ID = 4102
    private const val TURN_OFF = "org.amble.backgroundalerts.TURN_OFF"

    /** The running app drops its JavaScript task and updates Settings. */
    var onTurnedOff: (() -> Unit)? = null

    // Android only allows this start while the app is on screen.
    fun start(context: Context) {
      context.startForegroundService(Intent(context, BackgroundAlertsService::class.java))
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, BackgroundAlertsService::class.java))
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // Promote first: Android ends an app whose foreground start never calls startForeground.
    val notification = build()
    if (Build.VERSION.SDK_INT >= 34) {
      startForeground(ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING)
    } else {
      startForeground(ID, notification)
    }
    if (intent?.action == TURN_OFF) {
      AlertStore.setBackgroundAlerts(this, false)
      onTurnedOff?.invoke()
      stopSelf()
    } else if (!AlertStore.backgroundAlerts(this)) {
      stopSelf()
    }
    // Not restarted by Android: without the app's own code there is no connection to keep.
    return START_NOT_STICKY
  }

  private fun build(): Notification {
    AlertNotifications.channel(this, CHANNEL, "Background connection", NotificationManager.IMPORTANCE_LOW)
    val turnOff = PendingIntent.getService(
      this,
      0,
      Intent(this, BackgroundAlertsService::class.java).setAction(TURN_OFF),
      PendingIntent.FLAG_IMMUTABLE
    )
    return Notification.Builder(this, CHANNEL)
      .setSmallIcon(AlertNotifications.smallIcon(this))
      .setContentTitle("Background alerts are on")
      .setContentText("Connected to your computer for alerts.")
      .setContentIntent(AlertNotifications.openApp(this, null))
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .addAction(
        Notification.Action.Builder(null, "Turn off", turnOff)
          .apply { if (Build.VERSION.SDK_INT >= 31) setAuthenticationRequired(true) }
          .build()
      )
      .build()
  }
}
