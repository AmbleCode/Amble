package org.amble.wear

import android.annotation.SuppressLint
import android.content.Context
import android.os.SystemClock
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.util.UUID
import kotlinx.coroutines.Job
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject

private fun <T> state(value: T) = mutableStateOf(value)

private fun message(action: String) = JSONObject().put("version", 1).put("action", action)

/** Where the app is. Screen off or another app in front is `BACKGROUND`. */
enum class Scene { ACTIVE, INACTIVE, BACKGROUND }

/**
 * The app's one client, used by the screens and the background service. It follows
 * watchos/WatchClient.swift. Everything here runs on the main thread.
 */
class WatchClient private constructor(private val context: Context) {
  val store = Store(context)
  private val link = PhoneLink(context)
  private val scope = MainScope()
  private val recorder = Recorder()
  private val speaker = Speaker(context) { speaking = it; if (!it) audio.drop() }
  private val audio = AudioWatch(context) { interrupted() }

  var snapshot by state<Snapshot?>(null)
    private set
  var reachable by state(false)
    private set
  /** The phone took back what it shared and has not shared again. */
  var contentHidden by state(false)
    private set
  var refreshing by state(false)
    private set
  var refreshError by state<String?>(null)
    private set
  var sending by state(emptySet<String>())
    private set
  var feedback by state(emptyMap<String, String>())
    private set
  /** Chats whose last Send was refused because they were busy. */
  var canQueue by state(emptySet<String>())
    private set
  var answering by state(emptySet<String>())
    private set
  var lockedApprovals by state(emptySet<String>())
    private set
  var approvalFeedback by state(emptyMap<String, String>())
    private set
  var askOutcomes by state(emptyMap<String, Outcome>())
    private set
  var askSending by state(emptySet<String>())
    private set
  var askFeedback by state(emptyMap<String, String>())
    private set
  var botDetails by state(emptyMap<String, BotDetail>())
    private set
  var routines by state(emptyMap<String, List<Routine>>())
    private set
  var routineDetails by state(emptyMap<String, RoutineDetail>())
    private set
  var routineRunning by state(emptySet<String>())
    private set
  var routineUnconfirmed by state(emptySet<String>())
    private set
  var routineFeedback by state(emptyMap<String, String>())
    private set
  var picturesVersion by state(0)
    private set
  var voiceState by state<VoiceState>(VoiceState.Idle)
    private set
  var voiceConversation by state<String?>(null)
    private set
  var failure by state<Failure?>(null)
    private set
  var audioNotice by state<String?>(null)
    private set
  var speaking by state(false)
    private set
  var call by state<CallInfo?>(null)
    private set
  var incomingCall by state<CallInfo?>(null)
    private set
  var connectingCall by state<CallAttempt?>(null)
    private set
  var failedCall by state<CallAttempt?>(null)
    private set
  var endedCall by state<EndedCall?>(null)
    private set
  var callTurns by state(emptyList<CallTurn>())
    private set
  var callNotice by state<String?>(null)
    private set
  var callConversation by state<String?>(null)
    private set
  /** The call screen is put away while the call goes on. */
  var callHidden by state(false)

  private var talk by state(store.talkMode)
  var talkMode: Boolean
    get() = talk
    set(value) {
      talk = value
      store.talkMode = value
      if (!value) stopTalking()
    }
  private var background by state(store.background)
  var backgroundEnabled: Boolean
    get() = background
    set(value) {
      background = value
      store.background = value
      problem("background", if (value) "ENABLED" else "DISABLED")
      Refresh.schedule(context, value)
      if (value) {
        snapshot?.takeIf { it.retained(now()) }?.let(::updateGlance)
        flushProblems()
      } else {
        audioNotice = null
        clearGlance()
      }
    }
  private var openCalls by state(store.callOnOpen)
  var callOnOpen: Boolean
    get() = openCalls
    set(value) {
      openCalls = value
      store.callOnOpen = value
    }
  private var faceBot by state(store.botOnFace)
  var botOnFace: Boolean
    get() = faceBot
    set(value) {
      faceBot = value
      store.botOnFace = value
      snapshot?.let(::updateGlance)
    }

  private var drafts by state(store.drafts())
  private val approvalMessages = HashMap<String, String>()
  private val awaitedQueue = HashSet<String>()
  private val awaitingReply = HashMap<String, Pair<String, Long>>()
  private var fetchingPicture = false
  private var callReplyBaseline: String? = null
  private var hasBeenActive = false
  private var pendingCallOnOpen = false
  private var pendingCallRequest: Pair<String, Long>? = null
  private var foreground = false
  private var onScreen = false
  private var ringExpiry: Job? = null
  private var endingCalls = HashSet<String>()
  private var sendingLog = false
  private var logTimer: Job? = null
  private var started = false

  /** Asks the person for the microphone. Set by the screen that can show the prompt. */
  var requestMicrophone: (((Boolean) -> Unit) -> Unit)? = null
  private var askingMicrophone = false

