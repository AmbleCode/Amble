package org.amble.wear

import java.io.File
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

// The same rules as watchos/Tests, so both watches behave alike.

private const val NOW = 1_800_000_000_000L

private fun snapshot(updatedAt: Long = NOW, expiresAt: Long = updatedAt + 60_000) = parseSnapshot(
  JSONObject(
    """{"version":1,"sessionId":"s","updatedAt":$updatedAt,"expiresAt":$expiresAt,"total":1,
    "agents":[{"id":"a","conversationId":"c","title":"T","computer":"PC","project":"p",
    "status":"working","latestReply":"r"}],
    "bots":[{"id":"b1","key":"k1","name":" ada","look":{"kind":"pet","rev":"0123456789abcdef","color":3},
    "state":"needsYou","waiting":2,"computer":"PC","chat":{"targetId":"t2","conversationId":"c2"}}],
    "botsTotal":1,
    "capabilities":{"voiceNotes":{"available":true},"approvals":{"available":true},
    "fullCommand":{"available":true},"queuedSend":{"available":true},
    "liveCalls":{"available":false,"reason":"provider"}},
    "requests":[{"id":"q","botName":"B","botKey":"k1","kind":"command","title":"Run","summary":"s",
    "computer":"PC","askedAt":1,"allow":true,"deny":true,"commandTruncated":true}],
    "requestsTotal":1,"quickAsks":["Status?"],"voiceBytes":32000,"accent":"#112233"}""",
  ),
)!!

class ModelTest {
  @Test fun readsEverythingThePhoneSends() {
    val value = snapshot()
    assertEquals("Working", value.chats.single().statusLabel)
    assertEquals("A", value.bots!!.single().initial)
    assertEquals("provider", value.capabilities!!.liveCalls.reason)
    assertEquals(32_000, value.voiceBytes)
    assertEquals(listOf("Status?"), value.quickAsks)
    assertTrue(value.fresh(NOW))
    assertFalse(value.fresh(NOW + 61_000))
  }

  @Test fun aBotsChatOutsideTheAgentListCanBeUsed() {
    val value = snapshot()
    val chat = value.conversation("c2")!!
    assertEquals("needsInput", chat.status)
    assertTrue(value.holds(chat))
    assertNull(value.conversation("other"))
  }

  @Test fun aCutCommandCannotBeAllowed() {
    assertFalse(snapshot().asks.single().canAllow)
  }

  @Test fun olderAndOldSnapshotsDoNotReplaceAndRetirementClears() {
    val current = snapshot()
    assertEquals(current, nextSnapshot(current, snapshot(updatedAt = NOW - 1), NOW))
    assertNull(nextSnapshot(null, snapshot(updatedAt = NOW - RETAINED_MS - 1), NOW))
    val retired = parseSnapshot(
      JSONObject("""{"version":1,"sessionId":"s","updatedAt":0,"expiresAt":0,"total":0,"agents":[]}"""),
    )!!
    assertNull(nextSnapshot(current, retired, NOW))
  }

  @Test fun onlyAMatchingConfirmationCounts() {
    val ok = Reply(ok = true, messageId = "m", resolved = "allow")
    assertEquals(Outcome.ALLOWED, answerOutcome(ok, "m", "allow"))
    assertEquals(Outcome.UNCONFIRMED, answerOutcome(ok, "other", "allow"))
    assertEquals(Outcome.UNCONFIRMED, answerOutcome(null, "m", "deny"))
    assertNull(answerOutcome(Reply(ok = false, code = "WATCH_BUSY"), "m", "deny"))
    assertEquals(RunOutcome.STARTED, runOutcome(Reply(ok = true, messageId = "m"), "m"))
    assertEquals(RunOutcome.UNCONFIRMED, runOutcome(null, "m"))
    assertNull(runOutcome(Reply(ok = false, code = "WATCH_ROUTINE_RUNNING"), "m"))
  }

  @Test fun draftsAreBoundedAndNeverResentByThemselves() {
    assertTrue(Draft("hi").canSend)
    assertFalse(Draft("  ").canSend)
    assertFalse(Draft("x".repeat(MAX_NOTE + 1)).canSend)
    assertFalse(Draft("hi", attempted = true).canSend)
  }

