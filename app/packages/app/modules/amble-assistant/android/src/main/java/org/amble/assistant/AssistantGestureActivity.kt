package org.amble.assistant

import android.app.Activity
import android.content.Intent
import android.os.Bundle

/** Receives the assistant gesture, checks who sent it, and brings Amble forward. */
class AssistantGestureActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    // A sender can name any referrer in these extras. Without them Android reports the real one.
    intent.removeExtra(Intent.EXTRA_REFERRER)
    intent.removeExtra(Intent.EXTRA_REFERRER_NAME)
    val caller = referrer?.takeIf { it.scheme == "android-app" }?.host
    if (savedInstanceState == null && isSystemCaller(this, caller)) {
      val launch = packageManager.getLaunchIntentForPackage(packageName)
      if (launch != null) {
        AssistantRequests.add()
        startActivity(launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
    }
    finish()
  }
}
