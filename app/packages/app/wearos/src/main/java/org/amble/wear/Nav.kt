package org.amble.wear

import androidx.compose.runtime.mutableStateListOf

/** Where the person is. Ids are looked up in the current snapshot, never kept as copies. */
sealed interface Route {
  data object Home : Route
  data class BotPage(val key: String) : Route
  data class Note(val key: String) : Route
  data class QuickAsks(val key: String) : Route
  data class RoutinePage(val botKey: String, val routineId: String) : Route
  data object Requests : Route
  data class RequestPage(val id: String) : Route
  data object Agents : Route
  data class AgentPage(val conversation: String) : Route
  data object Settings : Route
  data object Voice : Route
  data object CallLog : Route
  data object Problems : Route
  /** A second, explicit yes before something that acts. */
  data class Confirm(val title: String, val detail: String, val action: String, val run: () -> Unit) : Route
}

class Nav {
  val stack = mutableStateListOf<Route>(Route.Home)
  val current: Route get() = stack.last()

  fun open(route: Route) {
    if (current != route) stack.add(route)
  }

  fun back() {
    if (stack.size > 1) stack.removeAt(stack.lastIndex)
  }

  fun home() {
    while (stack.size > 1) back()
  }
}
