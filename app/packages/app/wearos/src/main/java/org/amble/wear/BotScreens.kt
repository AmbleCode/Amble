package org.amble.wear

import androidx.compose.ui.graphics.Color
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Keyboard
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.PriorityHigh
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.VolumeOff
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.material.Text

private const val AUDIO_NOTICE = "Audio goes to your phone and your computer's speech provider."

/** Record on the watch, transcribe on the phone, then review. */
fun ScalingLazyListScope.talkButton(ui: Ui, chat: Chat, title: String, stamp: Stamp) {
  val client = ui.client
  val mine = client.voiceConversation == chat.conversationId
  val draft = client.draft(chat.conversationId)
  when (val voice = client.voiceState) {
    is VoiceState.Recording -> if (mine) {
      val seconds = maxOf(0, (ui.now - voice.since) / 1000)
      row("Stop recording · %d:%02d".format(seconds / 60, seconds % 60), icon = Icons.Filled.Stop, tone = Tone.PRIMARY) {
        client.finishVoice()
      }
      row("Cancel recording", tone = Tone.DANGER) { client.cancelVoice() }
      return
    }
    VoiceState.Starting -> if (mine) return line("Starting…", color = Quiet)
    VoiceState.Sending -> if (mine) return line("Transcribing on your phone…", color = Quiet)
    else -> Unit
  }
  row(title, icon = Icons.Filled.Mic, tone = Tone.PRIMARY, enabled = !client.voiceState.busy && ui.canAct && !draft.attempted && !draft.sent) {
    client.startVoice(chat)
  }
  if (draft.sent) row("New message") { client.newNote(chat.conversationId) }
}

/** The dictation entry, or why there is none. */
private fun ScalingLazyListScope.voiceEntry(ui: Ui, snapshot: Snapshot, chat: Chat, title: String, stamp: Stamp) {
  val voice = snapshot.capabilities?.voiceNotes
  if (voice != null && !voice.available) {
    line(capabilityReason(voice.reason) ?: "Voice notes are unavailable right now.", color = Quiet, small = true)
  } else {
    talkButton(ui, chat, title, stamp)
  }
}

private fun ScalingLazyListScope.voiceFailure(ui: Ui, conversation: String) {
  val client = ui.client
  client.failure?.takeIf { it.conversation == conversation }?.let {
    line("${it.title} ${it.detail}", color = Attention, small = true)
  }
}

private fun ScalingLazyListScope.waiting(ui: Ui, chat: Chat, stamp: Stamp) {
  val client = ui.client
  if (chat.pending != null) {
    line("Waiting for the chat to be free.", small = true)
    val minutes = maxOf(1, (chat.pending.expiresAt - ui.now + 59_999) / 60_000)
    line("Ends in $minutes min.", color = Quiet, small = true)
    row("Cancel waiting note", tone = Tone.DANGER, enabled = ui.canAct) { client.cancelQueued(chat) }
  } else if (chat.conversationId in client.canQueue) {
    row("Wait for chat", icon = Icons.Filled.Schedule, enabled = ui.canAct) { client.queueSend(chat) }
  }
}

private fun ScalingLazyListScope.sendOutcome(ui: Ui, conversation: String, chat: Chat?) {
  val client = ui.client
  val draft = client.draft(conversation)
  val feedback = client.feedback[conversation]
  // The waiting lines above already say this.
  if (feedback != null && !(chat?.pending != null && feedback == "Waiting for the chat to be free.")) line(feedback, small = true)
  else if (draft.attempted && !draft.sent && conversation !in client.sending && chat?.pending == null) {
    line(recovery("WATCH_DELIVERY_UNKNOWN"), small = true)
  }
}

private fun ScalingLazyListScope.sayStamp(text: String) = line(text, color = Quiet, small = true)

