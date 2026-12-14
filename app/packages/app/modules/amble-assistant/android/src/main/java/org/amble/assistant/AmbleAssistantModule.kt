package org.amble.assistant

import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AmbleAssistantModule : Module() {
  private var buttons: EarbudButtons? = null

  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("AmbleAssistant")
    Events("onRequest", "onTaps")

    OnCreate {
      AssistantRequests.listener = { sendEvent("onRequest", emptyMap<String, Any>()) }
    }

    OnDestroy {
      AssistantRequests.listener = null
      buttons?.stop()
    }

    Function("setEnabled") { enabled: Boolean ->
      context.packageManager.setComponentEnabledSetting(
        ComponentName(context, AssistantGestureActivity::class.java),
        if (enabled) PackageManager.COMPONENT_ENABLED_STATE_ENABLED
        else PackageManager.COMPONENT_ENABLED_STATE_DEFAULT,
        PackageManager.DONT_KILL_APP,
      )
    }

    Function("takeRequest") { AssistantRequests.take()?.toDouble() }

    Function("openAssistantSettings") {
      context.startActivity(
        Intent(Settings.ACTION_VOICE_INPUT_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      )
    }

    Function("startButtons") {
      val current = buttons ?: EarbudButtons(context) { count ->
        sendEvent("onTaps", mapOf("count" to count))
      }.also { buttons = it }
      current.start()
    }

    Function("stopButtons") { buttons?.stop() }
  }
}
