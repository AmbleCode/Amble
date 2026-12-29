package org.amble.wear

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private const val NOW = 1_000_000_000_000L

private fun snapshot(updatedAt: Long = NOW, expiresAt: Long = NOW + 60_000) = parseSnapshot(
  JSONObject(
    """{"version":1,"sessionId":"s","updatedAt":$updatedAt,"expiresAt":$expiresAt,"total":1,
    "agents":[{"id":"a","conversationId":"c","title":"T","computer":"PC","project":"p",
    "status":"working","latestReply":"r"}],
    "requests":[{"id":"q","botName":"B","kind":"command","title":"Run","summary":"s",
    "computer":"PC","askedAt":1,"allow":true,"deny":true,"commandTruncated":true}]}""",
  ),
)!!

class ModelTest {
  @Test fun readsChatsAndRequests() {
    val value = snapshot()
    assertEquals("Working", value.chats.single().statusLabel)
    assertNull(value.chats.single().approval)
    assertTrue(value.fresh(NOW))
    assertFalse(value.fresh(NOW + 61_000))
  }

  @Test fun aCutCommandCannotBeAllowed() {
    assertFalse(snapshot().asks.single().canAllow)
  }

  @Test fun olderAndExpiredSnapshotsDoNotReplaceAndRetirementClears() {
    val current = snapshot()
    assertEquals(current, nextSnapshot(current, snapshot(updatedAt = NOW - 1), NOW))
    assertNull(nextSnapshot(null, snapshot(updatedAt = NOW - RETAINED_MS - 1), NOW))
    val retired = parseSnapshot(
      JSONObject("""{"version":1,"sessionId":"s","updatedAt":0,"expiresAt":0,"total":0,"agents":[]}"""),
    )!!
    assertNull(nextSnapshot(current, retired, NOW))
  }

  @Test fun aWaitingNoteThatLeftIsExplained() {
    for (result in listOf("sent", "expired", "unknown")) {
      assertTrue(queueSentence(result)!!.startsWith("The waiting message"))
    }
    assertNull(queueSentence("cancelled"))
    assertNull(queueSentence(null))
  }

  @Test fun onlyAMatchingConfirmationCounts() {
    val ok = JSONObject("""{"ok":true,"messageId":"m","resolved":"allow"}""")
    assertEquals("Allowed.", outcomeSentence(ok, "m", "allow"))
    assertTrue(outcomeSentence(ok, "other", "allow").startsWith("Delivery is unconfirmed"))
    assertTrue(outcomeSentence(null, "m", "deny").startsWith("Delivery is unconfirmed"))
    val busy = JSONObject("""{"ok":false,"code":"WATCH_BUSY"}""")
    assertEquals("The chat is busy.", outcomeSentence(busy, "m", null))
  }
}