  @Test fun aRecordingLeavingTheScreenIsKeptAsText() {
    val recording = VoiceState.Recording(0)
    assertEquals(VoiceScene.FINISH, voiceSceneAction(recording, true, false, false))
    assertEquals(VoiceScene.KEEP, voiceSceneAction(recording, false, true, false))
    assertEquals(VoiceScene.CANCEL, voiceSceneAction(recording, true, true, false))
    assertEquals(VoiceScene.KEEP, voiceSceneAction(VoiceState.Starting, true, false, true))
    assertEquals(VoiceScene.CANCEL, voiceSceneAction(VoiceState.Starting, true, false, false))
  }

  @Test fun voiceMessagesJoinChunksInOrderUpToTheLimit() {
    val queue = ArrayDeque(listOf(byteArrayOf(1, 2), byteArrayOf(3, 4), byteArrayOf(5, 6)))
    assertEquals(listOf<Byte>(1, 2, 3, 4), takeVoiceMessage(queue, 4).toList())
    assertEquals(1, queue.size)
    assertEquals(2, takeVoiceMessage(queue, 1).size)
  }

  @Test fun ringsExpireAndTranscriptsDropRepeats() {
    assertEquals(RING_MS, ringRemaining(0, NOW))
    assertEquals(20_000L, ringRemaining(NOW - 10_000, NOW))
    assertNull(ringRemaining(NOW - 31_000, NOW))
    var turns = callTranscript(emptyList(), CallTurn(true, " hello "))
    turns = callTranscript(turns, CallTurn(true, "hello"))
    assertEquals(listOf(CallTurn(true, "hello")), turns)
    assertEquals("...gamma", newestWords("alpha beta gamma", 8))
    assertEquals("Call ended after 2 minutes.", EndedCall("a", null, "c", 125_000, false).title)
  }

  @Test fun aReplyIsSpokenOnlyWhenItIsNewAndTheChatStopped() {
    val chat = Chat("a", "c", "T", "PC", status = "ready", latestReply = "new")
    assertEquals("new", spokenLine(chat, "old"))
    assertNull(spokenLine(chat, "new"))
    assertNull(spokenLine(chat.copy(status = "working"), "old"))
    assertEquals("Amble needs your input.", spokenLine(chat.copy(status = "needsInput"), "old"))
  }

  @Test fun picturesInUseStayAndTheCacheIsBounded() {
    val files = listOf(PictureFile("a", 10, 1), PictureFile("b", 10, 2), PictureFile("c", 10, 3))
    assertEquals(listOf("a"), picturesToDelete(files, setOf("b", "c")))
    assertEquals(listOf("a", "b"), picturesToDelete(files, setOf("b", "c"), maxFiles = 1))
    assertNull(pictureRev("../../etc"))
    assertNotNull(pictureRev("0123456789abcdef"))
  }

  @Test fun theFaceShowsCountsAndABotOnlyWhenChosen() {
    val value = snapshot()
    val hidden = Glance.of(value, showBot = false)
    assertEquals("1 Bot needs you", hidden.summary)
    assertEquals(" ada needs you", Glance.of(value, showBot = true).summary)
    assertEquals(hidden, Glance.decode(hidden.json()))
    assertTrue(hidden.current(NOW))
    assertFalse(hidden.current(NOW + Glance.CURRENT_MS))
  }

  @Test fun markdownSplitsBlocksAndStylesInline() {
    val blocks = markdownBlocks("# Title\n\n- one\n2. two\n```\ncode\n```\ntext **bold** `x`")
    assertEquals(Block.Heading("Title", 1), blocks[0])
    assertEquals(Block.Item("one", "•"), blocks[1])
    assertEquals(Block.Item("two", "2."), blocks[2])
    assertEquals(Block.Code("code"), blocks[3])
    val spans = inlineSpans("a **b** [c](https://x.y) snake_case_name")
    assertTrue(spans.any { it.bold && it.text == "b" })
    assertTrue(spans.any { it.link && it.text == "c" })
    assertTrue(spans.none { it.italic })
  }

  @Test fun theProblemLogTakesMetadataOnlyAndKeepsBatchesUntilConfirmed() {
    assertNull(ProblemEvent.parse("""{"at":1,"kind":"send","text":"secret"}"""))
    assertNull(ProblemEvent(1, "other").line())
    val file = File.createTempFile("log", ".jsonl").apply { delete() }
    val log = ProblemLog(file, maxEvents = 3)
    for (at in 1L..4L) log.record(ProblemEvent(at, "call", "START"))
    assertEquals(3, log.count)
    val batch = log.nextBatch()!!
    assertNull(log.nextBatch())
    log.requeue(batch.id)
    log.acknowledge(log.nextBatch()!!.id)
    assertEquals(0, ProblemLog(file).count)
    file.delete()
  }
}
