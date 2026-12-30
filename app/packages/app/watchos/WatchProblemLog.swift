import Foundation

/// Metadata-only event. A note body, title, path, command or audio has no field here, and an
/// unknown field rejects the whole line instead of being ignored.
struct WatchProblemEvent: Codable, Equatable {
  static let maxMetric = 1_000_000_000

  /// Milliseconds since 1970. `Int` is 32 bits on arm64_32 watches (Series 4 to 8 and SE),
  /// where converting this value to `Int` traps, so it is `Int64`.
  let at: Int64
  let kind: String
  var code: String?
  var count: Int?
  var bytes: Int?
  var durationMs: Int?

  enum CodingKeys: String, CodingKey, CaseIterable {
    case at, kind, code, count, bytes, durationMs
  }

  init(at: Int64, kind: String, code: String? = nil, count: Int? = nil, bytes: Int? = nil,
       durationMs: Int? = nil) {
    self.at = at
    self.kind = kind
    self.code = code
    self.count = count
    self.bytes = bytes
    self.durationMs = durationMs
  }

  private struct AnyCodingKey: CodingKey {
    var stringValue: String
    var intValue: Int?

    init?(stringValue: String) { self.stringValue = stringValue }
    init?(intValue: Int) {
      self.stringValue = String(intValue)
      self.intValue = intValue
    }
  }

  init(from decoder: Decoder) throws {
    let container = try decoder.container(keyedBy: CodingKeys.self)
    let allowed = Set(CodingKeys.allCases.map(\.stringValue))
    let present = try decoder.container(keyedBy: AnyCodingKey.self).allKeys
    guard present.allSatisfy({ allowed.contains($0.stringValue) }),
          let at = try? container.decode(Int64.self, forKey: .at),
          let kind = try? container.decode(String.self, forKey: .kind),
          WatchProblemEvent.valid(at: at, kind: kind) else {
      throw DecodingError.dataCorrupted(.init(codingPath: decoder.codingPath,
                                              debugDescription: "Not a metadata event"))
    }
    let code = try? container.decode(String.self, forKey: .code)
    let count = try? container.decode(Int.self, forKey: .count)
    let bytes = try? container.decode(Int.self, forKey: .bytes)
    let durationMs = try? container.decode(Int.self, forKey: .durationMs)
    guard WatchProblemEvent.valid(code: code), WatchProblemEvent.metric(count),
          WatchProblemEvent.metric(bytes), WatchProblemEvent.metric(durationMs) else {
      throw DecodingError.dataCorrupted(.init(codingPath: decoder.codingPath,
                                              debugDescription: "Not a metadata event"))
    }
    self.init(at: at, kind: kind, code: code, count: count, bytes: bytes,
              durationMs: durationMs)
  }

  static let kinds: Set<String> = [
    "link", "snapshot", "voice", "approval", "send", "queue", "call", "background", "failure",
  ]

  static func valid(at: Int64, kind: String) -> Bool {
    at >= 0 && kinds.contains(kind)
  }

  static func valid(code: String?) -> Bool {
    guard let code else { return true }
    return code.range(of: "^[A-Z][A-Z0-9_]{2,47}$", options: .regularExpression) != nil
  }

  static func metric(_ value: Int?) -> Bool {
    guard let value else { return true }
    return value >= 0 && value <= maxMetric
  }
}

extension WatchProblemEvent {
  var date: Date { Date(timeIntervalSince1970: Double(at) / 1000) }

  /// One line for the watch's log screen: the kind and the metadata it carries.
  var summary: String {
    var parts = [kind]
    if let code { parts.append(code) }
    if let count { parts.append("count \(count)") }
    if let bytes { parts.append("\(bytes) bytes") }
    if let durationMs { parts.append("\(durationMs) ms") }
    return parts.joined(separator: " ")
  }
}

struct WatchLogBatch: Equatable {
  let id: String
  let text: String
}

/// The watch keeps about 1 MB of events and hands them over in batches. A batch stays until the
/// transfer finishes; a failed transfer puts it back, so a suspension does not lose the tail.
/// A line belongs to at most one batch at a time, so nothing is sent twice while it is on its way.
final class WatchProblemLog {
  static let maxBytes = 1_048_576
  static let maxBatchBytes = 60_000
  static let maxEvents = 20_000
  /// Each transfer wakes both radios, so events wait for company unless this many have piled up.
  static let sendNowCount = 50
  static let sendNowBytes = 32_000

  private struct Entry {
    let id: UInt64
    let line: String
  }

  private let fileURL: URL
  private let maxBytes: Int
  private let maxEvents: Int
  private var entries: [Entry] = []
  private var nextId: UInt64 = 0
  private var inFlight: [String: Set<UInt64>] = [:]

