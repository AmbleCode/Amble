package org.amble.wear

import android.content.Context
import android.graphics.BitmapFactory
import android.util.Base64
import java.io.File
import org.json.JSONObject

/** What the watch keeps between launches: drafts, switches, the open call and pet pictures. */
class Store(context: Context) {
  private val prefs = context.getSharedPreferences("amble.watch", Context.MODE_PRIVATE)
  val pictures = File(context.cacheDir, "amble-bot-pictures")
  val problems = ProblemLog(File(context.filesDir, "amble-watch-problem-log.jsonl"))
  val calls = ProblemLog(File(context.filesDir, "amble-watch-call-log.jsonl"), maxEvents = 100)

  var talkMode: Boolean
    get() = prefs.getBoolean("talk", false)
    set(value) = prefs.edit().putBoolean("talk", value).apply()
  var background: Boolean
    get() = prefs.getBoolean("background", false)
    set(value) = prefs.edit().putBoolean("background", value).apply()
  var callOnOpen: Boolean
    get() = prefs.getBoolean("callOnOpen", false)
    set(value) = prefs.edit().putBoolean("callOnOpen", value).apply()
  var botOnFace: Boolean
    get() = prefs.getBoolean("botOnFace", false)
    set(value) = prefs.edit().putBoolean("botOnFace", value).apply()
  /** The last call the phone has not confirmed as ended. It outlives the app being closed. */
  var openCall: String?
    get() = prefs.getString("openCall", null)
    set(value) = prefs.edit().putString("openCall", value).apply()
  var glance: Glance?
    get() = Glance.decode(prefs.getString("glance", null))
    set(value) = prefs.edit().putString("glance", value?.json()).apply()

  fun drafts(): Map<String, Draft> = runCatching {
    val value = JSONObject(prefs.getString("drafts", "{}")!!)
    value.keys().asSequence().associateWith { key ->
      val row = value.getJSONObject(key)
      Draft(row.getString("text"), row.getString("messageId"), row.getBoolean("attempted"), row.getBoolean("sent"))
    }
  }.getOrDefault(emptyMap())

  fun saveDrafts(drafts: Map<String, Draft>) {
    val value = JSONObject()
    for ((key, draft) in drafts) {
      if (draft.text.isEmpty() && !draft.attempted && !draft.sent) continue
      value.put(
        key,
        JSONObject().put("text", draft.text).put("messageId", draft.messageId)
          .put("attempted", draft.attempted).put("sent", draft.sent),
      )
    }
    // Committed before a send goes out, so a killed app cannot replay it.
    prefs.edit().putString("drafts", value.toString()).commit()
  }

  private fun pictureFile(rev: String): File? = pictureRev(rev)?.let { File(pictures, "$it.png") }

  fun hasPicture(rev: String): Boolean = pictureFile(rev)?.exists() == true

  fun picture(rev: String) = pictureFile(rev)?.takeIf { it.exists() }?.let { BitmapFactory.decodeFile(it.path) }

  /** Keeps only something that decodes as a picture of the size the phone sends. */
  fun storePicture(picture: Picture): Boolean = runCatching {
    val file = pictureFile(picture.rev)!!
    val data = Base64.decode(picture.data, Base64.DEFAULT)
    require(data.size <= 32 * 1024 && BitmapFactory.decodeByteArray(data, 0, data.size) != null)
    pictures.mkdirs()
    file.writeBytes(data)
  }.isSuccess

  fun prunePictures(used: Set<String>) {
    val files = pictures.listFiles().orEmpty()
      .map { PictureFile(it.nameWithoutExtension, it.length(), it.lastModified()) }
    for (rev in picturesToDelete(files, used)) File(pictures, "$rev.png").delete()
  }

  fun removePictures() {
    pictures.deleteRecursively()
  }
}
