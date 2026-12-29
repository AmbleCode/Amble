package org.amble.wear

import android.app.RemoteInput
import android.content.ActivityNotFoundException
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
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.repeatOnLifecycle
import androidx.wear.compose.foundation.lazy.AutoCenteringParams
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope
import androidx.wear.compose.foundation.lazy.ScalingLazyListState
import androidx.wear.compose.material.Chip
import androidx.wear.compose.material.ChipDefaults
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.material.PositionIndicator
import androidx.wear.compose.material.Scaffold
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
    setContent { MaterialTheme { AmbleWatch(link, lifecycle) } }
  }
}

private const val REFRESH_MS = 30_000L
private const val MAX_NOTE = 2000

/** What is open. Ids are looked up in the current snapshot, never kept as copies. */
private sealed interface Screen {
  data object Home : Screen
  data class OpenChat(val conversationId: String) : Screen
  data class OpenAsk(val id: String) : Screen
  data class Review(val conversationId: String, val text: String) : Screen
  data class Confirm(val back: Screen, val command: String, val allow: () -> Unit) : Screen
}

@Composable
private fun AmbleWatch(link: PhoneLink, lifecycle: Lifecycle) {
  var snapshot by remember { mutableStateOf<Snapshot?>(null) }
  var screen by remember { mutableStateOf<Screen>(Screen.Home) }
  /** What became of the last thing the person did. */
  var notice by remember { mutableStateOf<String?>(null) }
  /** Why the phone could not be asked, until it answers again. */
  var failure by remember { mutableStateOf<String?>(null) }
  var busy by remember { mutableStateOf(false) }
  var now by remember { mutableStateOf(System.currentTimeMillis()) }
  val scope = rememberCoroutineScope()
  val homeList = remember { ScalingLazyListState(initialCenterItemIndex = 0) }
  // Every other screen starts at its top, wherever the list behind it was scrolled to.
  val list =
    if (screen == Screen.Home) homeList
    else remember(screen) { ScalingLazyListState(initialCenterItemIndex = 0) }

  /** A new notice is the first line, so bring it on screen. */
  fun showTop(target: ScalingLazyListState = list) {
    scope.launch { target.scrollToItem(0) }
  }

  fun receive(incoming: Snapshot) {
    snapshot = nextSnapshot(snapshot, incoming, System.currentTimeMillis())
    now = System.currentTimeMillis()
    // Nothing waits any more, so stop saying that something does.
    if (notice == WAITING_SENTENCE && snapshot?.chats?.none { it.queuedId != null } == true) {
      notice = null
    }
  }

  suspend fun refresh(): Boolean {
    val reply = link.request(JSONObject().put("version", 1).put("action", "refresh"))
    val received = reply?.optJSONObject("snapshot")?.let(::parseSnapshot)
    if (received != null) {
      receive(received)
      failure = null
    } else {
      failure = recovery(reply?.optString("code"))
    }
    return received != null
  }

  DisposableEffect(link) {
    val listener = link.listener {
      receive(it)
      if (it.fresh(System.currentTimeMillis())) failure = null
    }
    link.add(listener)
    onDispose { link.remove(listener) }
  }
  LaunchedEffect(link) {
    link.last()?.let(::receive)
    while (true) {
      delay(5_000)
      now = System.currentTimeMillis()
      // Old status is dropped even when no newer snapshot arrives.
      if (snapshot?.retained(now) == false) snapshot = null
    }
  }
  // As on the Apple Watch: ask when the app comes to the front, and again while it stays there.
  LaunchedEffect(link, lifecycle) {
    lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
      now = System.currentTimeMillis()
      while (true) {
        refresh()
        delay(REFRESH_MS)
      }
    }
  }

  // Outside the list, so the result is not lost when the list or the activity is rebuilt.
  var replyTo by rememberSaveable { mutableStateOf<String?>(null) }
  val input = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) {
    val text = it.data?.let { data: Intent -> RemoteInput.getResultsFromIntent(data) }
      ?.getCharSequence("reply")?.toString()?.trim().orEmpty()
    val chatId = replyTo
    if (chatId == null || text.isEmpty()) return@rememberLauncherForActivityResult
    if (text.length > MAX_NOTE) {
      notice = "That reply is too long to send from the watch."
      showTop()
    } else {
      notice = null
      screen = Screen.Review(chatId, text)
    }
  }

  /** The watch's own voice and keyboard input. The text is reviewed before it is sent. */
  fun reply(conversationId: String) {
    val intent = RemoteInputIntentHelper.createActionRemoteInputIntent()
    RemoteInputIntentHelper.putRemoteInputsExtra(
      intent,
      listOf(RemoteInput.Builder("reply").setLabel("Reply").build()),
    )
    replyTo = conversationId
    // Launched without asking first: package visibility hides the input screen from such a query.
    try {
      input.launch(intent)
    } catch (_: ActivityNotFoundException) {
      notice = "This watch has no input screen."
      showTop()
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
    // The same screen keeps its scroll position, so show where the outcome appears.
    showTop(if (back == Screen.Home) homeList else list)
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

  Scaffold(positionIndicator = { PositionIndicator(scalingLazyListState = list) }) {
  // A new list per screen, so none opens at the scroll position of the one before it.
  key(list) {
  // The default centres the second item, so a round screen cuts off the first one for good.
  ScalingLazyColumn(
    modifier = Modifier.fillMaxWidth(),
    state = list,
    autoCentering = AutoCenteringParams(itemIndex = 0),
  ) {
    notice?.let { line(it) }
    failure?.let { line(it) }
    when (val open = screen) {
      Screen.Home -> {
        if (current == null) {
          // A failed check already says to open Amble on the phone.
          if (failure == null) line("Open Amble on your phone to share chats with this watch.")
        } else if (!fresh) line("Last known status. Refresh before acting.")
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
          failure = null
          showTop()
          scope.launch { notice = if (refresh()) "Connected to your phone." else null }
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
          if (approval == null && chat.status == "needsInput") {
            line("Review this request on your phone.")
          }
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
          if (chat.queuedId == null) queueSentence(chat.queueResult)?.let { line(it) }
          if (chat.queuedId != null) {
            line("One message is waiting for this chat.")
            if (fresh && !busy) row("Cancel waiting message", null) {
              act(open, null) {
                put("action", "cancelQueued").put("targetId", chat.id).put("queueId", chat.queuedId)
              }
            }
          }
          if (fresh && !busy) {
            replyRow { reply(chat.conversationId) }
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
          // The phone holds a note back only while the chat waits on the person.
          if (chat.status == "needsInput") row("Send when it is free", null) { send(true) }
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

private fun ScalingLazyListScope.replyRow(onClick: () -> Unit) {
  item {
    Chip(modifier = Modifier.fillMaxWidth(), label = { Text("Reply") }, onClick = onClick)
  }
}