  init(fileURL: URL? = nil, maxBytes: Int = WatchProblemLog.maxBytes,
       maxEvents: Int = WatchProblemLog.maxEvents) {
    self.maxBytes = maxBytes
    self.maxEvents = maxEvents
    if let fileURL {
      self.fileURL = fileURL
    } else {
      let base = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first
        ?? URL(fileURLWithPath: NSTemporaryDirectory())
      self.fileURL = base.appendingPathComponent("amble-watch-problem-log.jsonl")
    }
    if let text = try? String(contentsOf: self.fileURL, encoding: .utf8) {
      for line in text.split(whereSeparator: \.isNewline) { append(String(line)) }
    }
  }

  var count: Int { entries.count }

  private var waiting: [Entry] {
    let sending = inFlight.values.reduce(into: Set<UInt64>()) { $0.formUnion($1) }
    return entries.filter { !sending.contains($0.id) }
  }

  /// Enough is waiting to send now instead of after the usual delay.
  var shouldSendNow: Bool {
    let pending = waiting
    return pending.count >= Self.sendNowCount
      || pending.reduce(0) { $0 + $1.line.utf8.count + 1 } >= Self.sendNowBytes
  }

  private func append(_ line: String) {
    entries.append(Entry(id: nextId, line: line))
    nextId += 1
  }

  func record(_ kind: String, code: String? = nil, count: Int? = nil, bytes: Int? = nil,
              durationMs: Int? = nil, at: Date = Date()) {
    let milliseconds = at.timeIntervalSince1970 * 1000
    guard milliseconds.isFinite, milliseconds >= 0, milliseconds < 9e15 else { return }
    let event = WatchProblemEvent(at: Int64(milliseconds), kind: kind,
                                  code: code, count: count, bytes: bytes,
                                  durationMs: durationMs)
    guard WatchProblemEvent.valid(at: event.at, kind: event.kind),
          WatchProblemEvent.valid(code: event.code), WatchProblemEvent.metric(event.count),
          WatchProblemEvent.metric(event.bytes), WatchProblemEvent.metric(event.durationMs),
          let data = try? JSONEncoder().encode(event),
          let line = String(data: data, encoding: .utf8),
          line.utf8.count <= Self.maxBatchBytes else { return }
    append(line)
    trim()
    save()
  }

  /// The newest events first, for the watch's own log screen.
  func recent(limit: Int) -> [WatchProblemEvent] {
    entries.suffix(max(0, limit)).reversed().compactMap {
      try? JSONDecoder().decode(WatchProblemEvent.self, from: Data($0.line.utf8))
    }
  }

  /// The oldest waiting lines within a byte budget, retained until `acknowledge`.
  func nextBatch(maxBytes: Int = WatchProblemLog.maxBatchBytes) -> WatchLogBatch? {
    var selected: [Entry] = []
    var size = 0
    for entry in waiting {
      let lineBytes = entry.line.utf8.count + 1
      if size + lineBytes > maxBytes { break }
      selected.append(entry)
      size += lineBytes
    }
    guard !selected.isEmpty else { return nil }
    let batch = WatchLogBatch(id: UUID().uuidString,
                              text: selected.map(\.line).joined(separator: "\n"))
    inFlight[batch.id] = Set(selected.map(\.id))
    return batch
  }

  func acknowledge(_ id: String) {
    guard let sent = inFlight.removeValue(forKey: id) else { return }
    entries.removeAll { sent.contains($0.id) }
    save()
  }

  func requeue(_ id: String) {
    inFlight[id] = nil
  }

  /// The call history the watch shows. It is its own small log that is never handed to the
  /// iPhone: the problem log drops each event once the iPhone has it.
  static func callHistory(fileURL: URL? = nil) -> WatchProblemLog {
    let base = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first
      ?? URL(fileURLWithPath: NSTemporaryDirectory())
    return WatchProblemLog(fileURL: fileURL ?? base.appendingPathComponent("amble-watch-call-log.jsonl"),
                           maxEvents: maxCallEvents)
  }
  static let maxCallEvents = 100

  func clear() {
    entries = []
    inFlight = [:]
    save()
  }

  /// Removes every event of one kind, leaving the rest of the log as it was.
  func clear(kind: String) {
    entries.removeAll { entry in
      guard
        let event = try? JSONDecoder().decode(WatchProblemEvent.self, from: Data(entry.line.utf8))
      else { return false }
      return event.kind == kind
    }
    save()
  }

  private func trim() {
    var bytes = entries.reduce(0) { $0 + $1.line.utf8.count + 1 }
    var dropped = 0
    while dropped < entries.count, bytes > maxBytes || entries.count - dropped > maxEvents {
      bytes -= entries[dropped].line.utf8.count + 1
      dropped += 1
    }
    entries.removeFirst(dropped)
  }

  private func save() {
    let text = entries.map(\.line).joined(separator: "\n")
    try? text.data(using: .utf8)?.write(to: fileURL, options: .atomic)
  }
}
