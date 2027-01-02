// Adapted from Hermes Conduit (Conduit/CarPlay/CarPlayBrowseTemplates.swift) for Amble.
// Portions Copyright (c) 2026 kaishi00 (MIT). See legal/third-party-notices.txt.
//
// The home the voice screen takes turns with, and the car's first screen: four tabs, Bots (a grid;
// a tap calls that Bot), Chats, Jobs and Voice (computers and Bots). The two take turns as
// the root template, so nothing goes deeper than two levels (CarPlay allows voice apps three).
// Rows carry titles, status and an icon only, never a reply: answers are always spoken.
//
// The row models are the snapshot's validated rows; the factory turns them into CarPlay
// templates. Amble has one host voice mode, so the Voice tab lists the computers and Bots that
// a call can target, and Jobs shows the empty state until background voice jobs exist.

import CarPlay
import UIKit

@MainActor
struct CarPlayBrowseHandlers {
  var openChat: (AmbleCarPlaySnapshot.Chat) -> Void = { _ in }
  var newCall: () -> Void = {}
  var selectBot: (String) -> Void = { _ in }
  var callBot: (String) -> Void = { _ in }
  var openJob: (AmbleCarPlaySnapshot.Job) -> Void = { _ in }
  var runShortcut: (String) -> Void = { _ in }
  var openRoutine: (AmbleCarPlaySnapshot.Routine) -> Void = { _ in }
  var selectHost: (String) -> Void = { _ in }
  var showVoices: () -> Void = {}
}

enum CarPlayHomeTab: Int, CaseIterable, Equatable {
  case bots
  case chats
  case jobs
  case routines
  case voice

  var title: String {
    switch self {
    case .bots: return "Bots"
    case .chats: return "Chats"
    case .jobs: return "Inbox"
    case .routines: return "Routines"
    case .voice: return "Voice"
    }
  }

  var symbol: String {
    switch self {
    case .bots: return "person.2.fill"
    case .chats: return "bubble.left.and.bubble.right.fill"
    case .jobs: return "tray.fill"
    case .routines: return "clock.arrow.circlepath"
    case .voice: return "waveform.circle.fill"
    }
  }
}

/// Tells the coordinator which tab the car shows, so a tab the driver picks is never overridden
/// by one Amble was about to select.
final class CarPlayTabBarObserver: NSObject, CPTabBarTemplateDelegate {
  private let onSelect: @MainActor (CPTemplate) -> Void

  init(onSelect: @escaping @MainActor (CPTemplate) -> Void) {
    self.onSelect = onSelect
  }

  func tabBarTemplate(_ tabBarTemplate: CPTabBarTemplate, didSelect selectedTemplate: CPTemplate) {
    let onSelect = onSelect
    CarPlayMainThread.run { onSelect(selectedTemplate) }
  }
}

/// The home's tab bar and the template on each tab, which the coordinator keeps current.
@MainActor
struct CarPlayHome {
  let tabBar: CPTabBarTemplate
  let botGrid: CPGridTemplate
  /// Stands in for the grid while there is no Bot to show, to say why.
  let noBots: CPListTemplate
  var showsBotGrid = false
  let chats: CPListTemplate
  let jobs: CPListTemplate
  let routines: CPListTemplate
  let voice: CPListTemplate

  /// CarPlay opens a tab bar made root on its first tab, so with Choose a chat first on, Chats
  /// leads and Browse/End land on it without showing Talk first.
  static func order(chatsFirst: Bool) -> [CarPlayHomeTab] {
    let all: [CarPlayHomeTab] =
      chatsFirst ? [.chats, .bots, .jobs, .routines, .voice] : CarPlayHomeTab.allCases
    // A car with room for only four tabs keeps the ones that call.
    return CPTabBarTemplate.maximumTabCount < all.count ? all.filter { $0 != .routines } : all
  }

  func templates(chatsFirst: Bool) -> [CPTemplate] {
    Self.order(chatsFirst: chatsFirst).map { list(for: $0) }
  }