  private class VoiceRun(val conversation: String, val chatId: String, val sessionId: String) {
    val id = UUID.randomUUID().toString()
    val queue = ArrayDeque<ByteArray>()
    var seq = 0
    var inFlight = false
    var finishing = false
  }

  private var voice: VoiceRun? = null
  private var voiceStartedAt: Long? = null

  val isAwaitingReply: Boolean get() = awaitingReply.isNotEmpty()

  private fun now() = System.currentTimeMillis()

  fun start() {
    if (started) return
    started = true
    link.listen(
      snapshot = { scope.launch { accept(it) } },
      call = { scope.launch { receiveCall(it) } },
      reachable = { scope.launch { setReachability(it) } },
    )
    scope.launch {
      link.last()?.let(::accept)
      setReachability(link.reachable())
    }
  }

  private fun setReachability(value: Boolean) {
    if (value == reachable) return
    reachable = value
    problem("link", if (value) "REACHABLE" else "UNREACHABLE")
    if (value && foreground) refresh()
  }

  // The app's place on screen

  fun sceneChanged(scene: Scene) {
    foreground = scene == Scene.ACTIVE
    onScreen = scene != Scene.BACKGROUND
    if (scene == Scene.ACTIVE) {
      if (!hasBeenActive) {
        hasBeenActive = true
        if (callOnOpen) pendingCallOnOpen = true
      }
      maybeStartPendingCall()
      flushProblems()
      return
    }
    when (voiceSceneAction(voiceState, scene == Scene.BACKGROUND, call != null, askingMicrophone)) {
      VoiceScene.KEEP -> Unit
      VoiceScene.FINISH -> finishVoice()
      VoiceScene.CANCEL -> cancelVoice()
    }
    // The system's microphone prompt covers the app and is not leaving it.
    if (scene != Scene.BACKGROUND || askingMicrophone) return
    if (!backgroundEnabled) {
      stopTalking()
      audioNotice = null
      incomingCall = null
      if (call != null) endCall()
    }
    flushProblems()
  }

  // Talk mode: replies are read aloud while the app is in front.

  fun stopSpeaking() = speaker.stop()

  private fun speak(text: String) {
    audio.take()
    speaker.speak(text)
  }

  private fun stopTalking() {
    awaitingReply.clear()
    speaker.stop()
  }

  // Problem log

  private fun problem(kind: String, code: String? = null, count: Int? = null, durationMs: Long? = null) {
    val event = ProblemEvent(now(), kind, code, count, durationMs = durationMs)
    store.problems.record(event)
    if (kind == "call") store.calls.record(event)
    if (store.problems.shouldSendNow) flushProblems() else sendProblemsLater()
  }

  private fun sendProblemsLater(after: Long = 30_000) {
    if (logTimer?.isActive == true) return
    logTimer = scope.launch {
      delay(after)
      logTimer = null
      flushProblems()
    }
  }

  fun flushProblems() {
    logTimer?.cancel()
    logTimer = null
    if (sendingLog || !(foreground || backgroundEnabled)) return
    val batch = store.problems.nextBatch() ?: return
    sendingLog = true
    scope.launch {
      val stored = link.sendLog(batch.text)
      sendingLog = false
      if (stored) {
        store.problems.acknowledge(batch.id)
        if (store.problems.shouldSendNow) flushProblems()
      } else {
        store.problems.requeue(batch.id)
        sendProblemsLater(60_000)
      }
    }
  }

  fun recentProblems() = store.problems.recent(50)

  fun recentCalls() = store.calls.recent(50)

  fun clearProblems() {
    store.problems.clear()
    store.calls.clear()
  }

  fun clearCallLog() {
    store.calls.clear()
    store.problems.clear("call")
  }

  private fun haptic(type: Haptic) {
    if (foreground) vibrate(context, type)
  }

  // Audio taken away

  private fun interrupted() {
    if (voice != null && voiceState != VoiceState.Sending) {
      val conversation = voiceConversation
      val millis = voiceStartedAt?.let { now() - it }
      failVoice(null)
      if (conversation != null) failure = failureSummary(conversation, false, millis, "AUDIO_INTERRUPTED")
      haptic(Haptic.FAILURE)
    } else if (speaking) {
      speaker.stop()
    } else return
    audioNotice = "Audio was interrupted. Tap to continue."
    problem("failure", "AUDIO_INTERRUPTED")
  }

  fun retryVoice(chat: Chat) {
    failure = null
    startVoice(chat)
  }

  fun continueTalking(chat: Chat) {
    audioNotice = null
    val draft = draft(chat.conversationId)
    if (!draft.attempted && !draft.sent) startVoice(chat)
  }

  // Drafts

  fun draft(conversation: String): Draft = drafts[conversation] ?: Draft()

  private fun setDraft(conversation: String, draft: Draft) {
    drafts = drafts + (conversation to draft)
    store.saveDrafts(drafts)
  }

  fun edit(conversation: String, text: String) {
    val draft = draft(conversation)
    if (draft.attempted) return
    feedback = feedback - conversation
    setDraft(conversation, draft.copy(text = text))
  }

