package org.amble.wear

import android.app.RemoteInput
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.wear.compose.foundation.lazy.AutoCenteringParams
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.material.Chip
import androidx.wear.compose.material.ChipDefaults
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.material.Text
import androidx.wear.input.RemoteInputIntentHelper
import java.util.UUID
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject

class MainActivity : ComponentActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val link = PhoneLink(applicationContext)
    setContent { MaterialTheme { AmbleWatch(link) } }
  }
}

/** What is open. Ids are looked up in the current snapshot, never kept as copies. */
private sealed interface Screen {
  data object Home : Screen
  data class OpenChat(val conversationId: String) : Screen
  data class OpenAsk(val id: String) : Screen
  data class Review(val conversationId: String, val text: String) : Screen
  data class Confirm(val back: Screen, val command: String, val allow: () -> Unit) : Screen
}

@Composable
private fun AmbleWatch(link: PhoneLink) {
  var snapshot by remember { mutableStateOf<Snapshot?>(null) }
  var screen by remember { mutableStateOf<Screen>(Screen.Home) }
  var notice by remember { mutableStateOf<String?>(null) }
  var busy by remember { mutableStateOf(false) }
  var now by remember { mutableStateOf(System.currentTimeMillis()) }
  val scope = rememberCoroutineScope()

  fun receive(incoming: Snapshot) {
    snapshot = nextSnapshot(snapshot, incoming, System.currentTimeMillis())
    now = System.currentTimeMillis()
  }

  suspend fun refresh() {
    val reply = link.request(JSONObject().put("version", 1).put("action", "refresh"))
    val received = reply?.optJSONObject("snapshot")?.let(::parseSnapshot)
    if (received != null) {
      receive(received)
      notice = null
    } else {
      notice = recovery(reply?.optString("code"))
    }
  }

  DisposableEffect(link) {
    val listener = link.listener(::receive)
    link.add(listener)
    onDispose { link.remove(listener) }
  }
  LaunchedEffect(link) {
    link.last()?.let(::receive)
    refresh()
    while (true) {
      delay(5_000)
      now = System.currentTimeMillis()
      // Old status is dropped even when no newer snapshot arrives.
      if (snapshot?.retained(now) == false) snapshot = null
    }
  }

  val current = snapshot
  val fresh = current?.fresh(now) == true

  /** Sends one action bound to the snapshot on screen and reports only what was confirmed. */
  fun act(back: Screen, decision: String?, fill: JSONObject.() -> Unit) {
    val session = current?.sessionId ?: return
    if (busy) return
    busy = true
    screen = back
    notice = "Sending…"
    val messageId = UUID.randomUUID().toString()
    val body = JSONObject().put("version", 1).put("sessionId", session).apply(fill)
    if (body.getString("action") != "cancelQueued") body.put("messageId", messageId)
    scope.launch {
      val reply = link.request(body)
      val result =
        if (body.getString("action") == "cancelQueued" && reply?.optBoolean("ok") == true) "Cancelled."
        else outcomeSentence(reply, messageId, decision)
      refresh()
      notice = result
      busy = false
    }
  }

  BackHandler(enabled = screen != Screen.Home) {
    screen = when (val open = screen) {
      is Screen.Confirm -> open.back
      is Screen.Review -> Screen.OpenChat(open.conversationId)
      else -> Screen.Home
    }
    notice = null
  }

  // The default centres the second item, so a round screen cuts off the first one for good.
  ScalingLazyColumn(
    modifier = Modifier.fillMaxWidth(),
    state = rememberScalingLazyListState(initialCenterItemIndex = 0),
    autoCentering = AutoCenteringParams(itemIndex = 0),
  ) {
    notice?.let { line(it) }
    when (val open = screen) {
      Screen.Home -> {
        if (current == null) line("Open Amble on your phone to share chats with this watch.")
        else if (!fresh) line("Last known status. Refresh before acting.")
        current?.asks?.forEach { ask ->
          row("! ${ask.botName}", ask.title) { notice = null; screen = Screen.OpenAsk(ask.id) }
        }
        current?.chats?.forEach { chat ->
          row("${chat.mark} ${chat.title}", chat.statusLabel) {
            notice = null
            screen = Screen.OpenChat(chat.conversationId)
          }
        }
        if (current != null && current.chats.isEmpty()) line("No chats.")
        row("Check connection", null) {
          notice = "Checking…"
          scope.launch {
            refresh()
            if (notice == null) notice = "Connected to your phone."
          }
        }
      }

      is Screen.OpenAsk -> {
        val ask = current?.asks?.find { it.id == open.id }
        if (ask == null) line("This request is no longer waiting.")
        else {
          line("${ask.botName} · ${ask.computer}")
          line(ask.title)
          line(ask.command ?: ask.summary)
          if (ask.redacted) line("A secret was hidden.")
          ask.blockedSentence?.let { line(it) }
          fun answer(decision: String) = act(Screen.Home, decision) {
            put("action", "answer").put("askId", ask.id).put("decision", decision)
          }
          val live = fresh && !busy && !ask.expired(now)
          if (live && ask.canAllow) row("Allow once", null) {
            screen = Screen.Confirm(open, ask.command ?: ask.summary) { answer("allow") }
          }
          if (live && ask.deny) row("Deny", null) { answer("deny") }
        }
      }

      is Screen.OpenChat -> {
        val chat = current?.chats?.find { it.conversationId == open.conversationId }
        if (current == null || chat == null) line("This chat is no longer shared.")
        else {
          line("${chat.mark} ${chat.title}")
          line("${chat.statusLabel} · ${chat.computer}")
          val approval = chat.approval
          if (approval != null) {
            line(approval.title)
            line(approval.command ?: approval.detail)
            if (approval.redacted) line("A secret was hidden.")
            fun respond(decision: String) = act(open, decision) {
              put("action", "respond").put("targetId", chat.id)
                .put("approvalId", approval.id).put("decision", decision)
            }
            if (approval.truncated) line("Too long to show in full. Allow it on your phone.")
            else if (fresh && !busy) row("Allow once", null) {
              screen = Screen.Confirm(open, approval.command ?: approval.detail) { respond("allow") }
            }
            if (fresh && !busy) row("Deny", null) { respond("deny") }
          }
          if (chat.latestReply.isNotEmpty()) line(chat.latestReply)
          if (chat.queuedId != null) {
            line("One message is waiting for this chat.")
            if (fresh && !busy) row("Cancel waiting message", null) {
              act(open, null) {
                put("action", "cancelQueued").put("targetId", chat.id).put("queueId", chat.queuedId)
              }
            }
          }
          if (fresh && !busy) {
            replyRow { text -> screen = Screen.Review(chat.conversationId, text) }
            current.quickAsks.forEach { text ->
              row(text, null) { screen = Screen.Review(chat.conversationId, text) }
            }
          }
        }
      }

      is Screen.Review -> {
        val chat = current?.chats?.find { it.conversationId == open.conversationId }
        line(open.text)
        if (chat == null) line("This chat is no longer shared.")
        else if (fresh && !busy) {
          fun send(wait: Boolean) = act(Screen.OpenChat(chat.conversationId), null) {
            put("action", "send").put("targetId", chat.id).put("text", open.text)
            if (wait) put("queueIfBusy", true)
          }
          line("To ${chat.title}")
          row("Send", null) { send(false) }
          if (chat.status == "working") row("Send when it is free", null) { send(true) }
        } else line("Waiting for your phone.")
      }

      is Screen.Confirm -> {
        line("Allow this once?")
        line(open.command)
        row("Allow once", null) { open.allow() }
        row("Cancel", null) { screen = open.back }
      }
    }
    // Actions are hidden on an old snapshot, so every screen can ask for a new one.
    if (!fresh && !busy && screen != Screen.Home) {
      row("Refresh", null) { scope.launch { refresh() } }
    }
  }
}

