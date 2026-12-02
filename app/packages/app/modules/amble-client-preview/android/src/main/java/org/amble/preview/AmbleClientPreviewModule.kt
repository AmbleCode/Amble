package org.amble.preview

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.Promise
import java.util.concurrent.CompletableFuture

class AmbleClientPreviewModule : Module() {
  private val fileMedia = java.util.concurrent.ConcurrentHashMap<String, FileMediaGateway>()
  private var fileMediaDisposed = false
  private val connectionStore by lazy { PreviewConnectionStore(requireNotNull(appContext.reactContext)) }
  private val hostBrowser by lazy { AmbleHostBrowser(requireNotNull(appContext.reactContext)) }
  private fun <T> finish(future: CompletableFuture<T>, promise: Promise) {
    future.whenComplete { result, error ->
      if (error != null) promise.reject("PREVIEW_CLIENT_FAILED", "PREVIEW_CLIENT_FAILED", null)
      else promise.resolve(result)
    }
  }
  override fun definition() = ModuleDefinition {
    Name("AmbleClientPreview")
    Events("onPreviewEvent", "onDiscoveryUpdate", "onFileMediaEvent")
    OnCreate { PreviewBroker.events = PreviewBroker.Events { event -> sendEvent("onPreviewEvent", event) } }
    OnDestroy { hostBrowser.stop(); PreviewBroker.dispose(); PreviewBroker.events = null
      synchronized(fileMedia) { fileMediaDisposed = true; fileMedia.values.forEach { it.close() }; fileMedia.clear() }
    }
    AsyncFunction("fileMediaOpen") { id: String ->
      synchronized(fileMedia) {
        require(!fileMediaDisposed && id.length <= 80 && !fileMedia.containsKey(id) && fileMedia.size < 4) { "DOWNLOAD_DENIED" }
        val gateway = FileMediaGateway(id) { event -> sendEvent("onFileMediaEvent", event) }
        fileMedia[id] = gateway
        gateway.uri()
      }
    }
    AsyncFunction("fileMediaWrite") { id: String, streamId: String, bytes: String -> requireNotNull(fileMedia[id]).write(streamId, bytes) }
    Function("fileMediaCloseStream") { id: String, streamId: String -> fileMedia[id]?.closeStream(streamId) }
    Function("fileMediaClose") { id: String -> fileMedia.remove(id)?.close() }
    AsyncFunction("readConnections") { -> connectionStore.read().toString() }
    AsyncFunction("saveConnection") { json: String -> connectionStore.put(json) }
    AsyncFunction("removeAccountConnection") { id: String, serverId: String -> connectionStore.remove(id, serverId) }
    AsyncFunction("removeManualConnection") { json: String -> connectionStore.removeManual(json) }
    AsyncFunction("openViewer") { id: String, label: String, expiresAt: Double, workspaceTools: Boolean, expanded: Boolean, promise: Promise -> finish(PreviewBroker.open(requireNotNull(appContext.reactContext), id, label, expiresAt.toLong(), workspaceTools, expanded), promise) }
    AsyncFunction("openViewerAtPath") { id: String, label: String, expiresAt: Double, workspaceTools: Boolean, expanded: Boolean, initialPath: String, promise: Promise -> finish(PreviewBroker.open(requireNotNull(appContext.reactContext), id, label, expiresAt.toLong(), workspaceTools, expanded, initialPath), promise) }
    AsyncFunction("presentViewer") { id: String, expanded: Int, promise: Promise -> finish(PreviewBroker.present(requireNotNull(appContext.reactContext), id, expanded), promise) }
    Function("resumeViewer") { id: String, generation: Int -> PreviewBroker.resume(id, generation) }
    Function("authPrompt") { id: String, json: String -> PreviewBroker.authCommand(id, PreviewBroker.AUTH_PROMPT, json) }
    Function("authRetire") { id: String, scope: String -> PreviewBroker.authCommand(id, PreviewBroker.AUTH_RETIRE, scope) }
    AsyncFunction("authLaunch") { id: String, json: String, promise: Promise -> finish(PreviewBroker.authCommand(id, PreviewBroker.AUTH_LAUNCH, json), promise) }
    AsyncFunction("authComplete") { id: String, json: String, promise: Promise -> finish(PreviewBroker.authCommand(id, PreviewBroker.AUTH_COMPLETE, json), promise) }
    Function("statusFresh") { id: String, generation: Int -> PreviewBroker.statusFresh(id, generation) }
    Function("allowContactHold") { id: String -> PreviewBroker.allowContactHold(id) }
    Function("accessDenied") { id: String -> PreviewBroker.accessDenied(id) }
    AsyncFunction("viewerState") { id: String, promise: Promise -> finish(PreviewBroker.state(id), promise) }
    Function("closeViewer") { id: String, reason: String -> PreviewBroker.close(id, reason) }
    Function("captureViewer") { id: String -> PreviewBroker.capture(id) }
    Function("updateQuickAccess") { id: String, json: String -> PreviewBroker.updateQuickAccess(id, json) }
    Function("updateIdleDeadline") { id: String, deadlineAt: Double -> PreviewBroker.updateIdleDeadline(id, deadlineAt.toLong()) }
    Function("updateLeaseExpiry") { id: String, expiresAt: Double -> PreviewBroker.updateLeaseExpiry(id, expiresAt.toLong()) }
    Function("idleKeepRunningFailed") { id: String -> PreviewBroker.idleKeepRunningFailed(id) }
    Function("reportIdleStopFailed") { id: String -> PreviewBroker.reportIdleStopFailed(id) }
    Function("startStream") { id: String -> PreviewBroker.start(id) }
    Function("grantCredit") { id: String, bytes: Int -> PreviewBroker.credit(id, bytes) }
    Function("closeStream") { id: String -> PreviewBroker.closeConnection(id) }
    AsyncFunction("writeStream") { id: String, data: String, promise: Promise -> finish(PreviewBroker.write(id, data), promise) }
    AsyncFunction("discoverHosts") { promise: Promise ->
      hostBrowser.onUpdate = { hosts -> sendEvent("onDiscoveryUpdate", mapOf("hosts" to hosts)) }
      hostBrowser.start(promise)
    }
    AsyncFunction("stopDiscovery") { hostBrowser.stop() }
  }
}
