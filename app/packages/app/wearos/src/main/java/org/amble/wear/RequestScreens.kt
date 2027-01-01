package org.amble.wear

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Lock
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope

const val REQUEST_END = "request-end"

@androidx.compose.runtime.Composable
private fun AskFace(ui: Ui, ask: Ask, size: androidx.compose.ui.unit.Dp) {
  val bot = ui.snapshot?.bots?.find { it.key == ask.botKey }
  if (bot != null) Face(bot.look, bot.initial, bot.state, size, ui.client.store, ui.client.picturesVersion)
  else Face(BotLook("none"), ask.botName.take(1).uppercase(), "idle", size, ui.client.store, 0)
}

fun ScalingLazyListScope.requests(ui: Ui, stamp: Stamp) {
  val client = ui.client
  val snapshot = ui.snapshot
  header("Requests")
  if (snapshot != null) {
    snapshotNotice(ui, snapshot, stamp.time, stamp.age)
    val asks = snapshot.asks.filter { !it.expired(ui.now) }
    for (ask in asks) {
      item {
        val detail = if (ask.expiresAt != null) "Expires ${relative(ask.expiresAt).replaceFirstChar { it.lowercase() }}"
        else if (ask.blockedSentence != null && !ask.deny) ask.blockedSentence!!
        else "${ask.computer} · ${relative(ask.askedAt)}"
        ActionChip("${ask.botName} · ${ask.title}", secondary = detail, leading = { AskFace(ui, ask, 32.dp) }) {
          ui.nav.open(Route.RequestPage(ask.id))
        }
      }
    }
    if (snapshot.asksTotal > snapshot.asks.size) {
      line("${snapshot.asksTotal - snapshot.asks.size} more on your phone.", color = Quiet, small = true)
    }
    if (asks.isEmpty()) {
      line("Nothing needs you", bold = true)
      line("Requests from your Bots appear here.", color = Quiet, small = true)
    }
  }
  row("Refresh", enabled = !client.refreshing) { client.refresh() }
}

/** One request in full. */
fun ScalingLazyListScope.requestPage(ui: Ui, id: String, shown: Ask?, seenEnd: Boolean) {
  val client = ui.client
  val live = client.snapshot?.asks?.find { it.id == id }
  val outcome = client.askOutcomes[id]
  if (outcome != null) {
    line(
      when (outcome) {
        Outcome.UNCONFIRMED -> "▲ Not confirmed"
        Outcome.ALLOWED -> "✓ Allowed once"
        Outcome.DENIED -> "✕ Denied"
      },
      bold = true,
      color = when (outcome) {
        Outcome.UNCONFIRMED -> Attention
        Outcome.ALLOWED -> Ready
        Outcome.DENIED -> Danger
      },
    )
    if (outcome == Outcome.UNCONFIRMED) {
      line("Check this request on your phone. Amble will not send it again.", color = Quiet, small = true)
    }
    row("Done") { ui.nav.back() }
    return
  }
  if (live == null || live.expired(ui.now)) {
    line(
      if (shown?.expired(ui.now) == true) "This request ran out."
      else "This request was answered or changed. Check on your phone.",
      small = true,
    )
    row("Done") { ui.nav.back() }
    return
  }
  val sending = live.id in client.askSending
  item { AskFace(ui, live, 48.dp) }
  line(live.botName, bold = true)
  line(live.title, color = Attention, small = true)
  if (live.command != null) commandBlock(live.command) else line(live.summary, center = false)
  val place = listOfNotNull(live.computer, live.project).filter { it.isNotEmpty() }.joinToString(" · ")
  line(place + if (live.redacted) ". Secrets are hidden." else "", color = Quiet, small = true)
  live.expiresAt?.let { expires ->
    val seconds = maxOf(0, (expires - ui.now) / 1000)
    line("Expires in %d:%02d".format(seconds / 60, seconds % 60), color = Quiet, small = true)
  }
  live.blockedSentence?.let { line(it, color = Attention, small = true) }
  line(" ", small = true, key = REQUEST_END)
  if (live.allow || live.deny) {
    row(if (sending) "Sending…" else "Allow once", icon = if (live.canAllow) Icons.Filled.Check else Icons.Filled.Lock,
      tone = Tone.PRIMARY, enabled = live.canAllow && seenEnd && !sending && ui.canAct) {
      ui.nav.open(
        Route.Confirm("Allow this request once?", "It runs on your computer. This does not allow future requests.", "Allow once") {
          client.snapshot?.asks?.find { it.id == id }?.let { client.answer(it, "allow") }
        },
      )
    }
    row("Deny", tone = Tone.DANGER, enabled = live.deny && !sending && ui.canAct) { client.answer(live, "deny") }
  }
  if (!ui.canAct) line("Open Amble on your phone to answer.", color = Quiet, small = true)
  client.askFeedback[live.id]?.let { line(it, small = true) }
}