  fun newNote(conversation: String) {
    if (conversation in sending) return
    feedback = feedback - conversation
    setDraft(conversation, Draft())
  }

  // Snapshots

  fun accept(value: Snapshot) {
    if (value.isRetirement) {
      clearShared()
      return
    }
    // The same data item can arrive from both the listener and the background service.
    if (value == snapshot || nextSnapshot(snapshot, value, now()) !== value) return
    contentHidden = false
    if (newlyNeedsInput(snapshot, value)) haptic(Haptic.NOTIFY)
    snapshot = value
    problem("snapshot", count = value.chats.size)
    updateGlance(value)
    checkQueues()
    checkReplies()
    fetchPictures()
    recordCallReply(value)
    endLostCall()
    maybeStartPendingCall()
  }

  private fun clearShared() {
    snapshot = null
    botDetails = emptyMap()
    connectingCall = null
    failedCall = null
    routines = emptyMap()
    routineDetails = emptyMap()
    routineUnconfirmed = emptySet()
    routineFeedback = emptyMap()
    store.removePictures()
    askOutcomes = emptyMap()
    askFeedback = emptyMap()
    contentHidden = true
    callTurns = emptyList()
    callReplyBaseline = null
    callNotice = null
    pendingCallOnOpen = false
    pendingCallRequest = null
    clearGlance()
  }

  /** Old status is dropped even when no newer snapshot arrives. */
  fun dropExpired() {
    if (snapshot?.retained(now()) == false) snapshot = null
  }

  // Watch face and tiles

  private fun updateGlance(value: Snapshot) {
    if (!backgroundEnabled) return
    Surfaces.save(context, store, Glance.of(value, botOnFace))
  }

  private fun clearGlance() = Surfaces.save(context, store, null)

  fun refresh(completion: (() -> Unit)? = null) {
    if (refreshing) {
      completion?.invoke()
      return
    }
    refreshing = true
    refreshError = null
    scope.launch {
      reachable = link.reachable()
      val reply = link.request(message("refresh"))
      refreshing = false
      val received = reply?.takeIf { it.ok }?.snapshot
      if (received != null) {
        reachable = true
        accept(received)
      } else {
        refreshError = recovery(reply?.code)
        problem("failure", reply?.code ?: "REFRESH_FAILED")
      }
      completion?.invoke()
    }
  }

  private fun checkQueues() {
    val current = snapshot?.takeIf { it.fresh(now()) } ?: return
    for (conversation in awaitedQueue.toList()) {
      val chat = current.conversation(conversation) ?: continue
      if (chat.pending != null) continue
      awaitedQueue.remove(conversation)
      val draft = draft(conversation)
      val result = when (chat.queueResult) {
        "sent" -> {
          setDraft(conversation, draft.copy(sent = true, text = ""))
          appendCallTurn(CallTurn(true, draft.text), conversation)
          "Sent to agent"
        }
        "expired" -> {
          setDraft(conversation, draft.copy(attempted = false))
          "The wait expired. Your note is still here."
        }
        "cancelled" -> {
          setDraft(conversation, draft.copy(attempted = false))
          "Wait cancelled. Review your note, then send."
        }
        // Never resend an unconfirmed queue outcome.
        else -> recovery("WATCH_DELIVERY_UNKNOWN")
      }
      feedback = feedback + (conversation to result)
    }
  }

  private fun checkReplies() {
    val current = snapshot?.takeIf { it.fresh(now()) } ?: return
    for ((conversation, wait) in awaitingReply.toMap()) {
      val (baseline, since) = wait
      if (now() - since > 180_000) {
        awaitingReply.remove(conversation)
        continue
      }
      val chat = current.chats.find { it.conversationId == conversation } ?: continue
      val line = spokenLine(chat, baseline) ?: continue
      awaitingReply.remove(conversation)
      // A call is spoken both ways; outside one, replies are read aloud in talk mode only.
      val inCall = call != null && callConversation == conversation
      if (!talkMode && !inCall) continue
      if (draft(conversation).sent) newNote(conversation)
      if (!voiceState.busy) speak(line)
    }
  }

  // Pictures, routines and Bot details

  private fun fetchPictures(skipping: Set<String> = emptySet()) {
    val current = snapshot ?: return
    val bots = current.bots ?: return
    val used = bots.mapNotNull { pictureRev(it.look.rev) }.toSet()
    store.prunePictures(used)
    if (!reachable || fetchingPicture) return
    val rev = (used - skipping).firstOrNull { !store.hasPicture(it) } ?: return
    fetchingPicture = true
    scope.launch {
      val reply = link.request(message("picture").put("sessionId", current.sessionId).put("rev", rev))
      fetchingPicture = false
      val picture = reply?.takeIf { it.ok }?.picture
      if (picture != null && picture.rev == rev && snapshot != null && store.storePicture(picture)) {
        picturesVersion += 1
      }
      fetchPictures(skipping + rev)
    }
  }

  private fun listed(bot: Bot) = snapshot?.bots?.any { it.key == bot.key } == true