  func list(for tab: CarPlayHomeTab) -> CPTemplate {
    switch tab {
    case .bots: return showsBotGrid ? botGrid : noBots
    case .chats: return chats
    case .jobs: return jobs
    case .routines: return routines
    case .voice: return voice
    }
  }
}

@MainActor
enum CarPlayBrowseTemplateFactory {
  /// CarPlay's driving list limit: at most 12 rows per list template.
  static let maximumListItems = 12
  static let maximumChats = 11
  /// The most buttons a grid template shows. The Voice tab lists the other Bots.
  static let maximumGridBots = 8

  @MainActor
  static var drivingItemCap: Int {
    let systemLimit = CPListTemplate.maximumItemCount
    return systemLimit > 0 ? min(systemLimit, maximumListItems) : maximumListItems
  }

  static func homeTemplate(chatsFirst: Bool = false) -> CarPlayHome {
    func tab(_ tab: CarPlayHomeTab) -> CPListTemplate {
      let list = CPListTemplate(title: tab.title, sections: [])
      list.tabTitle = tab.title
      list.tabImage = tabImage(tab)
      return list
    }
    let botGrid = CPGridTemplate(title: CarPlayHomeTab.bots.title, gridButtons: [])
    botGrid.tabTitle = CarPlayHomeTab.bots.title
    botGrid.tabImage = tabImage(.bots)
    let noBots = tab(.bots)
    setBotsEmptyText(noBots, placeholder: nil)
    let chats = tab(.chats)
    let jobs = jobsTemplate(handlers: CarPlayBrowseHandlers())
    jobs.tabTitle = CarPlayHomeTab.jobs.title
    jobs.tabImage = tabImage(.jobs)
    let routines = tab(.routines)
    routines.emptyViewTitleVariants = ["No routines"]
    let voice = tab(.voice)
    // With nothing paired the Voice tab has no rows; say so, as Jobs and Chats do, instead of
    // showing a blank screen (seen in the iOS 27.2 simulator, 2026-12-22).
    setVoiceEmptyText(voice, placeholder: nil)
    let tabs = CarPlayHome.order(chatsFirst: chatsFirst).map { tab -> CPTemplate in
      switch tab {
      case .bots: return noBots
      case .chats: return chats
      case .jobs: return jobs
      case .routines: return routines
      case .voice: return voice
      }
    }
    let tabBar = CPTabBarTemplate(templates: tabs)
    return CarPlayHome(
      tabBar: tabBar, botGrid: botGrid, noBots: noBots, chats: chats, jobs: jobs,
      routines: routines, voice: voice)
  }

  /// The tab bar draws and tints its own icons, so it takes the plain symbol.
  private static func tabImage(_ tab: CarPlayHomeTab) -> UIImage? {
    UIImage(systemName: tab.symbol)
  }

  static func setBotsEmptyText(_ list: CPListTemplate, placeholder: String?) {
    list.emptyViewTitleVariants = [placeholder ?? "No Bots"]
    list.emptyViewSubtitleVariants = []
  }

  /// One button a Bot, with its Pet picture. A tap calls it.
  static func botButtons(
    bots: [AmbleCarPlaySnapshot.Bot],
    selectedBotId: String?,
    handlers: CarPlayBrowseHandlers
  ) -> [CPGridButton] {
    visibleIndices(bots, cap: maximumGridBots) { $0.id == selectedBotId }.map { index in
      let bot = bots[index]
      // A grid button has only a title, so the state joins the name where it fits.
      return CPGridButton(
        titleVariants: bot.state.map { ["\(bot.name) · \($0)", bot.name] } ?? [bot.name],
        image: botPicture(bot) ?? symbolImage("person.crop.circle.fill")
      ) { _ in
        CarPlayMainThread.run { handlers.callBot(bot.id) }
      }
    }
  }

