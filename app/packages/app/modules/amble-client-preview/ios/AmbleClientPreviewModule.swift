import ExpoModulesCore
import Foundation

public class AmbleClientPreviewModule: Module {
  private let hostBrowser = AmbleHostBrowser()
  private let credentialQueue = DispatchQueue(label: "net.lyrestudio.preview.credentials")
  private var preview: PreviewCoordinator?
  private var fileMedia: [String: FileMediaGateway] = [:]
  private var fileMediaDisposed = false

  private func finish<T>(_ result: Result<T, Error>, _ promise: Promise) {
    switch result {
    case .success(let value): promise.resolve(value)
    case .failure(let error):
      let code = (error as? PreviewFailure)?.code ?? "PREVIEW_CLIENT_FAILED"
      promise.reject(code, code)
    }
  }

  public func definition() -> ModuleDefinition {
    Name("AmbleClientPreview")
    Events("onPreviewEvent", "onDiscoveryUpdate", "onFileMediaEvent")
    AsyncFunction("fileMediaOpen") { (id: String, promise: Promise) in
      guard !self.fileMediaDisposed, id.count <= 80, self.fileMedia[id] == nil, self.fileMedia.count < 4 else { promise.reject("DOWNLOAD_DENIED", "DOWNLOAD_DENIED"); return }
      do {
        let gateway = try FileMediaGateway(id: id) { [weak self] event in self?.sendEvent("onFileMediaEvent", event) }
        self.fileMedia[id] = gateway
        gateway.start { result in self.finish(result, promise) }
      } catch { promise.reject("DOWNLOAD_FAILED", "DOWNLOAD_FAILED") }
    }.runOnQueue(.main)
    AsyncFunction("fileMediaWrite") { (id: String, stream: String, bytes: String, promise: Promise) in
      guard let gateway = self.fileMedia[id] else { promise.reject("DOWNLOAD_DENIED", "DOWNLOAD_DENIED"); return }
      gateway.write(stream, bytes) { result in
        if case .failure = result { self.finish(result, promise) }
        else { promise.resolve(nil) }
      }
    }.runOnQueue(.main)
    Function("fileMediaCloseStream") { (id: String, stream: String) in DispatchQueue.main.async { self.fileMedia[id]?.closeStream(stream) } }
    Function("fileMediaClose") { (id: String) in DispatchQueue.main.async { self.fileMedia.removeValue(forKey: id)?.close() } }
    OnCreate {
      self.hostBrowser.onUpdate = { [weak self] hosts in
        self?.sendEvent("onDiscoveryUpdate", ["hosts": hosts as Any])
      }
      DispatchQueue.main.async {
        self.preview = PreviewCoordinator { [weak self] event in self?.sendEvent("onPreviewEvent", event) }
      }
    }
    AsyncFunction("readConnections") { (promise: Promise) in
      do { promise.resolve(try PreviewConnectionStore.read()) }
      catch { promise.reject("PREVIEW_CREDENTIALS_UNAVAILABLE", "PREVIEW_CREDENTIALS_UNAVAILABLE") }
    }.runOnQueue(credentialQueue)
    AsyncFunction("saveConnection") { (json: String, promise: Promise) in
      do { try PreviewConnectionStore.save(json); promise.resolve() }
      catch { promise.reject("PREVIEW_CREDENTIALS_UNAVAILABLE", "PREVIEW_CREDENTIALS_UNAVAILABLE") }
    }.runOnQueue(credentialQueue)
    AsyncFunction("removeAccountConnection") { (id: String, serverId: String, promise: Promise) in
      do { try PreviewConnectionStore.removeAccountConnection(id: id, serverId: serverId); promise.resolve() }
      catch { promise.reject("PREVIEW_CREDENTIALS_UNAVAILABLE", "PREVIEW_CREDENTIALS_UNAVAILABLE") }
    }.runOnQueue(credentialQueue)
    AsyncFunction("removeManualConnection") { (json: String, promise: Promise) in
      do { try PreviewConnectionStore.removeManualConnection(expected: json); promise.resolve() }
      catch let failure as PreviewFailure { promise.reject(failure.code, failure.code) }
      catch { promise.reject("PREVIEW_CREDENTIALS_UNAVAILABLE", "PREVIEW_CREDENTIALS_UNAVAILABLE") }
    }.runOnQueue(credentialQueue)
    AsyncFunction("openViewer") { (id: String, label: String, expiresAt: Double, workspaceTools: Bool, expanded: Bool, promise: Promise) in
      guard let preview = self.preview else { promise.reject("PREVIEW_CLIENT_UNAVAILABLE", "PREVIEW_CLIENT_UNAVAILABLE"); return }
      preview.open(id: id, label: label, expiresAt: expiresAt, workspaceTools: workspaceTools, expanded: expanded,
        presenter: self.appContext?.utilities?.currentViewController()) { self.finish($0, promise) }
    }.runOnQueue(.main)
    AsyncFunction("openViewerAtPath") { (id: String, label: String, expiresAt: Double, workspaceTools: Bool, expanded: Bool, initialPath: String, promise: Promise) in
      guard let preview = self.preview else { promise.reject("PREVIEW_CLIENT_UNAVAILABLE", "PREVIEW_CLIENT_UNAVAILABLE"); return }
      preview.open(id: id, label: label, expiresAt: expiresAt, workspaceTools: workspaceTools, expanded: expanded, initialPath: initialPath,
        presenter: self.appContext?.utilities?.currentViewController()) { self.finish($0, promise) }
    }.runOnQueue(.main)
    AsyncFunction("presentViewer") { (id: String, expanded: Int, promise: Promise) in
      guard let preview = self.preview, (-1...1).contains(expanded) else { promise.reject("PREVIEW_VIEWER_CLOSED", "PREVIEW_VIEWER_CLOSED"); return }
      do { try preview.present(id: id, expanded: expanded, presenter: self.appContext?.utilities?.currentViewController()); promise.resolve() }
      catch { self.finish(Result<Void, Error>.failure(error), promise) }
    }.runOnQueue(.main)
    AsyncFunction("viewerState") { (id: String) in
      self.preview?.viewerState(id: id) ?? ["state": "disconnected", "code": "PREVIEW_VIEWER_CLOSED"]
    }.runOnQueue(.main)
    Function("closeViewer") { (id: String, reason: String) in DispatchQueue.main.async { self.preview?.close(id: id, reason: reason) } }
    Function("authPrompt") { (id: String, json: String) in DispatchQueue.main.async { self.preview?.authPrompt(id: id, json: json) } }
    Function("authRetire") { (id: String, scope: String) in DispatchQueue.main.async { self.preview?.authRetire(id: id, scope: scope) } }
    AsyncFunction("authLaunch") { (id: String, json: String, promise: Promise) in
      guard let preview = self.preview else { promise.reject("PREVIEW_AUTH_CHANGED", "PREVIEW_AUTH_CHANGED"); return }
      preview.authLaunch(id: id, json: json) { accepted in if accepted { promise.resolve() } else { promise.reject("PREVIEW_AUTH_CHANGED", "PREVIEW_AUTH_CHANGED") } }
    }.runOnQueue(.main)
    AsyncFunction("authComplete") { (id: String, json: String, promise: Promise) in
      guard let preview = self.preview else { promise.reject("PREVIEW_AUTH_CHANGED", "PREVIEW_AUTH_CHANGED"); return }
      preview.authComplete(id: id, json: json) { accepted in if accepted { promise.resolve() } else { promise.reject("PREVIEW_AUTH_CHANGED", "PREVIEW_AUTH_CHANGED") } }
    }.runOnQueue(.main)
    Function("updateQuickAccess") { (id: String, json: String) in DispatchQueue.main.async { self.preview?.updateQuickAccess(id: id, json: json) } }
    Function("updateIdleDeadline") { (id: String, deadlineAt: Double) in DispatchQueue.main.async { self.preview?.updateIdleDeadline(id: id, deadlineAt: deadlineAt) } }
    Function("idleKeepRunningFailed") { (id: String) in DispatchQueue.main.async { self.preview?.idleKeepRunningFailed(id: id) } }
    Function("reportIdleStopFailed") { (id: String) in DispatchQueue.main.async { self.preview?.reportIdleStopFailed(id: id) } }
    Function("resumeViewer") { (id: String, generation: Int) in DispatchQueue.main.async { self.preview?.resume(id: id, generation: generation) } }
    Function("statusFresh") { (id: String, generation: Int) in DispatchQueue.main.async { self.preview?.statusFresh(id: id, generation: generation) } }
    Function("allowContactHold") { (id: String) in DispatchQueue.main.async { self.preview?.allowContactHold(id: id) } }
    Function("accessDenied") { (id: String) in DispatchQueue.main.async { self.preview?.accessDenied(id: id) } }
    Function("updateLeaseExpiry") { (id: String, expiresAt: Double) in DispatchQueue.main.async { self.preview?.updateLeaseExpiry(id: id, expiresAt: expiresAt) } }
    Function("startStream") { (id: String) in DispatchQueue.main.async { self.preview?.startStream(id) } }
    Function("grantCredit") { (id: String, bytes: Int) in DispatchQueue.main.async { self.preview?.credit(id, bytes) } }
    Function("closeStream") { (id: String) in DispatchQueue.main.async { self.preview?.closeStream(id) } }
    AsyncFunction("writeStream") { (id: String, data: String, promise: Promise) in
      guard let preview = self.preview else { promise.reject("PREVIEW_VIEWER_CLOSED", "PREVIEW_VIEWER_CLOSED"); return }
      preview.write(id, data) { self.finish($0, promise) }
    }.runOnQueue(.main)
    AsyncFunction("discoverHosts") { (promise: Promise) in
      self.hostBrowser.start(promise)
    }.runOnQueue(.main)
    AsyncFunction("stopDiscovery") {
      self.hostBrowser.stop()
    }.runOnQueue(.main)
    OnDestroy {
      DispatchQueue.main.async { self.fileMediaDisposed = true; for gateway in self.fileMedia.values { gateway.close() }; self.fileMedia.removeAll() }
      DispatchQueue.main.async { self.hostBrowser.stop(); self.preview?.dispose(); self.preview = nil }
    }
  }
}
