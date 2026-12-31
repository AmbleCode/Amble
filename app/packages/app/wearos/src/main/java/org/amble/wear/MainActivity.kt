package org.amble.wear

import android.Manifest
import android.app.RemoteInput
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.view.WindowManager
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.wear.ambient.AmbientLifecycleObserver
import androidx.wear.compose.foundation.lazy.AutoCenteringParams
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope
import androidx.wear.compose.foundation.lazy.ScalingLazyListState
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.material.Colors
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.material.PositionIndicator
import androidx.wear.compose.material.Scaffold
import androidx.wear.compose.material.SwipeToDismissBox
import androidx.wear.compose.material.TimeText
import androidx.wear.compose.material.scrollAway
import androidx.wear.input.RemoteInputIntentHelper
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** A tile, complication or shortcut that asks for a call. */
const val EXTRA_TALK = "org.amble.wear.TALK"

class MainActivity : ComponentActivity() {
  private lateinit var client: WatchClient
  private var microphone: ((Boolean) -> Unit)? = null
  private val permission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
    microphone?.invoke(granted)
    microphone = null
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    client = WatchClient.shared(this)
    client.requestMicrophone = { answer ->
      if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) answer(true)
      else {
        microphone = answer
        permission.launch(Manifest.permission.RECORD_AUDIO)
      }
    }
    // Keeps the app, dimmed, on an always-on display instead of dropping to the watch face.
    runCatching {
      lifecycle.addObserver(AmbientLifecycleObserver(this, object : AmbientLifecycleObserver.AmbientLifecycleCallback {}))
    }
    lifecycleScope.launch {
      repeatOnLifecycle(Lifecycle.State.RESUMED) {
        client.refresh()
        var waited = 0
        while (true) {
          delay(1_000)
          client.dropExpired()
          // Faster while a sent note waits for its reply.
          if (++waited >= if (client.isAwaitingReply) 3 else 30) {
            waited = 0
            client.refresh()
          }
        }
      }
    }
    val version = runCatching {
      packageManager.getPackageInfo(packageName, 0).let { "${it.versionName} (${it.longVersionCode})" }
    }.getOrDefault("")
    setContent { AmbleWatch(client, version) }
    if (savedInstanceState == null) talk(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    talk(intent)
  }

  private fun talk(intent: Intent?) {
    if (intent?.getBooleanExtra(EXTRA_TALK, false) == true) {
      intent.removeExtra(EXTRA_TALK)
      client.requestCall("complication")
    }
  }

  override fun onResume() {
    super.onResume()
    client.sceneChanged(Scene.ACTIVE)
  }

  override fun onPause() {
    client.sceneChanged(Scene.INACTIVE)
    super.onPause()
  }

  override fun onStop() {
    if (!isChangingConfigurations) client.sceneChanged(Scene.BACKGROUND)
    super.onStop()
  }

  override fun onDestroy() {
    client.requestMicrophone = null
    super.onDestroy()
  }

  /** The screen stays on while something is being recorded, said or called. */
  fun keepAwake(value: Boolean) {
    if (value) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
  }
}