fun ScalingLazyListScope.botPage(
  ui: Ui, key: String, stamp: Stamp, replyAge: String?, wholeReply: Boolean, showWhole: () -> Unit,
) {
  val client = ui.client
  val snapshot = ui.snapshot
  val bot = snapshot?.bots?.find { it.key == key }
  if (snapshot == null || bot == null) {
    line("Refresh to reconnect to this Bot.")
    row("Refresh", enabled = !client.refreshing) { client.refresh() }
    return
  }
  snapshotNotice(ui, snapshot, stamp.time, stamp.age)
  item { Face(bot.look, bot.initial, bot.state, 56.dp, client.store, client.picturesVersion) }
  line(bot.name, bold = true)
  line(botStateText(bot), color = stateColor(bot.state), small = true)
  if (bot.state == "needsYou") {
    row("Answer what it asks", icon = Icons.Filled.PriorityHigh, iconTint = Attention) { ui.nav.open(Route.Requests) }
  }
  val detail = client.botDetails[bot.key]
  if (detail != null && detail.reply.isNotEmpty()) {
    sayStamp("Latest reply" + (replyAge?.let { " · $it" } ?: ""))
    item {
      MarkdownText(if (wholeReply) markdownBlocks(detail.reply) else markdownPreview(detail.reply, 240))
    }
    if (detail.reply.length > 240 && !wholeReply) row("Show more") { showWhole() }
  }
  val chat = bot.chat?.let { snapshot.conversation(it.conversationId) }
  if (chat != null) {
    val conversation = chat.conversationId
    val draft = client.draft(conversation)
    voiceEntry(ui, snapshot, chat, "Talk", stamp)
    voiceFailure(ui, conversation)
    row(if (draft.text.isEmpty()) "Type or speak" else "Review your note", icon = Icons.Filled.Keyboard) {
      ui.nav.open(Route.Note(key))
    }
    if (client.canLiveCall && !client.hasCallScreen) {
      row("Call", icon = Icons.Filled.Call, enabled = ui.canAct) { client.startCall(chat, bot.key) }
    }
    if (snapshot.quickAsks.isNotEmpty()) row("Quick asks", icon = Icons.Filled.Chat) { ui.nav.open(Route.QuickAsks(key)) }
    sayStamp(
      detail?.chatTitle?.let { "Goes to “$it” on ${bot.computer}." } ?: "Goes to its newest chat on ${bot.computer}.",
    )
  } else if (bot.state == "offline") {
    val computer = bot.computer.ifEmpty { "Its computer" }
    line("$computer is not connected. Nothing can be sent to ${bot.name} until it is.", small = true)
  } else {
    line("Start a chat with this Bot on your phone.", small = true)
  }
  val routines = client.routines[bot.key].orEmpty()
  if (routines.isNotEmpty()) header("Routines")
  for (routine in routines) {
    item {
      ActionChip(routine.name, secondary = if (routine.paused) "Paused" else routine.nextRunAt?.let { "Next ${weekdayTime(it)}" }) {
        ui.nav.open(Route.RoutinePage(key, routine.id))
      }
    }
  }
  bot.look.credit?.let { sayStamp(it) }
}

/** The note before it goes: who it is for, the text, Send, and saying it again. */
fun ScalingLazyListScope.notePage(ui: Ui, key: String, stamp: Stamp) {
  val client = ui.client
  val snapshot = ui.snapshot
  val bot = snapshot?.bots?.find { it.key == key }
  val conversation = bot?.chat?.conversationId.orEmpty()
  val chat = snapshot?.conversation(conversation)
  if (snapshot == null || bot == null || chat == null) {
    line("Refresh to reconnect to this Bot. Your draft stays here.")
    row("Refresh", enabled = !client.refreshing) { client.refresh() }
    return
  }
  line("To ${bot.name}", bold = true)
  noteBody(ui, snapshot, chat, stamp, "Send", "Talk")
}

/** The draft and what can be done with it, shared by a Bot's note and an agent's page. */
private fun ScalingLazyListScope.noteBody(
  ui: Ui, snapshot: Snapshot, chat: Chat, stamp: Stamp, sendLabel: String, talkLabel: String,
) {
  val client = ui.client
  val conversation = chat.conversationId
  val draft = client.draft(conversation)
  val sending = conversation in client.sending
  if (draft.text.isNotEmpty()) line(draft.text, center = false)
  if (!draft.attempted) {
    row(if (draft.text.isEmpty()) "Type or speak a note" else "Change the note", icon = Icons.Filled.Keyboard) {
      ui.type(conversation, "Your note")
    }
  }
  if (draft.text.length > MAX_NOTE) line("Keep your note under 2,000 characters.", small = true)
  if (!draft.sent) {
    row(if (sending) "Sending…" else sendLabel, icon = Icons.Filled.Send, tone = Tone.PRIMARY,
      enabled = draft.canSend && ui.canAct && !sending) { client.send(chat) }
  }
  waiting(ui, chat, stamp)
  if (!draft.attempted && !draft.sent && snapshot.capabilities?.voiceNotes?.available != false) {
    if (client.voiceState == VoiceState.Idle && draft.text.isNotEmpty()) {
      row("Say it again", icon = Icons.Filled.Mic, enabled = ui.canAct) {
        client.newNote(conversation)
        client.startVoice(chat)
      }
    } else {
      talkButton(ui, chat, talkLabel, stamp)
    }
  }
  if (!ui.canAct) line("Open Amble on your phone to send. Your draft stays here.", color = Quiet, small = true)
  sendOutcome(ui, conversation, chat)
  if (draft.sent || (draft.attempted && !sending && chat.pending == null)) {
    row("New message") { client.newNote(conversation) }
  } else if (draft.text.isNotEmpty()) {
    row("Discard draft", tone = Tone.DANGER, enabled = !sending) {
      ui.nav.open(
        Route.Confirm("Discard this draft?", "A message already received by the computer keeps running.", "Discard draft") {
          client.newNote(conversation)
        },
      )
    }
  }
}