  private fun listRoutines(bot: Bot) {
    val current = snapshot ?: return
    if (!reachable) return
    scope.launch {
      val reply = link.request(message("routines").put("sessionId", current.sessionId).put("botId", bot.id))
      val list = reply?.takeIf { it.ok }?.routines ?: return@launch
      if (listed(bot)) routines = routines + (bot.key to list)
    }
  }

  fun openRoutine(bot: Bot, routineId: String) {
    val current = snapshot ?: return
    if (!reachable) return
    scope.launch {
      val reply = link.request(
        message("routine").put("sessionId", current.sessionId).put("botId", bot.id).put("routineId", routineId),
      )
      val detail = reply?.takeIf { it.ok }?.routine
      if (detail == null || detail.id != routineId || !listed(bot)) {
        routineFeedback = routineFeedback + (routineId to recovery(reply?.code))
        return@launch
      }
      routineDetails = routineDetails + (routineId to detail)
      if (routineId in routineUnconfirmed) {
        routineUnconfirmed = routineUnconfirmed - routineId
        routineFeedback = routineFeedback - routineId
      }
    }
  }

  fun runRoutine(bot: Bot, routineId: String) {
    val current = snapshot ?: return
    if (!canAct || routineId in routineRunning || routineId in routineUnconfirmed ||
      routineDetails[routineId]?.running != false
    ) return
    val messageId = UUID.randomUUID().toString()
    routineRunning = routineRunning + routineId
    routineFeedback = routineFeedback - routineId
    scope.launch {
      val reply = link.request(
        message("runRoutine").put("sessionId", current.sessionId).put("botId", bot.id)
          .put("routineId", routineId).put("messageId", messageId),
      )
      routineRunning = routineRunning - routineId
      when (runOutcome(reply, messageId)) {
        RunOutcome.STARTED -> {
          routineFeedback = routineFeedback + (routineId to "Started.")
          haptic(Haptic.SUCCESS)
          openRoutine(bot, routineId)
        }
        RunOutcome.UNCONFIRMED -> {
          routineUnconfirmed = routineUnconfirmed + routineId
          routineFeedback = routineFeedback + (routineId to "Not confirmed. Check the runs before running it again.")
          haptic(Haptic.FAILURE)
        }
        null -> {
          routineFeedback = routineFeedback + (routineId to recovery(reply?.code))
          haptic(Haptic.FAILURE)
        }
      }
    }
  }

  /** Reads one Bot's latest reply. Nothing is kept on disk. */
  fun openBot(bot: Bot) {
    listRoutines(bot)
    val current = snapshot ?: return
    if (!reachable || bot.chat == null) return
    scope.launch {
      val reply = link.request(message("bot").put("sessionId", current.sessionId).put("botId", bot.id))
      val detail = reply?.takeIf { it.ok }?.bot ?: return@launch
      if (detail.id == bot.id && listed(bot)) botDetails = botDetails + (bot.key to detail)
    }
  }

  /** Reading works from the last snapshot. Acting needs a fresh one from a reachable phone. */
  val canAct: Boolean
    get() = reachable && snapshot?.let { it.fresh(now()) && it.allowsActions } == true

  // Notes

  fun send(chat: Chat, queueIfBusy: Boolean = false) {
    val conversation = chat.conversationId
    var note = draft(conversation)
    val current = snapshot ?: return
    if (!note.canSend || conversation in sending || !canAct || !current.holds(chat)) return
    // A request made during a call waits its turn when the chat is busy.
    val duringCall = call != null && callConversation == conversation
    val waits = queueIfBusy || (duringCall && current.capabilities?.queuedSend?.available == true)
    if (waits) note = note.copy(messageId = UUID.randomUUID().toString())
    note = note.copy(attempted = true)
    setDraft(conversation, note)
    sending = sending + conversation
    canQueue = canQueue - conversation
    feedback = feedback - conversation
    problem("send", if (waits) "QUEUE" else "ATTEMPT")
    val messageId = note.messageId
    val body = message("send").put("sessionId", current.sessionId).put("targetId", chat.id)
      .put("messageId", messageId).put("text", note.text)
    if (waits) body.put("queueIfBusy", true)
    scope.launch {
      val reply = link.request(body)
      if (draft(conversation).messageId != messageId) return@launch
      sending = sending - conversation
      if (reply != null && reply.ok && reply.messageId == messageId) {
        if (reply.queued != null) {
          awaitedQueue.add(conversation)
          feedback = feedback + (conversation to "Waiting for the chat to be free.")
          haptic(Haptic.CLICK)
          problem("queue", "QUEUED")
          refresh()
        } else {
          setDraft(conversation, draft(conversation).copy(sent = true, text = ""))
          feedback = feedback + (conversation to "Sent to agent")
          haptic(Haptic.SUCCESS)
          problem("send", "SENT")
          appendCallTurn(CallTurn(true, note.text), conversation)
          if (!(duringCall && call == null)) awaitingReply[conversation] = chat.latestReply to now()
          // The next turn of a call needs no "New message" tap.
          if (duringCall && call != null) setDraft(conversation, Draft())
        }
      } else {
        haptic(Haptic.FAILURE)
        val code = reply?.code
        if (code != null && code in SEND_DENIED) {
          setDraft(conversation, draft(conversation).copy(attempted = false))
          if (code == "WATCH_BUSY" && !waits && snapshot?.capabilities?.queuedSend?.available == true) {
            canQueue = canQueue + conversation
            feedback = feedback + (conversation to "The chat is busy. You can wait for it to be free.")
          } else {
            feedback = feedback + (conversation to recovery(code))
          }
          problem("send", "DENIED")
          if (code == "WATCH_TARGET_UNAVAILABLE") refresh()
        } else {
          feedback = feedback + (conversation to recovery("WATCH_DELIVERY_UNKNOWN"))
        }
      }
    }
  }