@Composable
private fun AmbleWatch(client: WatchClient, version: String) {
  val context = LocalContext.current
  val nav = remember { Nav() }
  var now by remember { mutableStateOf(System.currentTimeMillis()) }
  var deferred by remember { mutableStateOf<String?>(null) }
  LaunchedEffect(Unit) {
    while (true) {
      now = System.currentTimeMillis()
      delay(1_000)
    }
  }
  val busy = client.call != null || client.voiceState.busy || client.speaking
  LaunchedEffect(busy) { (context as? MainActivity)?.keepAwake(busy) }

  // Outside the lists, so the text is not lost when the activity is rebuilt.
  var typing by rememberSaveable { mutableStateOf<String?>(null) }
  val input = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) {
    val text = it.data?.let { data -> RemoteInput.getResultsFromIntent(data) }
      ?.getCharSequence("reply")?.toString()?.trim().orEmpty()
    val conversation = typing
    typing = null
    if (conversation != null && text.isNotEmpty()) client.edit(conversation, text)
  }
  val type: (String, String) -> Unit = { conversation, label ->
    val intent = RemoteInputIntentHelper.createActionRemoteInputIntent()
    RemoteInputIntentHelper.putRemoteInputsExtra(intent, listOf(RemoteInput.Builder("reply").setLabel(label).build()))
    typing = conversation
    // Launched without asking first: package visibility hides the input screen from such a query.
    try {
      input.launch(intent)
    } catch (_: ActivityNotFoundException) {
      Toast.makeText(context, "This watch has no input screen.", Toast.LENGTH_LONG).show()
    }
  }

  val ui = Ui(client, nav, now, type, version)
  // Back to the call once the note reviewed during it has gone.
  LaunchedEffect(client.callTurns.size) {
    if (client.call != null && client.callHidden && client.callTurns.lastOrNull()?.person == true &&
      (nav.current is Route.Note || nav.current is Route.AgentPage)
    ) {
      nav.back()
      client.callHidden = false
    }
  }

  val inCall = client.hasCallScreen && !client.callHidden && nav.current !is Route.Confirm
  val hideCall = {
    if (client.incomingCall != null || client.call != null || client.connectingCall != null) client.callHidden = true
    else {
      client.dismissFailedCall()
      client.dismissEndedCall()
    }
  }
  BackHandler(enabled = inCall || nav.stack.size > 1) { if (inCall) hideCall() else nav.back() }

  val accent = accentColor(client.snapshot?.accent)
  MaterialTheme(colors = Colors(primary = accent, primaryVariant = accent, onPrimary = androidx.compose.ui.graphics.Color.Black)) {
    CompositionLocalProvider(LocalNow provides now) {
      val holder = rememberSaveableStateHolder()
      val under: Route? = if (inCall) nav.current else nav.stack.getOrNull(nav.stack.size - 2)
      SwipeToDismissBox(
        onDismissed = { if (inCall) hideCall() else nav.back() },
        backgroundKey = under?.toString() ?: "none",
        contentKey = if (inCall) "call" else nav.current.toString(),
        hasBackground = under != null,
        modifier = Modifier.fillMaxSize(),
      ) { isBackground ->
        if (inCall && !isBackground) {
          val approval = callApproval(client, now)?.takeIf { it.id != deferred }
          if (approval != null) {
            key("approval") { Page { state -> { callApprovalCard(ui, approval) { deferred = approval.id } } } }
          } else {
            val stamp = stamp(client)
            key("call") { Page { _ -> { callPage(ui, stamp) } } }
          }
        } else {
          val route = if (isBackground) under else nav.current
          if (route != null) holder.SaveableStateProvider(route.toString()) { Screen(ui, route) }
        }
      }
    }
  }
}

@Composable
private fun stamp(client: WatchClient): Stamp {
  val updated = client.snapshot?.updatedAt ?: 0
  return Stamp(clockTime(updated), relative(updated))
}

/** One scrolling page with the time above it. */
@Composable
private fun Page(content: @Composable (ScalingLazyListState) -> (ScalingLazyListScope.() -> Unit)) {
  val state = rememberScalingLazyListState(initialCenterItemIndex = 0)
  val body = content(state)
  // The time leaves with the top of the page instead of covering what scrolls under it.
  Scaffold(timeText = { TimeText(modifier = Modifier.scrollAway(state, itemIndex = 0)) }, positionIndicator = { PositionIndicator(scalingLazyListState = state) }) {
    // The default centres the second item, so a round screen cuts off the first one for good.
    ScalingLazyColumn(
      modifier = Modifier.fillMaxWidth(),
      state = state,
      autoCentering = AutoCenteringParams(itemIndex = 0),
      content = body,
    )
  }
}

/** True once the marker with this key has been on screen. */
@Composable
private fun seen(state: ScalingLazyListState, marker: String, subject: Any?): Boolean {
  var reached by remember(subject) { mutableStateOf(false) }
  val visible by remember(state, marker) {
    derivedStateOf { state.layoutInfo.visibleItemsInfo.any { it.key == marker } }
  }
  LaunchedEffect(visible, subject) { if (visible) reached = true }
  return reached
}

