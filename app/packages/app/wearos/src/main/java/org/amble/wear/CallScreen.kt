package org.amble.wear

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.CallEnd
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope

// The call screen: state and controls, then what was said, a request that waits during the call,
// and a summary once it ends. Layout and states follow watchos/CallView.swift, which follows the
// watch call view of Hermes Conduit (MIT, Copyright (c) 2026 kaishi00); no code is copied from it.

/** A request shown during a call: from the chat's own approval, or the Bot's inbox row. */
data class CallApproval(
  val id: String,
  val title: String,
  val detail: String,
  val command: String?,
  val truncated: Boolean,
  val redacted: Boolean,
  val allow: Boolean,
  val chat: Chat? = null,
  val ask: Ask? = null,
)

fun callApproval(client: WatchClient, now: Long): CallApproval? {
  val snapshot = client.snapshot ?: return null
  val call = client.call ?: return null
  val chat = client.callConversation?.let(snapshot::conversation)
  val approval = chat?.approval
  if (chat != null && approval != null) {
    return CallApproval(
      approval.id, approval.title, approval.detail, approval.command, approval.truncated,
      approval.redacted, !approval.truncated, chat = chat,
    )
  }
  val ask = call.botKey?.let { key -> snapshot.asks.find { it.botKey == key && !it.expired(now) } } ?: return null
  return CallApproval(ask.id, ask.title, ask.summary, ask.command, ask.truncated, ask.redacted, ask.canAllow, ask = ask)
}

fun ScalingLazyListScope.callApprovalCard(ui: Ui, item: CallApproval, later: () -> Unit) {
  val client = ui.client
  val ask = item.ask
  val busy = if (ask != null) ask.id in client.askSending || ask.id in client.askOutcomes
  else item.id in client.answering || item.id in client.lockedApprovals
  fun decide(decision: String) {
    if (item.ask != null) client.answer(item.ask, decision)
    else item.chat?.let { client.respond(it, decision) }
  }
  line("Approval needed", color = Attention, bold = true)
  line(item.title, bold = true, small = true)
  if (item.detail.isNotEmpty()) line(item.detail, color = Quiet, small = true)
  item.command?.let {
    commandBlock(it)
    if (item.redacted) line("Secrets are hidden.", color = Quiet, small = true)
    if (item.truncated) line("The command was too long to show in full. Review it on your phone.", color = Attention, small = true)
  }
  ask?.blockedSentence?.let { line(it, color = Quiet, small = true) }
  row("Allow once", icon = Icons.Filled.Check, tone = Tone.PRIMARY, enabled = item.allow && !busy && ui.canAct) {
    ui.nav.open(
      Route.Confirm("Allow this request once?", "It runs on your computer. This does not allow future requests.", "Allow once") {
        decide("allow")
      },
    )
  }
  row("Deny", tone = Tone.DANGER, enabled = !busy && ui.canAct) { decide("deny") }
  row("Later") { later() }
  val feedback = if (ask != null) {
    when (client.askOutcomes[ask.id]) {
      Outcome.ALLOWED -> "Allowed once"
      Outcome.DENIED -> "Denied"
      Outcome.UNCONFIRMED -> "Not confirmed. Check this request on your phone."
      null -> client.askFeedback[ask.id]
    }
  } else client.approvalFeedback[item.id]
  feedback?.let { line(it, small = true) }
  if (!ui.canAct) line("Open Amble on your phone to answer.", color = Quiet, small = true)
}

fun callBotKey(client: WatchClient): String? =
  client.incomingCall?.botKey ?: client.call?.botKey ?: client.connectingCall?.botKey
    ?: client.failedCall?.botKey ?: client.endedCall?.botKey

private fun ScalingLazyListScope.callFace(ui: Ui, title: String, botKey: String?, size: Int) {
  val bot = ui.snapshot?.bots?.find { it.key == botKey }
  if (bot != null) item { Face(bot.look, bot.initial, bot.state, size.dp, ui.client.store, ui.client.picturesVersion) }
  line(bot?.name ?: title.ifEmpty { "Call" }, bold = true)
}

private fun ScalingLazyListScope.ended(ui: Ui, ended: EndedCall) {
  val client = ui.client
  line("✓ Call ended", color = Ready, bold = true)
  line(ended.title, color = Quiet, small = true)
  if (ended.discardedRecording) line("The recording in progress was discarded.", color = Quiet, small = true)
  val chat = client.snapshot?.conversation(ended.conversation)
  if (chat?.pending != null) line("Your waiting note is still waiting for the chat.", color = Quiet, small = true)
  else if (client.draft(ended.conversation).text.isNotBlank()) line("Your note has not been sent.", color = Quiet, small = true)
  row("Done", tone = Tone.PRIMARY) { client.dismissEndedCall() }
  if (chat != null && client.canLiveCall) {
    row("Try again", enabled = ui.canAct) {
      client.dismissEndedCall()
      client.startCall(chat, ended.botKey)
    }
  }
}

