import Foundation

/// UI-free bounded policy shared by the actual native predicate and policy tests.
final class PreviewAuthentication {
  static func id(_ value: String) -> Bool { value.range(of: "^[A-Za-z0-9_-]{32,128}$", options: .regularExpression) != nil }
  static func intent(_ url: URL, origin: URL) -> (provider: String, request: String)? {
    guard url.absoluteString.utf8.count <= 1024, url.scheme == origin.scheme, url.host == origin.host, url.port == origin.port,
      url.user == nil, url.password == nil, url.fragment == nil, URLComponents(url: url, resolvingAgainstBaseURL: false)?.percentEncodedPath == "/__amble/preview-auth/start",
      let fields = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems, fields.count == 2,
      let provider = fields.first(where: { $0.name == "provider" })?.value,
      let request = fields.first(where: { $0.name == "request" })?.value,
      provider.range(of: "^[A-Za-z0-9_-]{1,64}$", options: .regularExpression) != nil, id(request) else { return nil }
    return (provider, request)
  }
  static func publicLaunch(_ url: URL) -> Bool {
    guard url.absoluteString.utf8.count <= 2048, url.scheme == "https", url.port == nil, url.user == nil, url.password == nil, url.fragment == nil,
      let host = url.host?.lowercased(), host.contains("."), !host.hasSuffix("."),
      host.range(of: "^[a-z0-9.-]+$", options: .regularExpression) != nil,
      host.range(of: "^[0-9.]+$", options: .regularExpression) == nil,
      host.range(of: "\\.(localhost|local|internal|lan|home|test)$", options: .regularExpression) == nil else { return false }
    return true
  }
  static func path(_ value: String) -> Bool {
    guard value.utf8.count <= 512, value.hasPrefix("/"), !value.hasPrefix("//"), let decoded = value.removingPercentEncoding,
      !decoded.hasPrefix("//"), decoded.range(of: "[?#\\\\\\x00-\\x20]", options: .regularExpression) == nil,
      !decoded.split(separator: "/").contains(where: { $0 == "." || $0 == ".." }) else { return false }
    return true
  }
  static func deviceReturn(_ url: URL) -> String? {
    guard url.scheme == "amble", url.host == "preview-auth", url.path == "/return", url.user == nil, url.password == nil, url.port == nil, url.fragment == nil,
      let fields = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems, fields.count == 1,
      fields[0].name == "attempt", let id = fields[0].value, self.id(id) else { return nil }
    return id
  }
  private var permit: String?
  private var generation = 0
  private var deadline: Double = 0
  func issue(generation: Int, deadline: Double) -> String { self.generation = generation; self.deadline = deadline; let id = UUID().uuidString.replacingOccurrences(of: "-", with: ""); permit = id; return id }
  func consume(_ raw: String, exactFrame: Bool, foreground: Bool, granted: Bool, generation: Int, now: Double) -> Bool {
    guard exactFrame, foreground, !granted, generation == self.generation, now < deadline, Self.id(raw), permit == raw else { return false }
    permit = nil; return true
  }
  func retire() { permit = nil; deadline = 0; generation += 1 }
}
