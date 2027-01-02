package org.amble.backgroundalerts

import android.app.NotificationManager
import android.content.Context
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AmbleBackgroundAlertsModule : Module() {
  // React Native pauses JavaScript timers off screen unless a headless task is running. This one
  // takes no wake lock, so it does not keep the phone awake.
  private var taskId: Int? = null

  private val context: Context
    get() = requireNotNull(appContext.reactContext)

  override fun definition() = ModuleDefinition {
    Name("AmbleBackgroundAlerts")
    Events("onTurnedOff")

    OnCreate {
      BackgroundAlertsService.onTurnedOff = { sendEvent("onTurnedOff", emptyMap<String, Any>()) }
    }

    OnDestroy { BackgroundAlertsService.onTurnedOff = null }

    Function("getState") {
      val manager = context.getSystemService(NotificationManager::class.java)
      mapOf(
        "backgroundAlerts" to AlertStore.backgroundAlerts(context),
        "liveStatus" to AlertStore.liveStatus(context),
        "liveStatusSupported" to AlertNotifications.liveStatusSupported(),
        "liveStatusAllowed" to
          (AlertNotifications.liveStatusSupported() && manager.canPostPromotedNotifications())
      )
    }

    Function("setLiveStatus") { on: Boolean ->
      AlertStore.setLiveStatus(context, on)
      if (!on) AlertNotifications.dismissStatus(context)
    }

    AsyncFunction("start") { ->
      AlertStore.setBackgroundAlerts(context, true)
      BackgroundAlertsService.start(context)
      val react = context as ReactApplicationContext
      if (taskId == null) {
        taskId = HeadlessJsTaskContext.getInstance(react).startTask(
          HeadlessJsTaskConfig("AmbleBackgroundAlerts", Arguments.createMap(), 0, true)
        )
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("stop") { ->
      AlertStore.setBackgroundAlerts(context, false)
      BackgroundAlertsService.stop(context)
      taskId?.let {
        HeadlessJsTaskContext.getInstance(context as ReactApplicationContext).finishTask(it)
      }
      taskId = null
    }.runOnQueue(Queues.MAIN)

    Function("postAlert") { title: String, body: String, url: String, serverId: String, target: String, reason: String ->
      AlertNotifications.postAlert(
        context, title, body, url, AlertStore.alertKey(serverId, target, reason, body)
      )
    }

    Function("showStatus") { title: String, body: String, url: String, chats: String ->
      AlertNotifications.showStatus(context, title, body, url, chats)
    }

    Function("dismissStatus") { AlertNotifications.dismissStatus(context) }
  }
}