  static func setVoiceEmptyText(_ voice: CPListTemplate, placeholder: String?) {
    voice.emptyViewTitleVariants = [placeholder ?? "No computers or Bots"]
    voice.emptyViewSubtitleVariants = []
  }

  private static func newVoiceCallItem(handlers: CarPlayBrowseHandlers) -> CPListItem {
    let item = CPListItem(
      text: "New voice call",
      detailText: nil,
      image: symbolImage("plus.bubble.fill")
    )
    item.handler = { _, completion in
      CarPlayMainThread.run {
        handlers.newCall()
        completion()
      }
    }
    return item
  }

  /// The car screen's appearance at connect. Icons start in its colours.
  static var carStyle: UIUserInterfaceStyle = .unspecified

  /// A list icon that reads on the car's light and dark screens. CarPlay draws a plain SF Symbol
  /// black whatever its appearance, so the symbol is drawn black and white as bitmaps and both
  /// go in one image asset, which lets the car swap them when its appearance changes.
  static func symbolImage(_ name: String) -> UIImage {
    let light = UITraitCollection(userInterfaceStyle: .light)
    let dark = UITraitCollection(userInterfaceStyle: .dark)
    let asset = symbolAssets[name] ?? {
      let configuration = UIImage.SymbolConfiguration(pointSize: 44)
      let symbol = UIImage(systemName: name, withConfiguration: configuration)
        ?? UIImage(systemName: "circle.fill", withConfiguration: configuration) ?? UIImage()
      let asset = UIImageAsset()
      asset.register(drawn(symbol, color: .black), with: light)
      asset.register(drawn(symbol, color: .white), with: dark)
      symbolAssets[name] = asset
      return asset
    }()
    return asset.image(with: carStyle == .light ? light : dark)
  }

  private static var symbolAssets: [String: UIImageAsset] = [:]

  private static func drawn(_ symbol: UIImage, color: UIColor) -> UIImage {
    let format = UIGraphicsImageRendererFormat()
    format.scale = 3
    let tinted = symbol.withTintColor(color, renderingMode: .alwaysOriginal)
    return UIGraphicsImageRenderer(size: symbol.size, format: format)
      .image { _ in tinted.draw(in: CGRect(origin: .zero, size: symbol.size)) }
      .withRenderingMode(.alwaysOriginal)
  }

  /// New voice call, then pinned and recent chats. `placeholder` stands in for the chats while
  /// none are listed because the phone is still loading, signed out or offline. `attachedChatID`
  /// is the chat Listen talks in, which the list marks like what is playing.
  ///
  /// The car discards rows past its limit, counted across sections, so the rows are handed out
  /// here: New voice call, Continue, pinned chats, shortcuts, then recent chats.
  static func chatSections(
    chats: AmbleCarPlaySnapshot,
    placeholder: String?,
    attachedChatID: String?,
    handlers: CarPlayBrowseHandlers
  ) -> [CPListSection] {
    var top = [newVoiceCallItem(handlers: handlers)]
    if let chat = (chats.pinnedChats + chats.recentChats).first(where: { $0.id == attachedChatID }) {
      top.append(
        row(
          chat.title, detail: "Continue",
          image: botPicture(for: chat.botId, in: chats.bots) ?? symbolImage("bubble.left.fill")
        ) { handlers.openChat(chat) })
    }
    var room = max(0, drivingItemCap - top.count)
    func take<Row>(_ rows: [Row]) -> [Row] {
      let taken = Array(rows.prefix(room))
      room -= taken.count
      return taken
    }
    let pinned = take(chats.pinnedChats)
    let shortcuts = take(chats.shortcuts ?? [])
    let recent = take(chats.recentChats)
    var sections = [CPListSection(items: Array(top.prefix(drivingItemCap)))]
    if !shortcuts.isEmpty {
      sections.append(
        CPListSection(
          items: shortcuts.map { shortcut in
            row(shortcut.title, detail: nil, image: symbolImage("bolt.fill")) {
              handlers.runShortcut(shortcut.id)
            }
          },
          header: "Shortcuts",
          sectionIndexTitle: nil
        ))
    }
    if !pinned.isEmpty {
      sections.append(
        CPListSection(
          items: chatItems(pinned, bots: chats.bots, attachedChatID: attachedChatID, handlers: handlers),
          header: "Pinned",
          sectionIndexTitle: nil
        ))
    }
    if !recent.isEmpty {
      sections.append(
        CPListSection(
          items: chatItems(recent, bots: chats.bots, attachedChatID: attachedChatID, handlers: handlers),
          header: "Recent",
          sectionIndexTitle: nil
        ))
    }
    if let placeholder, chats.pinnedChats.isEmpty, chats.recentChats.isEmpty, room > 0 {
      let waiting = CPListItem(text: placeholder, detailText: nil)
      waiting.isEnabled = false
      sections.append(CPListSection(items: [waiting]))
    }
    return sections
  }