  fun queueSend(chat: Chat) {
    if (snapshot?.capabilities?.queuedSend?.available == true) send(chat, queueIfBusy = true)
  }

  fun cancelQueued(chat: Chat) {
    val pending = chat.pending ?: return
    val current = snapshot?.takeIf { it.fresh(now()) } ?: return
    val conversation = chat.conversationId
    scope.launch {
      val reply = link.request(
        message("cancelQueued").put("sessionId", current.sessionId).put("targetId", chat.id).put("queueId", pending.id),
      )
      if (reply?.ok == true) {
        awaitedQueue.remove(conversation)
        setDraft(conversation, draft(conversation).copy(attempted = false))
        feedback = feedback + (conversation to "Wait cancelled. Review your note, then send.")
        problem("queue", "CANCELLED")
        refresh()
      } else {
        feedback = feedback + (conversation to recovery(reply?.code))
      }
    }
  }

  // Approvals

  /** Allow once or deny. An unconfirmed answer is never sent again. */
  fun respond(chat: Chat, decision: String) {
    val approval = chat.approval ?: return
    val current = snapshot ?: return
    if (approval.id in answering || approval.id in lockedApprovals || !canAct ||
      current.chats.none { it.id == chat.id && it.approval?.id == approval.id }
    ) return
    if (decision == "allow" && approval.truncated) {
      approvalFeedback = approvalFeedback + (approval.id to
        "The command was too long to show in full. Deny it here or review it on your phone.")
      return
    }
    val messageId = approvalMessages.getOrPut(approval.id) { UUID.randomUUID().toString() }
    answering = answering + approval.id
    approvalFeedback = approvalFeedback - approval.id
    scope.launch {
      val reply = link.request(
        message("respond").put("sessionId", current.sessionId).put("targetId", chat.id)
          .put("approvalId", approval.id).put("messageId", messageId).put("decision", decision),
      )
      answering = answering - approval.id
      fun say(text: String) {
        approvalFeedback = approvalFeedback + (approval.id to text)
      }
      if (reply != null && reply.ok && reply.messageId == messageId) {
        lockedApprovals = lockedApprovals + approval.id
        say(if (decision == "allow") "Allowed once" else "Denied")
        haptic(Haptic.SUCCESS)
        problem("approval", if (decision == "allow") "ALLOWED_ONCE" else "DENIED")
        refresh()
      } else {
        haptic(Haptic.FAILURE)
        val denied = setOf(
          "WATCH_APPROVAL_UNAVAILABLE", "WATCH_CONSENT_REQUIRED", "WATCH_BUSY",
          "WATCH_INVALID_REQUEST", "WATCH_LIMIT_REACHED", "WATCH_PHONE_UNAVAILABLE",
        )
        val code = reply?.code
        if (code != null && code in denied) {
          approvalMessages.remove(approval.id)
          say(recovery(code))
          problem("approval", "REFUSED")
          if (code == "WATCH_APPROVAL_UNAVAILABLE") refresh()
        } else {
          lockedApprovals = lockedApprovals + approval.id
          say("Not confirmed. Check this request on your phone.")
          problem("approval", "UNCONFIRMED")
        }
      }
    }
  }

  fun answer(ask: Ask, decision: String) {
    val current = snapshot ?: return
    val offered = if (decision == "deny") ask.deny else ask.canAllow
    if (!offered || ask.id in askSending || ask.id in askOutcomes || ask.expired(now()) || !canAct ||
      current.asks.none { it.id == ask.id }
    ) return
    val messageId = UUID.randomUUID().toString()
    askSending = askSending + ask.id
    askFeedback = askFeedback - ask.id
    scope.launch {
      val reply = link.request(
        message("answer").put("sessionId", current.sessionId).put("askId", ask.id)
          .put("messageId", messageId).put("decision", decision),
      )
      askSending = askSending - ask.id
      val outcome = answerOutcome(reply, messageId, decision)
      if (outcome != null) {
        askOutcomes = askOutcomes + (ask.id to outcome)
        haptic(if (outcome == Outcome.UNCONFIRMED) Haptic.FAILURE else Haptic.SUCCESS)
        problem(
          "approval",
          when (outcome) {
            Outcome.UNCONFIRMED -> "UNCONFIRMED"
            Outcome.ALLOWED -> "ALLOWED_ONCE"
            Outcome.DENIED -> "DENIED"
          },
        )
      } else {
        askFeedback = askFeedback + (ask.id to recovery(reply?.code))
        haptic(Haptic.FAILURE)
        problem("approval", "REFUSED")
      }
      refresh()
    }
  }

