package org.amble.wear

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Group
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Settings
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope

/** What a screen needs to draw itself. Built again on every change. */
class Ui(
  val client: WatchClient,
  val nav: Nav,
  val now: Long,
  /** The watch's own voice and keyboard input. */
  val type: (conversation: String, label: String) -> Unit,
  val version: String,
) {
  val snapshot: Snapshot? = client.snapshot?.takeIf { it.retained(now) }
  val canAct: Boolean get() = client.canAct
}

/** Says why a shown snapshot can only be read. */
fun ScalingLazyListScope.snapshotNotice(ui: Ui, snapshot: Snapshot, time: String, age: String) {
  if (!ui.client.reachable) {
    line("Phone not connected", color = Attention)
    line("Showing $time. Read only.", color = Quiet, small = true)
  } else if (!snapshot.fresh(ui.now)) {
    line("Last update $age", color = Attention)
    line("Refresh to act.", color = Quiet, small = true)
  } else if (!snapshot.allowsActions) {
    line("Amble is in the background on your phone. Open it to send, answer or record.", color = Quiet, small = true)
  }
}

/** Times formatted where Compose can read the device's settings. */
data class Stamp(val time: String, val age: String)

fun ScalingLazyListScope.home(ui: Ui, stamp: Stamp) {
  val client = ui.client
  val snapshot = ui.snapshot
  header(if (snapshot?.bots == null) "Amble" else "Bots")
  if (client.hasCallScreen && client.callHidden) {
    row("Return to call", icon = Icons.Filled.Call, tone = Tone.PRIMARY) { client.callHidden = false }
  }
  if (snapshot != null) {
    snapshotNotice(ui, snapshot, stamp.time, stamp.age)
    val target = snapshot.ordered.firstOrNull { snapshot.holds(it) }
    if (!client.hasCallScreen && client.canLiveCall && target != null) {
      row("Call ${target.title}", icon = Icons.Filled.Call, enabled = ui.canAct) { client.startCall(target) }
    }
    if (snapshot.bots != null) botRows(ui, snapshot, snapshot.bots) else agentRows(ui, snapshot)
  } else if (client.contentHidden) {
    line("Open Amble on your phone", bold = true)
    line("Your Bots are hidden on this watch until Amble can check access.", color = Quiet, small = true)
  } else {
    line("Connect your phone", bold = true)
    line("Open Amble on your phone and connect to your computer, then refresh.", color = Quiet, small = true)
  }
  client.refreshError?.let { line(it, color = Attention, small = true) }
  client.callNotice?.let { line(it, color = Attention, small = true) }
  row(if (client.refreshing) "Refreshing…" else "Refresh", icon = Icons.Filled.Refresh, enabled = !client.refreshing) {
    client.refresh()
  }
  row("Settings", icon = Icons.Filled.Settings) { ui.nav.open(Route.Settings) }
  if (snapshot?.bots != null) line("Updated ${stamp.time}", color = Quiet, small = true)
}

private fun ScalingLazyListScope.botRows(ui: Ui, snapshot: Snapshot, bots: List<Bot>) {
  val store = ui.client.store
  val version = ui.client.picturesVersion
  val waiting = bots.filter { it.state == "needsYou" }
  val count = if (snapshot.hasRequests) snapshot.asksTotal else waiting.sumOf { maxOf(it.waiting, 1) }
  if (count > 0) {
    row(
      if (count == 1) "1 request" else "$count requests",
      secondary = "Needs you",
      tone = Tone.PLAIN,
      leading = waiting.firstOrNull()?.let { bot -> { Face(bot.look, bot.initial, bot.state, 28.dp, store, version) } },
    ) { ui.nav.open(Route.Requests) }
  }
  if (bots.isEmpty()) {
    line("No Bots yet", bold = true)
    line("Make one in Amble on your phone, then refresh.", color = Quiet, small = true)
  }
  for (bot in bots) {
    row(bot.name, secondary = botStateText(bot), leading = { Face(bot.look, bot.initial, bot.state, 32.dp, store, version) }) {
      ui.nav.open(Route.BotPage(bot.key))
    }
  }
  if (snapshot.botsTotal > bots.size) line("${snapshot.botsTotal - bots.size} more on your phone.", color = Quiet, small = true)
  if (snapshot.chats.isNotEmpty()) row("Other agents", icon = Icons.Filled.Group) { ui.nav.open(Route.Agents) }
}

fun ScalingLazyListScope.agentRows(ui: Ui, snapshot: Snapshot) {
  if (snapshot.chats.isEmpty()) {
    line("No agents available", bold = true)
    line("Open Amble on your phone to check the connection and project access.", color = Quiet, small = true)
    return
  }
  line(
    "! ${snapshot.count("needsInput")} need you   ✓ ${snapshot.count("ready")} ready   ● ${snapshot.count("working")} working",
    color = Quiet, small = true,
  )
  for (chat in snapshot.ordered) {
    row(
      "${chat.mark} ${chat.title}",
      secondary = listOf(chat.statusLabel, chat.project, chat.computer).filter { it.isNotEmpty() }.joinToString(" · "),
    ) { ui.nav.open(Route.AgentPage(chat.conversationId)) }
  }
  if (snapshot.total > snapshot.chats.size) {
    line("${snapshot.chats.size} recent agents. See all ${snapshot.total} on your phone.", color = Quiet, small = true)
  }
}

fun ScalingLazyListScope.agents(ui: Ui, stamp: Stamp) {
  header("Agents")
  val snapshot = ui.snapshot ?: return line("Refresh to reconnect.")
  snapshotNotice(ui, snapshot, stamp.time, stamp.age)
  agentRows(ui, snapshot)
}