  /// A Bot's Pet picture for a list row, or nil so the row keeps its symbol.
  static func botPicture(for botId: String, in bots: [AmbleCarPlaySnapshot.Bot]) -> UIImage? {
    guard let bot = bots.first(where: { $0.id == botId }) else { return nil }
    return botPicture(bot)
  }

  static func botPicture(_ bot: AmbleCarPlaySnapshot.Bot) -> UIImage? {
    bot.picture
      .flatMap { URL(string: $0) }
      .flatMap { CarPlayVoicePicture.at($0) }
      .flatMap(CarPlayVoiceArtwork.listPicture)
  }

  private static func chatItems(
    _ rows: [AmbleCarPlaySnapshot.Chat],
    bots: [AmbleCarPlaySnapshot.Bot],
    attachedChatID: String?,
    handlers: CarPlayBrowseHandlers
  ) -> [CPListItem] {
    rows.map { row in
      let item = CPListItem(
        text: row.title,
        detailText: row.detail?.isEmpty == false ? row.detail : nil,
        image: botPicture(for: row.botId, in: bots) ?? symbolImage("bubble.left.fill")
      )
      if row.id == attachedChatID {
        item.isPlaying = true
        item.playingIndicatorLocation = .trailing
      }
      item.handler = { _, completion in
        CarPlayMainThread.run {
          handlers.openChat(row)
          completion()
        }
      }
      return item
    }
  }

  private static func row(
    _ title: String, detail: String?, image: UIImage, action: @escaping @MainActor () -> Void
  ) -> CPListItem {
    let item = CPListItem(text: title, detailText: detail, image: image)
    item.handler = { _, completion in
      CarPlayMainThread.run {
        action()
        completion()
      }
    }
    return item
  }

  /// Agents that wait for the person, then those working, then idle ones.
  static func jobSections(
    jobs: [AmbleCarPlaySnapshot.Job], handlers: CarPlayBrowseHandlers
  ) -> [CPListSection] {
    let items = jobs.prefix(drivingItemCap).map { job in
      let quiet = job.idle == true ? "bubble.left.fill" : "clock.fill"
      return row(
        job.title, detail: job.detail,
        image: symbolImage(job.needsYou ? "exclamationmark.circle.fill" : quiet)
      ) { handlers.openJob(job) }
    }
    return items.isEmpty ? [] : [CPListSection(items: items)]
  }

  /// Bots' schedules, soonest first. A tap asks before it runs one.
  static func routineSections(
    routines: [AmbleCarPlaySnapshot.Routine], handlers: CarPlayBrowseHandlers
  ) -> [CPListSection] {
    let items = routines.prefix(drivingItemCap).map { routine in
      row(routine.title, detail: routine.detail, image: symbolImage("clock.arrow.circlepath")) {
        handlers.openRoutine(routine)
      }
    }
    return items.isEmpty ? [] : [CPListSection(items: items)]
  }