fun ScalingLazyListScope.callPage(ui: Ui, stamp: Stamp) {
  val client = ui.client
  val incoming = client.incomingCall
  val connecting = client.connectingCall
  val call = client.call
  val failed = client.failedCall
  val finished = client.endedCall
  if (call == null && incoming == null && connecting == null && failed == null) {
    finished?.let { ended(ui, it) }
    return
  }
  row("Hide call", icon = Icons.Filled.ExpandMore) { client.callHidden = true }
  if (incoming != null) {
    callFace(ui, incoming.title, incoming.botKey, 48)
    line("is calling", color = Quiet, small = true)
    row("Accept", icon = Icons.Filled.Call, tone = Tone.PRIMARY, enabled = ui.canAct) { client.answerCall() }
    row("Decline", icon = Icons.Filled.CallEnd, tone = Tone.DANGER) { client.declineCall() }
    line(if (ui.canAct) "Answering uses the watch's microphone." else "Open Amble on your phone to answer.", color = Quiet, small = true)
  } else if (connecting != null) {
    callFace(ui, connecting.title, connecting.botKey, 48)
    line("Connecting...", color = Quiet)
    row("Cancel", icon = Icons.Filled.Close, tone = Tone.DANGER) { client.cancelConnecting() }
    line("Setting up the call through your phone.", color = Quiet, small = true)
  } else if (call != null) {
    active(ui, call, stamp)
  } else if (failed != null) {
    callFace(ui, failed.title, failed.botKey, 48)
    line("Couldn't connect")
    line(failed.reason ?: "Calls go through your phone.", color = Quiet, small = true)
    client.snapshot?.conversation(failed.conversation)?.let { chat ->
      row("Try again", enabled = ui.canAct) { client.startCall(chat, failed.botKey) }
    }
    row("Done") { client.dismissFailedCall() }
  }
}

private fun ScalingLazyListScope.active(ui: Ui, call: CallInfo, stamp: Stamp) {
  val client = ui.client
  callFace(ui, call.title, call.botKey, 32)
  val caption = client.callTurns.lastOrNull()?.text
  if (caption != null) line(newestWords(caption, 84), bold = true)
  else line("What you say during the call appears here.", color = Quiet, small = true)
  val status = if (call.state != "active") "Ringing..." else when (client.voiceState) {
    is VoiceState.Recording -> "Listening..."
    VoiceState.Starting -> "Starting..."
    VoiceState.Sending -> "Transcribing..."
    else -> if (client.speaking) "Speaking..." else "On call"
  }
  val timer = if (call.state == "active" && call.startedAt > 0) {
    val seconds = maxOf(0, (ui.now - call.startedAt) / 1000)
    " %d:%02d".format(seconds / 60, seconds % 60)
  } else ""
  val bot = ui.snapshot?.bots?.find { it.key == call.botKey }
  val count = if (bot != null && bot.waiting > 0) "  ! ${bot.waiting} waiting" else ""
  line(status + timer + count, color = Quiet, small = true)
  val voice = client.voiceState
  if (voice is VoiceState.Failed) line(voice.message, color = Attention, small = true)
  val conversation = client.callConversation
  val chat = conversation?.let { ui.snapshot?.conversation(it) }
  if (call.state != "active") {
    row("Cancel call", icon = Icons.Filled.CallEnd, tone = Tone.DANGER) { client.endCall() }
  } else {
    if (conversation != null && chat != null) {
      talkButton(ui, chat, "Talk", stamp)
      val draft = client.draft(conversation)
      if (draft.text.isNotBlank()) {
        row("Review your note") {
          val key = call.botKey
          client.callHidden = true
          ui.nav.open(if (key != null) Route.Note(key) else Route.AgentPage(conversation))
        }
      } else if (client.callTurns.isEmpty() && voice == VoiceState.Idle && !client.speaking) {
        line("Talk, then review and send.", color = Quiet, small = true)
      }
      if (chat.pending != null) line("Your note is waiting for the chat to be free.", color = Quiet, small = true)
    }
    row("End call", icon = Icons.Filled.CallEnd, tone = Tone.DANGER) { client.endCall() }
  }
  if (bot?.state == "needsYou") {
    line("${bot.name} is asking for something. Hide the call to answer it.", color = Attention, small = true)
  }
  if (client.callTurns.isNotEmpty()) {
    header("Transcript")
    for (turn in client.callTurns) {
      line((if (turn.person) "You: " else "") + turn.text, center = false, small = true,
        color = if (turn.person) accentColor(client.snapshot?.accent) else androidx.compose.ui.graphics.Color.White)
    }
  }
}
