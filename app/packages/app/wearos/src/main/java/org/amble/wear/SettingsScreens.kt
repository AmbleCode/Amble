package org.amble.wear

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.List
import androidx.compose.material.icons.filled.Mic
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope

private fun ScalingLazyListScope.note(text: String) = line(text, color = Quiet, small = true)

fun ScalingLazyListScope.settings(ui: Ui, stamp: Stamp) {
  val client = ui.client
  header("Settings")
  line(if (client.reachable) "Phone connected" else "Phone not connected right now", small = true,
    color = if (client.reachable) androidx.compose.ui.graphics.Color.White else Quiet)
  if (ui.snapshot != null) note("Updated ${stamp.age}")
  note("Amble on your phone keeps the connection to your computer. Your watch never holds host credentials.")
  toggle("Talk mode", client.talkMode) { client.talkMode = it }
  note("Reads agent replies aloud on this watch. Nothing is sent without your tap. Replies are shortened to what fits here; see the full reply on your phone.")
  toggle("Call on open", client.callOnOpen) { client.callOnOpen = it }
  row("Voice", icon = Icons.Filled.Mic) { ui.nav.open(Route.Voice) }
  row("Call log", icon = Icons.Filled.List) { ui.nav.open(Route.CallLog) }
  note("Call on open starts a call with your first agent when Amble opens. It needs a current connection and permission to act, and stays off until you turn it on.")
  toggle("Run in background", client.backgroundEnabled) { client.backgroundEnabled = it }
  note("Lets this watch refresh agent status, update tiles and the watch face, receive calls and deliver its problem log while the app is closed. Wear OS decides how often that happens. A closed app cannot sound or vibrate for a call.")
  note("Off by default; turning it off stops that work at once. Recording and speech only run while the app is in front.")
  if (client.backgroundEnabled) {
    toggle("Bot on watch face", client.botOnFace) { client.botOnFace = it }
    note("Shows the name of a Bot that needs you. Off shows only a count.")
  }
  row("Problem log", icon = Icons.Filled.List) { ui.nav.open(Route.Problems) }
  header("Notifications")
  note("Choose notifications in Amble on your phone. Your watch shows eligible phone notifications as Wear OS decides.")
  note("Version ${ui.version}")
}

fun ScalingLazyListScope.voiceSettings(ui: Ui) {
  val client = ui.client
  header("Voice")
  toggle("Talk mode", client.talkMode) { client.talkMode = it }
  note("Reads agent replies aloud on this watch. Nothing is sent without your tap.")
  note("Calls speak with this watch's own voice.")
  val calls = client.snapshot?.capabilities?.liveCalls
  if (calls != null && !calls.available) line(capabilityReason(calls.reason) ?: "Calls are unavailable right now.", small = true)
  else note("Calls use this watch's microphone and speaker, or a connected headset. Provider keys and computer sign-in stay on your phone.")
}

fun ScalingLazyListScope.callLog(ui: Ui, events: List<ProblemEvent>, times: (Long) -> String, clear: () -> Unit) {
  header("Call log")
  note("Calls stay on this watch as event times only: no notes, replies or names. Call events also reach your phone with the problem log.")
  if (events.isEmpty()) line("No calls yet.", small = true)
  else {
    row("Clear call log", tone = Tone.DANGER) { ui.nav.open(Route.Confirm("Clear this watch's call log?", "", "Clear", clear)) }
    for (event in events) line("${ProblemEvent.callText(event) ?: event.summary}\n${times(event.at)}", small = true)
  }
}

fun ScalingLazyListScope.problemLog(ui: Ui, events: List<ProblemEvent>, times: (Long) -> String, clear: () -> Unit) {
  header("Problem log")
  note("Events and timings only. No notes, titles, paths or audio. Share the full log from Amble on your phone.")
  if (events.isEmpty()) line("No events recorded.", small = true)
  else {
    row("Clear", tone = Tone.DANGER) { ui.nav.open(Route.Confirm("Clear this watch's log?", "", "Clear", clear)) }
    for (event in events) line("${event.summary}\n${times(event.at)}", small = true)
  }
}
