import Foundation

/// The rows and voice state the phone publishes for the car. Built by the app's JavaScript
/// CarPlay model and validated here before a template sees it.
///
/// Portions Copyright (c) 2026 kaishi00 (MIT). See legal/third-party-notices.txt.
struct AmbleCarPlaySnapshot: Codable {
  struct Host: Codable {
    let id: String
    let name: String
    let online: Bool
  }

  struct Bot: Codable {
    let id: String
    let name: String
    let serverId: String
    let agentId: String
    let hostName: String
    let detail: String?
    /// "Computer offline", "Needs you" or "Working". Absent when there is nothing to say.
    let state: String?
    /// A file:// URL of a PNG of the Bot's Pet, written by the phone. Absent: the orb or symbol.
    var picture: String?
    /// The stops of the Bot's ball, as #RRGGBB. Drawn when it has no picture.
    let colors: [String]?
  }

  struct Chat: Codable {
    let id: String
    let title: String
    let detail: String?
    let botId: String
    let serverId: String
    let agentId: String
  }

  /// An answer the car may give to what an agent asks.
  struct Choice: Codable {
    let id: String
    let label: String
    let destructive: Bool
  }

  /// An agent that waits for the person, is working, or is idle and can be called.
  struct Job: Codable {
    let id: String
    let title: String
    let detail: String
    let needsYou: Bool
    let idle: Bool?
    /// The waiting request, what it asks, and the answers safe to give from the car. Without
    /// choices it is answered on the phone, or by talking to the agent.
    let requestId: String?
    let message: String?
    let choices: [Choice]?
  }

  /// A prompt saved on the phone; the car shows its title and sends its id.
  struct Shortcut: Codable {
    let id: String
    let title: String
  }

  /// A Bot's schedule. The car shows its name and next run, and may run it now.
  struct Routine: Codable {
    let id: String
    let botId: String
    let title: String
    let detail: String
  }

  struct VoicePicker: Codable, Equatable {
    struct Choice: Codable, Equatable {
      let id: String
      let label: String
    }

    let botId: String
    let selectedVoiceId: String
    let choices: [Choice]
  }

  struct Voice: Codable {
    let state: String
    let muted: Bool
    let canStopReply: Bool
    let active: Bool?
    let activeBotName: String?
    let chatTitle: String?
    /// The called Bot's Pet picture, as for `Bot.picture`.
    var activePicture: String?
    /// The called Bot's ball, as for `Bot.colors`.
    let activeColors: [String]?
    /// True while the phone is placing the call, before the mic is listening.
    let starting: Bool?
    let errorTitleVariants: [String]?
  }

  let hosts: [Host]
  var bots: [Bot]
  let pinnedChats: [Chat]
  let recentChats: [Chat]
  let selectedHostId: String?
  let selectedBotId: String?
  let activeChatId: String?
  let placeholder: String?
  /// Why the Voice tab lists no Bots.
  let botsPlaceholder: String?
  let jobs: [Job]?
  let shortcuts: [Shortcut]?
  let routines: [Routine]?
  let voicePicker: VoicePicker?
  var voice: Voice

  static let empty = AmbleCarPlaySnapshot(
    hosts: [],
    bots: [],
    pinnedChats: [],
    recentChats: [],
    selectedHostId: nil,
    selectedBotId: nil,
    activeChatId: nil,
    placeholder: "Loading…",
    botsPlaceholder: nil,
    jobs: nil,
    shortcuts: nil,
    routines: nil,
    voicePicker: nil,
    voice: Voice(
      state: "ready", muted: false, canStopReply: false, active: false, activeBotName: nil, chatTitle: nil,
      activePicture: nil, activeColors: nil, starting: false, errorTitleVariants: []))

  /// Decodes the JSON string from JavaScript, clamped to CarPlay's driving limits.
  static func decode(_ json: String) -> AmbleCarPlaySnapshot? {
    guard let data = json.data(using: .utf8), data.count <= 200_000,
      let raw = try? JSONDecoder().decode(AmbleCarPlaySnapshot.self, from: data)
    else { return nil }
    return sanitized(raw)
  }

  private static func clean(_ value: String, max: Int = 80) -> String {
    let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
    guard trimmed.count > max else { return trimmed }
    return String(trimmed.prefix(max - 1)).trimmingCharacters(in: .whitespaces) + "…"
  }

  private static func validId(_ value: String) -> String? {
    let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
    return !trimmed.isEmpty && trimmed.count <= 200 ? trimmed : nil
  }

  /// Only a local PNG the phone wrote is drawn in the car; any other string is dropped.
  private static func validPicture(_ value: String?) -> String? {
    guard let value = value?.trimmingCharacters(in: .whitespacesAndNewlines),
      value.count <= 500, value.lowercased().hasPrefix("file:///"),
      value.lowercased().hasSuffix(".png"), URL(string: value)?.isFileURL == true
    else { return nil }
    return value
  }

  private static func validColors(_ value: [String]?) -> [String]? {
    let stops = (value ?? []).filter {
      $0.range(of: "^#[0-9a-fA-F]{6}$", options: .regularExpression) != nil
    }.prefix(3)
    return stops.count >= 2 ? Array(stops) : nil
  }

