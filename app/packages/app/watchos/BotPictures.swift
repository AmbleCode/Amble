// Pet pictures the iPhone sent, one file per picture name, in the watch's Caches. The bounded
// cache is an idea from Pocket Casts' watch image helper; no code is copied from it.
import Foundation
import UIKit

struct BotPictures {
  private static var directory: URL? {
    FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first?
      .appendingPathComponent("amble-bot-pictures", isDirectory: true)
  }

  private static func file(_ rev: String) -> URL? {
    watchPictureRev(rev).flatMap { directory?.appendingPathComponent("\($0).png") }
  }

  static func image(_ rev: String) -> UIImage? {
    file(rev).flatMap { UIImage(contentsOfFile: $0.path) }
  }

  func has(_ rev: String) -> Bool {
    Self.file(rev).map { FileManager.default.fileExists(atPath: $0.path) } ?? false
  }

  /// Keeps only something that decodes as a picture of the size the iPhone sends.
  func store(_ picture: WatchPictureReply) -> Bool {
    guard let url = Self.file(picture.rev), let directory = Self.directory,
          let data = Data(base64Encoded: picture.data), data.count <= 32 * 1024,
          UIImage(data: data) != nil else { return false }
    do {
      try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
      try data.write(to: url, options: .atomic)
      return true
    } catch {
      return false
    }
  }

  func prune(used: Set<String>) {
    guard let directory = Self.directory,
          let urls = try? FileManager.default.contentsOfDirectory(
            at: directory, includingPropertiesForKeys: [.fileSizeKey, .contentModificationDateKey]) else { return }
    let files = urls.map { url -> WatchPictureFile in
      let values = try? url.resourceValues(forKeys: [.fileSizeKey, .contentModificationDateKey])
      return WatchPictureFile(rev: url.deletingPathExtension().lastPathComponent,
                              bytes: values?.fileSize ?? 0,
                              modified: values?.contentModificationDate ?? .distantPast)
    }
    for rev in watchPicturesToDelete(files, used: used) {
      try? FileManager.default.removeItem(at: directory.appendingPathComponent("\(rev).png"))
    }
  }

  func removeAll() {
    if let directory = Self.directory { try? FileManager.default.removeItem(at: directory) }
  }
}