@Composable
private fun Screen(ui: Ui, route: Route) {
  val client = ui.client
  val stamp = stamp(client)
  when (route) {
    Route.Home -> Page { { home(ui, stamp) } }
    Route.Agents -> Page { { agents(ui, stamp) } }
    Route.Requests -> Page { { requests(ui, stamp) } }
    Route.Settings -> Page { { settings(ui, stamp) } }
    Route.Voice -> Page { { voiceSettings(ui) } }
    Route.CallLog -> {
      var events by remember { mutableStateOf(client.recentCalls()) }
      val times = logTime()
      Page { { callLog(ui, events, times) { client.clearCallLog(); events = emptyList() } } }
    }
    Route.Problems -> {
      var events by remember { mutableStateOf(client.recentProblems()) }
      val times = logTime()
      Page { { problemLog(ui, events, times) { client.clearProblems(); events = emptyList() } } }
    }
    is Route.BotPage -> {
      var whole by rememberSaveable { mutableStateOf(false) }
      val bot = ui.snapshot?.bots?.find { it.key == route.key }
      // The reply is read when the Bot is opened and again when the phone has something newer.
      LaunchedEffect(route.key, ui.snapshot?.updatedAt) { bot?.let(client::openBot) }
      // A transcript only fills the draft: open the review screen for it.
      val draft = client.draft(bot?.chat?.conversationId.orEmpty())
      var wasEmpty by remember { mutableStateOf(draft.text.isEmpty()) }
      LaunchedEffect(draft.text) {
        if (wasEmpty && draft.text.isNotEmpty() && !draft.attempted && ui.nav.current == route) {
          ui.nav.open(Route.Note(route.key))
        }
        wasEmpty = draft.text.isEmpty()
      }
      val age = client.botDetails[route.key]?.let { relative(it.updatedAt) }
      Page { { botPage(ui, route.key, stamp, age, whole) { whole = true } } }
    }
    is Route.Note -> Page { { notePage(ui, route.key, stamp) } }
    is Route.QuickAsks -> Page { { quickAsks(ui, route.key) } }
    is Route.RoutinePage -> {
      val bot = ui.snapshot?.bots?.find { it.key == route.botKey }
      LaunchedEffect(route.routineId, ui.snapshot?.sessionId) { bot?.let { client.openRoutine(it, route.routineId) } }
      val routine = client.routineDetails[route.routineId]
      val next = routine?.nextRunAt?.let { weekdayTime(it) }
      val lastRun = routine?.lastRun?.let {
        when (it.status) {
          "succeeded" -> "✓ Last run worked, ${relative(it.at)}"
          "failed" -> "▲ Last run failed, ${relative(it.at)}"
          else -> "Running since ${clockTime(it.at)}"
        }
      }
      Page { { routinePage(ui, route.botKey, route.routineId, next, lastRun) } }
    }
    is Route.RequestPage -> {
      // The request as first read, so its outcome can still be shown after it leaves the list.
      val shown = remember { client.snapshot?.asks?.find { it.id == route.id } }
      Page { state ->
        val reached = seen(state, REQUEST_END, route.id)
        val body: ScalingLazyListScope.() -> Unit = { requestPage(ui, route.id, shown, reached) }
        body
      }
    }
    is Route.AgentPage -> {
      var read by remember { mutableStateOf(emptySet<String>()) }
      val approval = ui.snapshot?.chats?.find { it.conversationId == route.conversation }?.approval?.id
      Page { state ->
        if (seen(state, APPROVAL_END, approval) && approval != null && approval !in read) read = read + approval
        val body: ScalingLazyListScope.() -> Unit = { agentPage(ui, route.conversation, stamp, read) }
        body
      }
    }
    is Route.Confirm -> Page {
      {
        line(route.title, bold = true)
        if (route.detail.isNotEmpty()) line(route.detail, color = Quiet, small = true)
        row(route.action, tone = Tone.PRIMARY) {
          ui.nav.back()
          route.run()
        }
        row("Cancel") { ui.nav.back() }
      }
    }
  }
}

@Composable
private fun logTime(): (Long) -> String {
  val context = LocalContext.current
  val format = remember { android.text.format.DateFormat.getTimeFormat(context) }
  return { format.format(it) }
}