  // Calls

  val canLiveCall: Boolean get() = snapshot?.capabilities?.liveCalls?.available == true

  val hasCallScreen: Boolean
    get() = incomingCall != null || connectingCall != null || call != null || failedCall != null || endedCall != null

  private fun setActiveCall(value: CallInfo) {
    call = value
    store.openCall = value.id
  }

  /** Used by Call on open, shortcuts, tiles and the complication. A request expires. */
  fun requestCall(source: String) {
    pendingCallRequest = source to now()
    callNotice = null
    if (foreground) maybeStartPendingCall()
    if (snapshot?.fresh(now()) != true) refresh()
  }

  private fun maybeStartPendingCall() {
    pendingCallRequest?.let {
      if (now() - it.second > 60_000) {
        pendingCallRequest = null
        problem("call", "REQUEST_EXPIRED")
      }
    }
    if (!pendingCallOnOpen && pendingCallRequest == null) return
    val current = snapshot
    if (!foreground || current == null || !current.fresh(now()) || !canAct) return
    val source = pendingCallRequest?.first ?: "on_open"
    pendingCallOnOpen = false
    pendingCallRequest = null
    if (call != null || incomingCall != null || connectingCall != null) return
    if (!canLiveCall) {
      callNotice = capabilityReason(current.capabilities?.liveCalls?.reason) ?: "Calls are unavailable right now."
      problem("call", "REQUEST_UNAVAILABLE")
      return
    }
    val target = current.ordered.firstOrNull { current.holds(it) }
      ?: current.bots.orEmpty().firstNotNullOfOrNull { bot ->
        bot.chat?.conversationId?.let(current::conversation)
      }
    if (target == null) {
      callNotice = "Open a Bot and start a chat before calling."
      problem("call", "NO_TARGET")
      return
    }
    callNotice = null
    problem("call", if (source == "on_open") "ON_OPEN" else "REQUESTED")
    startCall(target)
  }

  private fun appendCallTurn(turn: CallTurn, conversation: String? = null) {
    val active = callConversation
    if (call == null || active == null || (conversation != null && conversation != active)) return
    callTurns = callTranscript(callTurns, turn)
  }

  private fun recordCallReply(value: Snapshot) {
    if (call == null && connectingCall == null) return
    val chat = callConversation?.let(value::conversation) ?: return
    val reply = chat.latestReply.trim()
    if (reply.isEmpty()) return
    val baseline = callReplyBaseline
    callReplyBaseline = reply
    if (baseline != null && baseline != reply) appendCallTurn(CallTurn(false, reply))
  }

  private fun callMessage(action: String, id: String) =
    message(action).put("sessionId", snapshot?.sessionId.orEmpty()).put("callId", id)

  fun startCall(chat: Chat, botKey: String? = null) {
    val current = snapshot ?: return
    if (call != null || incomingCall != null || connectingCall != null || !canLiveCall || !canAct ||
      !current.holds(chat)
    ) return
    val attempt = CallAttempt(conversation = chat.conversationId, title = chat.title, botKey = botKey)
    connectingCall = attempt
    callConversation = chat.conversationId
    callHidden = false
    failedCall = null
    failure = null
    endedCall = null
    callNotice = null
    callTurns = emptyList()
    callReplyBaseline = null
    problem("call", "START")
    scope.launch {
      val reply = link.request(message("callStart").put("sessionId", current.sessionId).put("targetId", chat.id))
      // Cancelled while connecting: a call the phone did start is ended again.
      if (connectingCall?.id != attempt.id) {
        reply?.call?.let {
          link.request(callMessage("callEnd", it.id))
          if (call?.id == it.id) call = null
        }
        return@launch
      }
      connectingCall = null
      val summary = reply?.takeIf { it.ok }?.call
      if (summary == null) {
        failedCall = attempt.copy(reason = recovery(reply?.code))
        call = null
        haptic(Haptic.FAILURE)
        problem("call", "FAILED")
        return@launch
      }
      val active = summary.state == "active"
      setActiveCall(CallInfo(summary.id, chat.title, if (active) "active" else "ringing", if (active) now() else 0, botKey))
      callConversation = chat.conversationId
      callReplyBaseline = chat.latestReply
      if (draft(chat.conversationId).sent) newNote(chat.conversationId)
      if (active) {
        haptic(Haptic.START)
        speak("Call connected.")
      }
    }
  }

  fun cancelConnecting() {
    val wasConnecting = connectingCall != null
    connectingCall = null
    call = null
    callTurns = emptyList()
    callConversation = null
    callReplyBaseline = null
    callNotice = null
    if (wasConnecting) problem("call", "CANCELLED")
  }