fun ScalingLazyListScope.quickAsks(ui: Ui, key: String) {
  val client = ui.client
  val snapshot = ui.snapshot
  val bot = snapshot?.bots?.find { it.key == key }
  val conversation = bot?.chat?.conversationId.orEmpty()
  header("Quick asks")
  if (bot == null || conversation.isEmpty() || snapshot.quickAsks.isEmpty()) {
    line("Write quick asks in Amble's watch settings on your phone.", small = true)
    return
  }
  for (ask in snapshot.quickAsks) {
    row(ask) {
      // A note whose delivery is unconfirmed is left as it is; the review screen says so.
      if (client.draft(conversation).sent) client.newNote(conversation)
      client.edit(conversation, ask)
      ui.nav.open(Route.Note(key))
    }
  }
  row("Type or speak", icon = Icons.Filled.Keyboard) { ui.nav.open(Route.Note(key)) }
  line("To ${bot.name}. You check it before it is sent.", color = Quiet, small = true)
}

fun ScalingLazyListScope.routinePage(ui: Ui, botKey: String, routineId: String, next: String?, lastRun: String?) {
  val client = ui.client
  val bot = ui.snapshot?.bots?.find { it.key == botKey }
  val routine = client.routineDetails[routineId]
  if (bot == null || routine == null) {
    line(client.routineFeedback[routineId] ?: "Reading this routine…", small = true)
    row("Try again", enabled = bot != null && client.reachable) { bot?.let { client.openRoutine(it, routineId) } }
    return
  }
  line(routine.name, bold = true)
  line("${bot.name} · ${routine.computer}", color = Quiet, small = true)
  if (routine.paused) line("Paused", color = Quiet, small = true)
  else if (next != null) line("Next $next", color = Quiet, small = true)
  line(lastRun ?: "It has not run yet.", small = true,
    color = if (routine.lastRun?.status == "failed") Danger else Color.White)
  val unconfirmed = routineId in client.routineUnconfirmed
  val starting = routineId in client.routineRunning
  row(
    if (starting) "Starting…" else if (routine.running) "Running" else "Run now",
    icon = Icons.Filled.PlayArrow, tone = Tone.PRIMARY,
    enabled = !routine.running && !starting && !unconfirmed && ui.canAct,
  ) {
    ui.nav.open(Route.Confirm("Run “${routine.name}” now?", "", "Run now") { client.runRoutine(bot, routineId) })
  }
  if (unconfirmed || routine.running) row("Check runs", enabled = client.reachable) { client.openRoutine(bot, routineId) }
  client.routineFeedback[routineId]?.let { line(it, small = true) }
  line("Change routines on your phone or computer.", color = Quiet, small = true)
}


