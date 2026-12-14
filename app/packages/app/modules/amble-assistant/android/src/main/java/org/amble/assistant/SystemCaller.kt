package org.amble.assistant

import android.content.Context
import android.content.pm.ApplicationInfo

/** The senders the gesture and the earbud buttons accept. */
private val SYSTEM_PACKAGES = setOf(
  "android",
  "com.android.systemui",
  "com.android.bluetooth",
  "com.google.android.bluetooth",
  "com.android.shell",
)

/**
 * A listed name alone is not enough: on a phone without that package another app could take the
 * name, so the package must also be part of the system image.
 */
internal fun isSystemCaller(context: Context, packageName: String?): Boolean {
  if (packageName == null || packageName !in SYSTEM_PACKAGES) return false
  return try {
    val info = context.packageManager.getApplicationInfo(packageName, 0)
    info.flags and ApplicationInfo.FLAG_SYSTEM != 0
  } catch (_: Exception) {
    false
  }
}
