import UIKit
import AVFoundation
import PhotosUI
import UniformTypeIdentifiers

/// One file input at a time: Amble consent first, then a system picker or the camera. The page
/// receives only copies of what the user chose, removed when its document is discarded.
final class PreviewFileUploads: NSObject, PHPickerViewControllerDelegate, UIDocumentPickerDelegate,
  UIImagePickerControllerDelegate, UINavigationControllerDelegate, UIAdaptivePresentationControllerDelegate {
  private static let maximum = 20
  private static var root: URL {
    FileManager.default.temporaryDirectory.appendingPathComponent("amble-preview-uploads", isDirectory: true)
  }
  private let label: String
  private let active: () -> Bool
  private let presenter: () -> UIViewController?
  /// "warning" for a refusal, "error" for a transfer that could not be completed.
  private let diagnostic: (String) -> Void
  private let directory: URL
  private let systemPrompt = PreviewMediaSystemPrompt(active: { UIApplication.shared.applicationState == .active })
  private var departure = PreviewDeparture()
  private var reply: (([URL]?) -> Void)?
  private weak var presented: UIViewController?
  private var generation = 0
  private var multiple = false

  /// True only while a picker, the camera or its OS prompt is in front, within the limit.
  var departing: Bool { reply != nil && departure.active(now: Date()) }

  init(label: String, active: @escaping () -> Bool, presenter: @escaping () -> UIViewController?, diagnostic: @escaping (String) -> Void) {
    self.label = label; self.active = active; self.presenter = presenter; self.diagnostic = diagnostic
    // One viewer exists at a time, so anything left here belongs to a discarded document.
    try? FileManager.default.removeItem(at: PreviewFileUploads.root)
    directory = PreviewFileUploads.root.appendingPathComponent(UUID().uuidString, isDirectory: true)
    super.init()
  }

  func request(multiple: Bool, directories: Bool, reply: @escaping ([URL]?) -> Void) {
    guard self.reply == nil, !directories, active(), let host = presenter(), host.presentedViewController == nil else {
      diagnostic("warning"); reply(nil); return
    }
    self.reply = reply; self.multiple = multiple; generation += 1
    let token = generation
    let sheet = UIAlertController(
      title: "Give “\(label)” a file from this device?",
      message: "Only what you choose now is given to this preview, which can upload it. Amble asks every time.",
      preferredStyle: .actionSheet
    )
    sheet.addAction(UIAlertAction(title: "Photo Library", style: .default) { [weak self, weak sheet] _ in
      sheet?.dismiss(animated: true) { self?.photos(token) }
    })
    sheet.addAction(UIAlertAction(title: "Choose File", style: .default) { [weak self, weak sheet] _ in
      sheet?.dismiss(animated: true) { self?.documents(token) }
    })
    if UIImagePickerController.isSourceTypeAvailable(.camera) {
      sheet.addAction(UIAlertAction(title: "Take Photo or Video", style: .default) { [weak self, weak sheet] _ in
        sheet?.dismiss(animated: true) { self?.confirmCamera(token) }
      })
    }
    sheet.addAction(UIAlertAction(title: "Cancel", style: .cancel) { [weak self] _ in self?.finish(token, nil, "warning") })
    sheet.popoverPresentationController?.sourceView = host.view
    sheet.popoverPresentationController?.sourceRect = CGRect(x: host.view.bounds.midX, y: host.view.bounds.midY, width: 1, height: 1)
    sheet.popoverPresentationController?.permittedArrowDirections = []
    presented = sheet
    host.present(sheet, animated: true)
  }

  func becameActive() { systemPrompt.becameActive() }

  /// Lifecycle withdrawal: dismiss whatever this owner presented and answer the page once.
  func cancel() {
    guard reply != nil else { return }
    let open = presented; presented = nil
    open?.dismiss(animated: false)
    finish(generation, nil, "warning")
  }

  func dispose() {
    cancel()
    try? FileManager.default.removeItem(at: directory)
  }

  /// The presenting viewer, only while this exact request may still continue.
  private func continuing(_ token: Int) -> UIViewController? {
    guard token == generation, reply != nil else { return nil }
    guard active(), let host = presenter(), host.presentedViewController == nil else { finish(token, nil, "warning"); return nil }
    return host
  }

  private func depart(_ token: Int) -> Bool {
    guard departure.begin(now: Date()) else { return false }
    DispatchQueue.main.asyncAfter(deadline: .now() + PreviewDeparture.limit) { [weak self] in
      guard let self, self.generation == token, self.departure.pending, !self.departure.active(now: Date()) else { return }
      let open = self.presented; self.presented = nil
      open?.dismiss(animated: false)
      self.finish(token, nil, "error")
    }
    return true
  }

  private func show(_ picker: UIViewController, from host: UIViewController, token: Int) {
    guard depart(token) else { finish(token, nil, "warning"); return }
    presented = picker
    picker.presentationController?.delegate = self
    host.present(picker, animated: true)
  }

  private func photos(_ token: Int) {
    guard let host = continuing(token) else { return }
    var configuration = PHPickerConfiguration()
    configuration.selectionLimit = multiple ? Self.maximum : 1
    configuration.filter = .any(of: [.images, .videos])
    let picker = PHPickerViewController(configuration: configuration)
    picker.delegate = self
    show(picker, from: host, token: token)
  }

  private func documents(_ token: Int) {
    guard let host = continuing(token) else { return }
    let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.item], asCopy: true)
    picker.allowsMultipleSelection = multiple
    picker.delegate = self
    show(picker, from: host, token: token)
  }

  /// Camera capture through a file input needs its own consent, then the OS permission.
  private func confirmCamera(_ token: Int) {
    guard let host = continuing(token) else { return }
    let prompt = UIAlertController(
      title: "Allow “\(label)” to use this device’s camera?",
      message: "The photo or video you take is given to this preview, which can upload it. Video includes sound.",
      preferredStyle: .alert
    )
    prompt.addAction(UIAlertAction(title: "Deny", style: .cancel) { [weak self] _ in self?.finish(token, nil, "warning") })
    prompt.addAction(UIAlertAction(title: "Allow camera", style: .default) { [weak self, weak prompt] _ in
      prompt?.dismiss(animated: true) { self?.authorizeCamera(token) }
    })
    presented = prompt
    host.present(prompt, animated: true)
  }

  private func authorizeCamera(_ token: Int) {
    guard continuing(token) != nil else { return }
    guard let purpose = Bundle.main.object(forInfoDictionaryKey: "NSCameraUsageDescription") as? String,
      !purpose.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { finish(token, nil, "error"); return }
    switch AVCaptureDevice.authorizationStatus(for: .video) {
    case .authorized: camera(token)
    case .notDetermined:
      guard depart(token) else { finish(token, nil, "warning"); return }
      systemPrompt.request(operation: { complete in
        AVCaptureDevice.requestAccess(for: .video) { allowed in
          DispatchQueue.main.async { complete(allowed) }
        }
      }, reply: { [weak self] allowed in
        guard let self, self.generation == token else { return }
        self.departure.end()
        if allowed { self.camera(token) } else { self.finish(token, nil, "warning") }
      })
    case .restricted, .denied: finish(token, nil, "warning")
    @unknown default: finish(token, nil, "warning")
    }
  }

  private func camera(_ token: Int) {
    guard let host = continuing(token) else { return }
    guard UIImagePickerController.isSourceTypeAvailable(.camera) else { finish(token, nil, "error"); return }
    let picker = UIImagePickerController()
    picker.sourceType = .camera
    picker.mediaTypes = UIImagePickerController.availableMediaTypes(for: .camera) ?? [UTType.image.identifier]
    picker.delegate = self
    show(picker, from: host, token: token)
  }

  func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
    guard picker === presented else { return }
    presented = nil
    picker.dismiss(animated: true)
    let token = generation
    guard !results.isEmpty else { finish(token, nil, nil); return }
    let target = directory.appendingPathComponent(UUID().uuidString, isDirectory: true)
    let group = DispatchGroup()
    var copies = [URL?](repeating: nil, count: results.count)
    for (index, result) in results.enumerated() {
      let provider = result.itemProvider
      guard let type = provider.registeredTypeIdentifiers.first(where: {
        UTType($0)?.conforms(to: .image) == true || UTType($0)?.conforms(to: .movie) == true
      }) else { continue }
      group.enter()
      // The provided file disappears when this callback returns, so copy it here.
      provider.loadFileRepresentation(forTypeIdentifier: type) { url, _ in
        let copy = url.flatMap { Self.copy($0, into: target.appendingPathComponent(String(index), isDirectory: true)) }
        DispatchQueue.main.async { copies[index] = copy; group.leave() }
      }
    }
    group.notify(queue: .main) { [weak self] in
      let files = copies.compactMap { $0 }
      let complete = files.count == results.count
      self?.finish(token, complete ? files : nil, complete ? nil : "error")
    }
  }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    guard controller === presented else { return }
    presented = nil
    let target = directory.appendingPathComponent(UUID().uuidString, isDirectory: true)
    var files: [URL] = []
    for (index, url) in urls.prefix(multiple ? Self.maximum : 1).enumerated() {
      guard let copy = Self.copy(url, into: target.appendingPathComponent(String(index), isDirectory: true)) else { continue }
      // `asCopy` leaves an app-owned temporary copy behind.
      try? FileManager.default.removeItem(at: url)
      files.append(copy)
    }
    let complete = !urls.isEmpty && files.count == urls.count
    finish(generation, complete ? files : nil, complete ? nil : "error")
  }

  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
    guard controller === presented else { return }
    presented = nil
    finish(generation, nil, nil)
  }

  func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
    guard picker === presented else { return }
    presented = nil
    let target = directory.appendingPathComponent(UUID().uuidString, isDirectory: true)
    var file: URL?
    if let video = info[.mediaURL] as? URL {
      file = Self.copy(video, into: target)
      // The copied file is the only one the page may read; the picker's recording is temporary.
      try? FileManager.default.removeItem(at: video)
    } else if let image = info[.originalImage] as? UIImage, let data = image.jpegData(compressionQuality: 0.9) {
      let photo = target.appendingPathComponent("photo.jpg")
      do {
        try FileManager.default.createDirectory(at: target, withIntermediateDirectories: true)
        try data.write(to: photo, options: .atomic)
        file = photo
      } catch { file = nil }
    }
    picker.dismiss(animated: true)
    finish(generation, file.map { [$0] }, file == nil ? "error" : nil)
  }

  func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
    guard picker === presented else { return }
    presented = nil
    picker.dismiss(animated: true)
    finish(generation, nil, nil)
  }

  /// An interactive swipe dismissal reports no picker result.
  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
    guard presentationController.presentedViewController === presented else { return }
    presented = nil
    finish(generation, nil, nil)
  }

  /// WebKit requires exactly one answer for each open panel.
  private func finish(_ token: Int, _ files: [URL]?, _ level: String?) {
    guard token == generation, let answer = reply else { return }
    reply = nil; generation += 1
    departure.end()
    if let level { diagnostic(level) }
    answer(files)
  }

  /// Runs on the item provider's background queue for photo library results.
  nonisolated private static func copy(_ source: URL, into folder: URL) -> URL? {
    do {
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      let target = folder.appendingPathComponent(source.lastPathComponent)
      try FileManager.default.copyItem(at: source, to: target)
      return target
    } catch { return nil }
  }
}