/** A chat outside the Bots list: status, approval and message. */
fun ScalingLazyListScope.agentPage(ui: Ui, conversation: String, stamp: Stamp, seenEnd: Set<String>) {
  val client = ui.client
  val snapshot = ui.snapshot
  val chat = snapshot?.chats?.find { it.conversationId == conversation }
  if (snapshot == null || chat == null) {
    line("Refresh to reconnect to this agent.")
    row("Refresh agents", enabled = !client.refreshing) { client.refresh() }
    val draft = client.draft(conversation)
    if (draft.text.isNotEmpty()) line(draft.text, center = false)
    return
  }
  snapshotNotice(ui, snapshot, stamp.time, stamp.age)
  line(chat.title, bold = true)
  line(listOf(chat.project, chat.computer).filter { it.isNotEmpty() }.joinToString(" · "), color = Quiet, small = true)
  line("${chat.mark} ${chat.statusLabel}", color = stateColor(chat.status))
  if (chat.latestReply.isNotEmpty()) line(chat.latestReply, center = false)
  if (chat.status == "needsInput" && chat.approval == null) line("Review this request on your phone.", small = true)
  if (!client.hasCallScreen) {
    val calls = snapshot.capabilities?.liveCalls
    if (client.canLiveCall) {
      row("Call agent", icon = Icons.Filled.Call, enabled = ui.canAct) { client.startCall(chat) }
    } else if (calls?.reason != null && calls.reason != "unavailable") {
      capabilityReason(calls.reason)?.let { line("Calls: $it", color = Quiet, small = true) }
    }
  }
  chat.approval?.let { approval(ui, snapshot, chat, it, seenEnd) }
  voiceFailure(ui, conversation)
  client.failure?.takeIf { it.conversation == conversation }?.let {
    row("Try again", enabled = ui.canAct && !client.voiceState.busy) { client.retryVoice(chat) }
  }
  if (client.talkMode) client.audioNotice?.let {
    line(it, small = true)
    row("Continue", enabled = ui.canAct) { client.continueTalking(chat) }
  }
  if (client.speaking) row("Stop speaking", icon = Icons.Filled.VolumeOff) { client.stopSpeaking() }
  header("Message")
  val voice = snapshot.capabilities?.voiceNotes
  if (voice != null && !voice.available) {
    line(capabilityReason(voice.reason) ?: "Voice notes are unavailable right now.", color = Quiet, small = true)
  }
  if (chat.pending == null) queueSentence(chat.queueResult)?.takeIf { client.feedback[conversation] == null }?.let {
    line(it, small = true)
  }
  noteBody(ui, snapshot, chat, stamp, "Send to agent", if (client.talkMode) "Reply" else "Dictate to phone")
  for (text in snapshot.quickAsks) {
    val draft = client.draft(conversation)
    if (!draft.attempted || draft.sent) row(text) {
      if (client.draft(conversation).sent) client.newNote(conversation)
      client.edit(conversation, text)
    }
  }
  line(AUDIO_NOTICE, color = Quiet, small = true)
}

const val APPROVAL_END = "approval-end"

private fun ScalingLazyListScope.approval(
  ui: Ui, snapshot: Snapshot, chat: Chat, approval: Approval, seenEnd: Set<String>,
) {
  val client = ui.client
  header("Approval needed")
  line(approval.title, bold = true)
  if (approval.command != null) commandBlock(approval.command) else line(approval.detail, color = Quiet, small = true)
  // On screen only once the reader reaches the end of the command.
  line(if (approval.redacted) "Secrets are hidden." else " ", color = Quiet, small = true, key = APPROVAL_END)
  if (approval.truncated) {
    line("The command was too long to show in full. Allow is disabled here; review it on your phone.", color = Attention, small = true)
  }
  snapshot.capabilities?.approvals?.takeIf { !it.available }?.let { readiness ->
    capabilityReason(readiness.reason)?.let { line(it, color = Quiet, small = true) }
  }
  val locked = approval.id in client.lockedApprovals
  val busy = approval.id in client.answering
  row(if (busy) "Sending…" else "Allow once", icon = Icons.Filled.Check, tone = Tone.PRIMARY,
    enabled = !locked && !busy && ui.canAct && !approval.truncated && approval.id in seenEnd) {
    ui.nav.open(
      Route.Confirm("Allow this request once?", "It runs on your computer. This does not allow future requests.", "Allow once") {
        client.snapshot?.chats?.find { it.conversationId == chat.conversationId }?.let { client.respond(it, "allow") }
      },
    )
  }
  row("Deny", tone = Tone.DANGER, enabled = !locked && !busy && ui.canAct) { client.respond(chat, "deny") }
  if (!ui.canAct) line("Open Amble on your phone to answer.", color = Quiet, small = true)
  client.approvalFeedback[approval.id]?.let { line(it, small = true) }
}

/** What became of a note that was waiting for its chat, so it does not just disappear. */
fun queueSentence(result: String?): String? = when (result) {
  "sent" -> "The waiting message was sent."
  "expired" -> "The waiting message expired and was not sent."
  "unknown" -> "The waiting message is unconfirmed. Check on your phone."
  else -> null
}
