import Foundation

/// A bounded page path within the private gateway's existing origin.
enum PreviewPage {
  static func validPath(_ path: String) -> Bool {
    path.utf16.count <= 4096 && path.hasPrefix("/") && !path.hasPrefix("//") &&
      !path.unicodeScalars.contains { $0.value <= 32 || $0.value == 127 || $0.value == 92 }
  }

  static func url(origin: URL, path: String) -> URL? {
    guard validPath(path), let result = URL(string: path, relativeTo: origin)?.absoluteURL,
      result.scheme == origin.scheme, result.host == origin.host, result.port == origin.port,
      result.user == nil, result.password == nil else { return nil }
    return result
  }
}