  fun dismissFailedCall() {
    failedCall = null
    callTurns = emptyList()
    callConversation = null
    callReplyBaseline = null
  }

  fun answerCall() {
    val incoming = incomingCall ?: return
    val current = snapshot ?: return
    if (!canAct) return
    ringExpiry?.cancel()
    callTurns = emptyList()
    callReplyBaseline = null
    callNotice = null
    scope.launch {
      val reply = link.request(message("callAnswer").put("sessionId", current.sessionId).put("callId", incoming.id))
      val summary = reply?.takeIf { it.ok }?.call
      incomingCall = null
      if (summary == null) {
        problem("call", "FAILED")
        return@launch
      }
      endedCall = null
      setActiveCall(CallInfo(summary.id, incoming.title, "active", now(), incoming.botKey))
      callHidden = false
      callConversation = incoming.botKey?.let { key -> snapshot?.bots?.find { it.key == key }?.chat?.conversationId }
        ?: snapshot?.chats?.find { it.title == incoming.title }?.conversationId
      callConversation?.let {
        callReplyBaseline = snapshot?.conversation(it)?.latestReply
        if (draft(it).sent) newNote(it)
      }
      haptic(Haptic.START)
      speak("Call connected.")
      problem("call", "ANSWERED")
    }
  }

  fun declineCall() {
    val incoming = incomingCall ?: return
    ringExpiry?.cancel()
    incomingCall = null
    callTurns = emptyList()
    scope.launch { link.request(callMessage("callDecline", incoming.id)) }
    problem("call", "DECLINED")
  }

  /** Ends the call. A note never sent stays in the draft: ending a call sends nothing new. */
  fun endCall() {
    val active = call ?: return
    call = null
    speaker.stop()
    val recording = voice != null
    cancelVoice()
    sendCallEnd(active.id)
    val duration = if (active.startedAt > 0) now() - active.startedAt else null
    problem("call", "ENDED", durationMs = duration)
    haptic(Haptic.STOP)
    callConversation?.let {
      awaitingReply.remove(it)
      endedCall = EndedCall(active.title, active.botKey, it, duration, recording)
    }
    callConversation = null
  }

  private fun sendCallEnd(id: String) {
    if (!endingCalls.add(id)) return
    scope.launch {
      val reply = link.request(callMessage("callEnd", id))
      endingCalls.remove(id)
      // Ended, or the phone no longer has it.
      if ((reply?.ok == true || reply?.code == "WATCH_TARGET_UNAVAILABLE") && store.openCall == id) {
        store.openCall = null
      }
    }
  }

  /** A call left open when the app closed or lost the phone is ended once the phone answers. */
  private fun endLostCall() {
    if (call != null || connectingCall != null || incomingCall != null || !canAct) return
    store.openCall?.let(::sendCallEnd)
  }

  fun dismissEndedCall() {
    endedCall = null
    callTurns = emptyList()
    callConversation = null
    callReplyBaseline = null
  }

  /** A ring from the phone, or the phone taking it back. */
  fun receiveCall(json: String) {
    val info = parseCall(json) ?: return
    if (info.state == "ended") {
      if (incomingCall?.id != info.id) return
      ringExpiry?.cancel()
      incomingCall = null
      problem("call", "RING_EXPIRED")
      return
    }
    if (info.state != "ringing") {
      incomingCall = null
      ringExpiry?.cancel()
      setActiveCall(info)
      return
    }
    if (call != null || incomingCall?.id == info.id) return
    val remaining = ringRemaining(info.startedAt, now())
    if (remaining == null) {
      problem("call", "RING_LATE")
      return
    }
    if (connectingCall != null) {
      setActiveCall(info)
    } else if (onScreen || backgroundEnabled) {
      incomingCall = info
      callHidden = false
      haptic(Haptic.NOTIFY)
      ringExpiry?.cancel()
      ringExpiry = scope.launch {
        delay(remaining)
        if (incomingCall?.id == info.id) {
          incomingCall = null
          problem("call", "RING_EXPIRED")
        }
      }
      problem("call", "RING")
    }
  }

  // Voice notes. The watch records; the phone transcribes. Ordered, never replayed. The text
  // only fills the draft.

  fun startVoice(chat: Chat) {
    val current = snapshot ?: return
    val draft = draft(chat.conversationId)
    if (voiceState.busy || !canAct || !current.holds(chat) || draft.attempted || draft.sent) return
    speaker.stop()
    failure = null
    voiceStartedAt = null
    voiceState = VoiceState.Starting
    voiceConversation = chat.conversationId
    val ask = requestMicrophone ?: return failVoice("The microphone is unavailable. Type your note instead.", "MIC_UNAVAILABLE")
    askingMicrophone = true
    ask { granted ->
      askingMicrophone = false
      if (voiceState != VoiceState.Starting) return@ask
      if (!granted) failVoice("Allow the microphone in Watch settings to dictate.", "MIC_DENIED")
      else beginVoice(chat, current.sessionId)
    }
  }

  private fun voiceMessage(action: String, run: VoiceRun) =
    message(action).put("sessionId", run.sessionId).put("voiceId", run.id)

