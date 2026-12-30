package org.amble.watch

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Builds without the Wear OS companion. JavaScript checks the build flag and never calls this. */
class AmbleWatchCompanionModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AmbleWatchCompanion")
  }
}