  private static func sanitized(_ raw: AmbleCarPlaySnapshot) -> AmbleCarPlaySnapshot {
    let hosts = raw.hosts.compactMap { host -> Host? in
      guard let id = validId(host.id) else { return nil }
      let name = clean(host.name)
      return Host(id: id, name: name.isEmpty ? "Computer" : name, online: host.online)
    }.prefix(12)
    let bots = raw.bots.compactMap { bot -> Bot? in
      guard let id = validId(bot.id), let serverId = validId(bot.serverId),
        let agentId = validId(bot.agentId)
      else { return nil }
      let name = clean(bot.name)
      let hostName = clean(bot.hostName)
      return Bot(
        id: id, name: name.isEmpty ? "Bot" : name, serverId: serverId, agentId: agentId,
        hostName: hostName.isEmpty ? "Computer" : hostName,
        detail: clean(bot.detail ?? hostName), state: bot.state.map { clean($0, max: 20) },
        picture: validPicture(bot.picture),
        colors: validColors(bot.colors))
    }.prefix(12)
    func chats(_ rows: [Chat]) -> [Chat] {
      Array(
        rows.compactMap { chat -> Chat? in
          guard let id = validId(chat.id), let botId = validId(chat.botId),
            let serverId = validId(chat.serverId), let agentId = validId(chat.agentId)
          else { return nil }
          let title = clean(chat.title)
          return Chat(
            id: id, title: title.isEmpty ? "New chat" : title,
            detail: chat.detail.map { clean($0) }, botId: botId, serverId: serverId,
            agentId: agentId)
        }.prefix(11))
    }
    func message(_ value: String?) -> String? {
      value.map { clean($0) }.flatMap { $0.isEmpty ? nil : $0 }
    }
    let voice = raw.voice
    let errorTitles = (voice.errorTitleVariants ?? []).compactMap { title -> String? in
      let cleaned = clean(title, max: 120)
      return cleaned.isEmpty ? nil : cleaned
    }.prefix(3)
    return AmbleCarPlaySnapshot(
      hosts: Array(hosts), bots: Array(bots), pinnedChats: chats(raw.pinnedChats),
      recentChats: chats(raw.recentChats),
      selectedHostId: raw.selectedHostId.flatMap(validId),
      selectedBotId: raw.selectedBotId.flatMap(validId),
      activeChatId: raw.activeChatId.flatMap(validId),
      placeholder: message(raw.placeholder),
      botsPlaceholder: message(raw.botsPlaceholder),
      jobs: (raw.jobs ?? []).compactMap { job -> Job? in
        guard let id = validId(job.id) else { return nil }
        let title = clean(job.title)
        let choices = (job.choices ?? []).compactMap { choice -> Choice? in
          guard let id = validId(choice.id) else { return nil }
          return Choice(id: id, label: clean(choice.label, max: 40), destructive: choice.destructive)
        }.prefix(4)
        return Job(
          id: id, title: title.isEmpty ? "Agent" : title, detail: clean(job.detail),
          needsYou: job.needsYou, idle: job.idle, requestId: job.requestId.flatMap(validId),
          message: job.message.map { clean($0, max: 200) }, choices: Array(choices))
      }.prefix(12).map { $0 },
      shortcuts: (raw.shortcuts ?? []).compactMap { shortcut -> Shortcut? in
        guard let id = validId(shortcut.id) else { return nil }
        let title = clean(shortcut.title)
        return title.isEmpty ? nil : Shortcut(id: id, title: title)
      }.prefix(8).map { $0 },
      routines: (raw.routines ?? []).compactMap { routine -> Routine? in
        guard let id = validId(routine.id), let botId = validId(routine.botId) else { return nil }
        let title = clean(routine.title)
        return title.isEmpty
          ? nil : Routine(id: id, botId: botId, title: title, detail: clean(routine.detail))
      }.prefix(12).map { $0 },
      voicePicker: raw.voicePicker.flatMap { picker in
        guard let botId = validId(picker.botId), botId == raw.selectedBotId,
          bots.contains(where: { $0.id == botId })
        else { return nil }
        let choices = picker.choices.prefix(128).compactMap { choice -> VoicePicker.Choice? in
          guard let id = validId(choice.id) else { return nil }
          let label = clean(choice.label)
          return label.isEmpty ? nil : VoicePicker.Choice(id: id, label: label)
        }
        guard !choices.isEmpty else { return nil }
        return VoicePicker(
          botId: botId, selectedVoiceId: validId(picker.selectedVoiceId) ?? "default", choices: choices)
      },
      voice: Voice(
        state: voice.state, muted: voice.muted, canStopReply: voice.canStopReply, active: voice.active,
        activeBotName: voice.activeBotName.flatMap { value -> String? in
          let cleaned = clean(value)
          return cleaned.isEmpty ? nil : cleaned
        },
        chatTitle: voice.chatTitle.flatMap { value -> String? in
          let cleaned = clean(value)
          return cleaned.isEmpty ? nil : cleaned
        },
        activePicture: validPicture(voice.activePicture),
        activeColors: validColors(voice.activeColors),
        starting: voice.starting == true,
        errorTitleVariants: Array(errorTitles)))
  }
}