  /// What an agent asks, all of it, then its safe answers and a way to talk to it. It is a pushed
  /// list: a CarPlay alert shows at most three buttons, and presenting an action sheet crashed
  /// CarPlay's own UI process in the iOS 27.2 simulator (2026-12-31).
  static func promptList(
    job: AmbleCarPlaySnapshot.Job,
    answer: @escaping @MainActor (AmbleCarPlaySnapshot.Choice) -> Void,
    talk: @escaping @MainActor () -> Void
  ) -> CPListTemplate {
    let lines = wrapped(job.message ?? "This can't be answered here.", width: 55)
    var message = stride(from: 0, to: lines.count, by: 2).map { index in
      let item = CPListItem(
        text: lines[index], detailText: index + 1 < lines.count ? lines[index + 1] : nil)
      // Enabled so it reads at full strength; a tap does nothing.
      item.handler = { _, completion in completion() }
      return item
    }
    // With a car limit too small for all of it, only refusing and talking stay: an answer is
    // never offered beside a request that is cut off.
    var choices = job.choices ?? []
    if message.count + choices.count + 1 > drivingItemCap {
      choices = choices.filter { $0.destructive }
      message = Array(message.prefix(max(0, drivingItemCap - choices.count - 1)))
    }
    var actions = choices.map { choice in
      row(
        choice.label, detail: nil,
        image: symbolImage(choice.destructive ? "xmark.circle.fill" : "checkmark.circle.fill")
      ) { answer(choice) }
    }
    actions.append(row("Talk to it", detail: nil, image: symbolImage("mic.fill"), action: talk))
    return CPListTemplate(
      title: job.title,
      sections: [CPListSection(items: message), CPListSection(items: actions)])
  }

  /// Words filled into lines no longer than `width`, so a request is never cut off in a row.
  private static func wrapped(_ text: String, width: Int) -> [String] {
    var lines: [String] = []
    var line = ""
    for word in text.split(whereSeparator: \.isWhitespace) {
      var rest = Substring(word)
      if !line.isEmpty, line.count + 1 + rest.count > width {
        lines.append(line)
        line = ""
      }
      while rest.count > width {
        lines.append(String(rest.prefix(width)))
        rest = rest.dropFirst(width)
      }
      line += line.isEmpty ? String(rest) : " " + String(rest)
    }
    if !line.isEmpty { lines.append(line) }
    return lines
  }

  static func jobsTemplate(handlers: CarPlayBrowseHandlers) -> CPListTemplate {
    let template = CPListTemplate(title: "Inbox", sections: [])
    template.emptyViewTitleVariants = ["Nothing waiting"]
    template.emptyViewSubtitleVariants = ["Your agents show here."]
    return template
  }

  static func voiceList(
    botName: String,
    picker: AmbleCarPlaySnapshot.VoicePicker,
    select: @escaping @MainActor (String) -> Void
  ) -> CPListTemplate {
    let list = CPListTemplate(title: "Voice for \(botName)", sections: [])
    let cap = drivingItemCap
    let needsPages = cap > 1 && picker.choices.count > cap
    let pageSize = needsPages ? cap - 1 : cap

    @MainActor
    func showPage(_ page: Int, on list: CPListTemplate) {
      let start = page * pageSize
      var items = picker.choices.dropFirst(start).prefix(pageSize).map { choice in
        optionItem(
          title: choice.label, detail: nil, symbol: "waveform",
          isSelected: choice.id == picker.selectedVoiceId
        ) { select(choice.id) }
      }
      if needsPages {
        let more = start + pageSize < picker.choices.count
        items.append(
          row(more ? "More voices" : "First voices", detail: nil,
            image: symbolImage("chevron.right")) { [weak list] in
            if let list { showPage(more ? page + 1 : 0, on: list) }
          }
        )
      }
      list.updateSections([CPListSection(items: items)])
    }

    let selected = picker.choices.firstIndex { $0.id == picker.selectedVoiceId } ?? 0
    showPage(needsPages ? selected / pageSize : 0, on: list)
    return list
  }