private fun ScalingLazyListScope.line(text: String) {
  item {
    Text(text, modifier = Modifier.fillMaxWidth(), textAlign = TextAlign.Center)
  }
}

private fun ScalingLazyListScope.row(label: String, secondary: String?, onClick: () -> Unit) {
  item {
    Chip(
      modifier = Modifier.fillMaxWidth(),
      colors = ChipDefaults.secondaryChipColors(),
      label = { Text(label, maxLines = 2) },
      secondaryLabel = secondary?.let { { Text(it, maxLines = 1) } },
      onClick = onClick,
    )
  }
}

/** The watch's own voice and keyboard input. The text is reviewed before it is sent. */
private fun ScalingLazyListScope.replyRow(onText: (String) -> Unit) {
  item {
    val context = LocalContext.current
    val input = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) {
      val text = it.data?.let { data: Intent -> RemoteInput.getResultsFromIntent(data) }
        ?.getCharSequence("reply")?.toString()?.trim().orEmpty()
      if (text.isNotEmpty() && text.length <= 2000) onText(text)
    }
    Chip(
      modifier = Modifier.fillMaxWidth(),
      label = { Text("Reply") },
      onClick = {
        val intent = RemoteInputIntentHelper.createActionRemoteInputIntent()
        RemoteInputIntentHelper.putRemoteInputsExtra(
          intent,
          listOf(RemoteInput.Builder("reply").setLabel("Reply").build()),
        )
        // A watch without an input screen must not crash the app.
        if (intent.resolveActivity(context.packageManager) != null) input.launch(intent)
      },
    )
  }
}