  private fun beginVoice(chat: Chat, sessionId: String) {
    val run = VoiceRun(chat.conversationId, chat.id, sessionId)
    voice = run
    scope.launch {
      val reply = link.request(voiceMessage("voiceStart", run).put("targetId", chat.id))
      if (voice !== run) return@launch
      if (reply == null || !reply.ok) {
        val code = reply?.code ?: "WATCH_VOICE_UNAVAILABLE"
        failVoice(recovery(code), code, notify = false)
        if (code == "WATCH_TARGET_UNAVAILABLE") refresh()
        return@launch
      }
      try {
        audio.take()
        recorder.start(
          onChunk = { enqueueVoice(it, run) },
          onLimit = { if (voice === run) finishVoice() },
        )
        voiceStartedAt = now()
        voiceState = VoiceState.Recording(now())
        haptic(Haptic.START)
        problem("voice", "START")
      } catch (_: Exception) {
        failVoice("The microphone is unavailable. Type your note instead.", "MIC_UNAVAILABLE")
      }
    }
  }

  fun finishVoice() {
    val run = voice ?: return
    if (voiceState !is VoiceState.Recording) return
    val tail = recorder.stop()
    audio.drop()
    haptic(Haptic.STOP)
    problem("voice", "STOP", durationMs = voiceStartedAt?.let { now() - it })
    voiceState = VoiceState.Sending
    // Chunks already posted run first, so the tail and the finish marker go after them.
    scope.launch {
      // One turn of the main looper.
      delay(1)
      if (voice !== run) return@launch
      tail?.let(run.queue::add)
      run.finishing = true
      pumpVoice()
    }
  }

  fun cancelVoice() {
    if (voice == null && !voiceState.busy) return
    failVoice(null)
  }

  private fun enqueueVoice(data: ByteArray, run: VoiceRun) {
    if (voice !== run || run.finishing) return
    run.queue.add(data)
    pumpVoice()
  }

  private fun pumpVoice() {
    val run = voice ?: return
    if (run.inFlight) return
    if (run.queue.isNotEmpty()) {
      val chunk = takeVoiceMessage(run.queue, minOf(snapshot?.voiceBytes ?: Recorder.CHUNK_BYTES, 32_000))
      val seq = run.seq
      run.inFlight = true
      scope.launch {
        val reply = link.request(
          voiceMessage("voiceChunk", run).put("seq", seq)
            .put("audio", android.util.Base64.encodeToString(chunk, android.util.Base64.NO_WRAP)),
        )
        if (voice !== run) return@launch
        if (reply == null || !reply.ok) {
          val code = reply?.code ?: "WATCH_VOICE_FAILED"
          failVoice(recovery(code), code)
          return@launch
        }
        run.seq = seq + 1
        run.inFlight = false
        pumpVoice()
      }
    } else if (run.finishing) {
      if (run.seq == 0) {
        failVoice("Nothing was recorded. Try again.", "EMPTY_RECORDING")
        return
      }
      run.inFlight = true
      scope.launch {
        val reply = link.request(voiceMessage("voiceFinish", run).put("finalSeq", run.seq - 1))
        if (voice !== run) return@launch
        val text = reply?.takeIf { it.ok && it.voiceId == run.id }?.text
        if (text.isNullOrBlank()) {
          val code = reply?.code ?: "WATCH_VOICE_FAILED"
          failVoice(recovery(code), code, notify = false)
          return@launch
        }
        // Review first: the transcript only fills the draft.
        val existing = draft(run.conversation).text
        edit(run.conversation, if (existing.isEmpty()) text else "$existing $text")
        feedback = feedback + (run.conversation to "Review your note, then send.")
        voice = null
        voiceState = VoiceState.Idle
        voiceConversation = null
        voiceStartedAt = null
        haptic(Haptic.SUCCESS)
      }
    }
  }

  private fun failVoice(text: String?, code: String? = null, notify: Boolean = true) {
    recorder.stop()
    audio.drop()
    val conversation = voiceConversation
    val transcribing = voiceState == VoiceState.Sending
    val millis = voiceStartedAt?.let { now() - it }
    val run = voice
    voice = null
    voiceConversation = null
    voiceStartedAt = null
    voiceState = text?.let { VoiceState.Failed(it) } ?: VoiceState.Idle
    // Best effort. The phone also times a silent recording out.
    if (run != null && notify) scope.launch { link.request(voiceMessage("voiceCancel", run)) }
    if (text != null && conversation != null) {
      failure = failureSummary(conversation, transcribing, millis, code)
      haptic(Haptic.FAILURE)
      problem("voice", "FAILED", durationMs = millis)
    }
  }

  companion object {
    @SuppressLint("StaticFieldLeak") // Holds the application context only.
    private var instance: WatchClient? = null

    /** When the app process started, to tell a cold start from a return. */
    val since = SystemClock.elapsedRealtime()

    fun shared(context: Context): WatchClient =
      instance ?: WatchClient(context.applicationContext).also {
        instance = it
        it.start()
      }
  }
}