  /// The Voice tab: speaking voice, computers, then Bots, capped so total items stay within CarPlay's driving
  /// limit while keeping the currently selected row visible.
  static func voiceSections(
    hosts: [AmbleCarPlaySnapshot.Host],
    bots: [AmbleCarPlaySnapshot.Bot],
    selectedHostId: String?,
    selectedBotId: String?,
    botsPlaceholder: String? = nil,
    voicePicker: AmbleCarPlaySnapshot.VoicePicker? = nil,
    handlers: CarPlayBrowseHandlers,
    limit: Int? = nil
  ) -> [CPListSection] {
    let cap = max(0, limit ?? drivingItemCap)
    guard cap > 0 else { return [] }
    var sections: [CPListSection] = []
    if let voicePicker, let bot = bots.first(where: { $0.id == voicePicker.botId }) {
      let current = voicePicker.choices.first { $0.id == voicePicker.selectedVoiceId }
      let item = row(
        "Speaking voice", detail: current.map { "\(bot.name) · \($0.label)" } ?? bot.name,
        image: symbolImage("waveform"), action: handlers.showVoices)
      sections.append(CPListSection(items: [item]))
    }
    let budget = cap - sections.count
    guard budget > 0 else { return sections }
    let hostBudget = hosts.isEmpty
      ? 0
      : min(hosts.count, max(1, min(6, budget - (bots.isEmpty ? 0 : 1))))
    let visibleHosts = visibleIndices(hosts, cap: hostBudget) { $0.id == selectedHostId }
    let botBudget = max(0, budget - visibleHosts.count)
    let visibleBots = visibleIndices(bots, cap: botBudget) { $0.id == selectedBotId }
    if !visibleHosts.isEmpty {
      sections.append(
        CPListSection(
          items: visibleHosts.map { index in
            let host = hosts[index]
            return optionItem(
              title: host.name,
              detail: host.online ? "Online" : "Offline",
              symbol: "desktopcomputer",
              isSelected: host.id == selectedHostId
            ) { handlers.selectHost(host.id) }
          },
          header: "Computers",
          sectionIndexTitle: nil
        ))
    }
    if !visibleBots.isEmpty {
      sections.append(
        CPListSection(
          items: visibleBots.map { index in
            let bot = bots[index]
            return optionItem(
              title: bot.name,
              detail: bot.detail ?? bot.hostName,
              symbol: "person.crop.circle.fill",
              picture: botPicture(bot),
              isSelected: bot.id == selectedBotId
            ) { handlers.selectBot(bot.id) }
          },
          header: "Bots",
          sectionIndexTitle: nil
        ))
    } else if !visibleHosts.isEmpty, visibleHosts.count < budget, let botsPlaceholder {
      let waiting = CPListItem(text: botsPlaceholder, detailText: nil)
      waiting.isEnabled = false
      sections.append(
        CPListSection(items: [waiting], header: "Bots", sectionIndexTitle: nil))
    }
    return sections
  }

  private static func visibleIndices<Row>(
    _ rows: [Row], cap: Int, isSelected: (Row) -> Bool
  ) -> [Int] {
    guard cap > 0 else { return [] }
    if rows.count <= cap { return Array(rows.indices) }
    var chosen = Array(0..<cap)
    if let selected = rows.firstIndex(where: isSelected), !chosen.contains(selected) {
      chosen[cap - 1] = selected
    }
    return chosen.sorted()
  }

  private static func optionItem(
    title: String,
    detail: String?,
    symbol: String,
    picture: UIImage? = nil,
    isSelected: Bool,
    select: @escaping () -> Void
  ) -> CPListItem {
    let item = CPListItem(
      text: title,
      detailText: detail,
      image: picture ?? symbolImage(symbol),
      accessoryImage: isSelected ? symbolImage("checkmark") : nil,
      accessoryType: .none
    )
    item.handler = { _, completion in
      CarPlayMainThread.run {
        select()
        completion()
      }
    }
    return item
  }
}
