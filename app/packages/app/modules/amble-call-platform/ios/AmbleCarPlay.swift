// Amble in the car: the full CarPlay voice and browse surfaces, adapted from Hermes Conduit
// (Conduit/CarPlay/CarPlayVoiceCoordinator.swift, CarPlayVoiceSceneDelegate.swift and
// CarPlayBrowseTemplates.swift). Portions Copyright (c) 2026 kaishi00 (MIT).
// See legal/third-party-notices.txt.
//
// Built only into a build that declares the CarPlay voice-conversation entitlement. The car
// screen is a state/control surface over Amble's own voice runtime: the phone publishes rows
// and voice state in a snapshot and applies every tap through the same access, consent, host
// and voice checks as the phone. What an agent asks is answered only as the phone's rules allow.

import CarPlay
import UIKit

enum AmblePhoneScenePresence {
  @MainActor
  static var isInForeground: Bool {
    UIApplication.shared.connectedScenes.contains { scene in
      guard scene.session.role == .windowApplication else { return false }
      switch scene.activationState {
      case .foregroundActive, .foregroundInactive: return true
      case .background, .unattached: return false
      @unknown default: return false
      }
    }
  }
}

final class AmbleCarPlay {
  /// The request the sheet on screen asks about.
  private var promptedRequestId: String?
  private var prompt: CPListTemplate?
  private weak var voiceList: CPListTemplate?

  private struct PresentedTemplate {
    let template: CPVoiceControlTemplate
    let controls: CarPlayVoiceControls
    let shownState: CarPlayVoiceState
  }

  private let enabled: Bool
  private let preferences: AmbleCarPlayPreferences
  private var interfaceController: CPInterfaceController?
  private var snapshot: AmbleCarPlaySnapshot = .empty
  private var home: CarPlayHome?
  private var template: CPVoiceControlTemplate?
  private var controls = CarPlayVoiceControls.initial
  private var templateControls = CarPlayVoiceControls.initial
  private var lastActivatedState: CarPlayVoiceState?
  private var pendingPresentationState: CarPlayVoiceState?
  private var isTemplatePresented = false
  private var isBrowsing = false
  private var selectedTab: CarPlayHomeTab?
  private var pendingTabReselect: CarPlayHomeTab?
  private var tabBarObserver: CarPlayTabBarObserver?
  private var connectionGeneration: UInt64 = 0
  private var didTemplateInstallFail = false
  private var reselectTask: Task<Void, Never>?
  private let earcons = CarPlayEarconPlayer()

  var onEvent: ((String, [String: Any]) -> Void)?
  /// Ends the system call in CallKit too, when the car asks.
  var onEndCall: (() -> Void)?
  var onConnectedChanged: ((Bool) -> Void)?

  init(enabled: Bool, preferences: AmbleCarPlayPreferences = .shared) {
    self.enabled = enabled
    self.preferences = preferences
  }

  var isConnected: Bool { interfaceController != nil }

  // MARK: - Lifecycle

  @MainActor
  func connect(_ controller: CPInterfaceController) {
    guard enabled else { return }
    connectionGeneration &+= 1
    interfaceController = controller
    CarPlayBrowseTemplateFactory.carStyle = controller.carTraitCollection.userInterfaceStyle
    lastActivatedState = nil
    pendingPresentationState = nil
    isTemplatePresented = false
    isBrowsing = false
    selectedTab = nil
    pendingTabReselect = nil
    didTemplateInstallFail = false
    template = nil
    home = nil
    controls = controlsFromSnapshot()
    templateControls = controls
    installHome()
    refreshHomeLists()
    // The car opens on the Bots; the voice screen is first only when a call is already on.
    let state = stateFromSnapshot()
    if state == .ready || state == .error, snapshot.voice.starting != true, snapshot.voice.active != true {
      showHomeInsteadOfVoiceScreen()
    } else {
      installVoiceTemplate(presenting: state, replacing: nil)
    }
    onConnectedChanged?(true)
    onEvent?("onCarPlayState", ["connected": true])
  }

  @MainActor
  func disconnect() {
    guard enabled else { return }
    connectionGeneration &+= 1
    reselectTask?.cancel()
    reselectTask = nil
    interfaceController = nil
    template = nil
    home = nil
    promptedRequestId = nil
    prompt = nil
    voiceList = nil
    selectedTab = nil
    pendingTabReselect = nil
    tabBarObserver = nil
    lastActivatedState = nil
    pendingPresentationState = nil
    isTemplatePresented = false
    isBrowsing = false
    didTemplateInstallFail = false
    CarPlayVoiceArtwork.clearCache()
    onConnectedChanged?(false)
    onEvent?(
      "onCarPlayState",
      ["connected": false, "phoneInForeground": AmblePhoneScenePresence.isInForeground])
  }

  @MainActor
  func handleSceneWillEnterForeground() {
    guard enabled, isConnected else { return }
    syncFromSnapshot()
  }

  /// Applies the rows and voice state published by the phone.
  @MainActor
  func update(snapshotJson: String) {
    guard enabled else { return }
    guard let decoded = AmbleCarPlaySnapshot.decode(snapshotJson) else { return }
    snapshot = CarPlayBallPicture.filling(decoded)
    guard isConnected else { return }
    syncFromSnapshot()
  }

  @MainActor
  func preferencesDidChange() {
    guard enabled, isConnected, let home else { return }
    home.tabBar.updateTemplates(home.templates(chatsFirst: preferences.choosesChatFirst))
  }

  // MARK: - Snapshot to templates

  private func stateFromSnapshot() -> CarPlayVoiceState {
    CarPlayVoiceState(rawValue: snapshot.voice.state) ?? .ready
  }

  private func controlsFromSnapshot() -> CarPlayVoiceControls {
    CarPlayVoiceControls(
      isMicrophoneMuted: snapshot.voice.muted,
      canStopReply: snapshot.voice.canStopReply,
      chatTitle: snapshot.voice.chatTitle,
      isCallActive: snapshot.voice.active == true,
      activeBotName: snapshot.voice.activeBotName,
      isStartingCall: snapshot.voice.starting == true,
      errorTitleVariants: snapshot.voice.errorTitleVariants ?? [],
      picture: CarPlayVoicePicture.at(snapshot.voice.activePicture.flatMap { URL(string: $0) })
    )
  }

  @MainActor
  private func syncFromSnapshot() {
    guard isConnected else { return }
    controls = controlsFromSnapshot()
    refreshHomeLists()
    // Answered on the phone or gone: the list must not outlive what it asks about.
    if let asked = promptedRequestId,
      snapshot.jobs?.contains(where: { ($0.requestId ?? $0.id) == asked }) != true
    {
      closePrompt()
    }
    let target = stateFromSnapshot()
    // A call the phone is still placing needs the voice screen too: recording is only allowed
    // while it is up.
    if isBrowsing, target == .listening || target == .responding || snapshot.voice.starting == true {
      returnToVoiceScreen(presenting: target)
      return
    }
    if template != nil, isTemplatePresented, !isBrowsing, templateControls != controls {
      reinstallVoiceTemplate()
    }
    forward(target)
  }

  @MainActor
  private func refreshHomeLists() {
    guard let home else { return }
    let handlers = makeBrowseHandlers()
    refreshBotsTab(handlers: handlers)
    home.jobs.updateSections(
      CarPlayBrowseTemplateFactory.jobSections(jobs: snapshot.jobs ?? [], handlers: handlers))
    home.routines.updateSections(
      CarPlayBrowseTemplateFactory.routineSections(
        routines: snapshot.routines ?? [], handlers: handlers))
    let needsYou = snapshot.jobs?.contains { $0.needsYou } == true
    if home.jobs.showsTabBadge != needsYou {
      home.jobs.showsTabBadge = needsYou
      home.tabBar.updateTemplates(self.home?.templates(chatsFirst: preferences.choosesChatFirst) ?? [])
    }
    home.chats.updateSections(
      CarPlayBrowseTemplateFactory.chatSections(
        chats: snapshot,
        placeholder: snapshot.placeholder,
        attachedChatID: snapshot.activeChatId,
        handlers: handlers
      ))
    // With no computer to list, the tab's empty view names why (loading, signed out, access).
    CarPlayBrowseTemplateFactory.setVoiceEmptyText(home.voice, placeholder: snapshot.placeholder)
    home.voice.updateSections(
      CarPlayBrowseTemplateFactory.voiceSections(
        hosts: snapshot.hosts,
        bots: snapshot.bots,
        selectedHostId: snapshot.selectedHostId,
        selectedBotId: snapshot.selectedBotId,
        botsPlaceholder: snapshot.botsPlaceholder,
        voicePicker: snapshot.voicePicker,
        handlers: handlers
      ))
  }

  @MainActor
  private func refreshBotsTab(handlers: CarPlayBrowseHandlers) {
    guard var home else { return }
    home.botGrid.updateGridButtons(
      CarPlayBrowseTemplateFactory.botButtons(
        bots: snapshot.bots, selectedBotId: snapshot.selectedBotId, handlers: handlers))
    CarPlayBrowseTemplateFactory.setBotsEmptyText(
      home.noBots, placeholder: snapshot.botsPlaceholder ?? snapshot.placeholder)
    guard home.showsBotGrid == snapshot.bots.isEmpty else { return }
    home.showsBotGrid = !snapshot.bots.isEmpty
    self.home = home
    home.tabBar.updateTemplates(home.templates(chatsFirst: preferences.choosesChatFirst))
  }

  @MainActor
  private func installHome() {
    guard interfaceController != nil else { return }
    let home = CarPlayBrowseTemplateFactory.homeTemplate(chatsFirst: preferences.choosesChatFirst)
    self.home = home
    selectedTab = nil
    let observer = CarPlayTabBarObserver { [weak self] selected in
      self?.driverSelected(selected)
    }
    tabBarObserver = observer
    home.tabBar.delegate = observer
  }

  private var firstHomeTab: CarPlayHomeTab {
    preferences.choosesChatFirst ? .chats : .bots
  }

  @MainActor
  private func driverSelected(_ selected: CPTemplate) {
    guard let home,
      let tab = CarPlayHomeTab.allCases.first(where: { home.list(for: $0) === selected })
    else { return }
    if pendingTabReselect != nil, tab == firstHomeTab { return }
    pendingTabReselect = nil
    selectedTab = tab
  }

  // MARK: - Voice template

  @MainActor
  private func installVoiceTemplate(
    presenting initialState: CarPlayVoiceState,
    replacing previous: PresentedTemplate?
  ) {
    guard let interfaceController else { return }
    let generation = connectionGeneration
    let builtControls = controls
    let newTemplate = CarPlayVoiceTemplateFactory.makeTemplate(
      controls: builtControls,
      presenting: initialState,
      scale: interfaceController.carTraitCollection.displayScale,
      handlers: makeVoiceHandlers()
    )
    template = newTemplate
    templateControls = builtControls
    isTemplatePresented = false
    didTemplateInstallFail = false
    interfaceController.setRootTemplate(newTemplate, animated: false) { [weak self] success, error in
      Task { @MainActor [weak self] in
        self?.voiceTemplatePresented(
          newTemplate,
          success: success,
          error: error,
          controller: interfaceController,
          generation: generation,
          builtControls: builtControls,
          initialState: initialState,
          previous: previous
        )
      }
    }
  }

  @MainActor
  private func voiceTemplatePresented(
    _ newTemplate: CPVoiceControlTemplate,
    success: Bool,
    error: (any Error)?,
    controller: CPInterfaceController,
    generation: UInt64,
    builtControls: CarPlayVoiceControls,
    initialState: CarPlayVoiceState,
    previous: PresentedTemplate?
  ) {
    let isReplacement = previous != nil
    guard isCurrent(generation), interfaceController === controller,
      template === newTemplate
    else { return }
    guard success, error == nil else {
      if let previous {
        restore(previous)
        return
      }
      didTemplateInstallFail = true
      showHomeInsteadOfVoiceScreen()
      return
    }
    isTemplatePresented = true
    let pending = pendingPresentationState ?? initialState
    pendingPresentationState = nil
    lastActivatedState = pending
    if isBrowsing {
      putVoiceScreenAway()
      return
    }
    if controls != builtControls {
      reinstallVoiceTemplate()
      return
    }
    if pending != initialState || isReplacement {
      newTemplate.activateVoiceControlState(withIdentifier: pending.identifier)
    }
  }

  @MainActor
  private func reinstallVoiceTemplate() {
    let shown = shownState ?? stateFromSnapshot()
    let previous = template.map {
      PresentedTemplate(template: $0, controls: templateControls, shownState: shown)
    }
    pendingPresentationState = shown
    lastActivatedState = nil
    installVoiceTemplate(presenting: shown, replacing: previous)
  }

  @MainActor
  private func restore(_ previous: PresentedTemplate) {
    template = previous.template
    templateControls = previous.controls
    isTemplatePresented = true
    lastActivatedState = previous.shownState
    pendingPresentationState = nil
    interfaceController?.setRootTemplate(previous.template, animated: false, completion: nil)
    if isBrowsing { putVoiceScreenAway() }
  }

  @MainActor
  private func showHomeInsteadOfVoiceScreen() {
    guard let home, let interfaceController, !isBrowsing else { return }
    isBrowsing = true
    selectedTab = firstHomeTab
    let generation = connectionGeneration
    interfaceController.setRootTemplate(home.tabBar, animated: false) { [weak self] success, error in
      Task { @MainActor [weak self] in
        guard let self, self.isCurrent(generation) else { return }
        guard success, error == nil else {
          // A home the car refuses must not leave it blank. Not after a refused voice screen,
          // so two failing installs never loop.
          if !self.didTemplateInstallFail { self.returnToVoiceScreen() }
          return
        }
        self.homeShown(generation: generation, success: true, error: nil)
      }
    }
  }

  private var shownState: CarPlayVoiceState? {
    isTemplatePresented ? lastActivatedState : pendingPresentationState
  }

  @MainActor
  private func forward(_ target: CarPlayVoiceState, playsEarcon: Bool = true) {
    guard isConnected, template != nil else { return }
    if !isTemplatePresented {
      let retained = pendingPresentationState
      pendingPresentationState = target
      if isBrowsing {
        if playsEarcon, retained != target { playEarcon(from: retained, to: target) }
        if target == .listening || target == .responding { returnToVoiceScreen(presenting: target) }
      }
      return
    }
    if isBrowsing {
      if playsEarcon { playEarcon(from: shownState, to: target) }
      pendingPresentationState = target
      if target == .listening || target == .responding { returnToVoiceScreen(presenting: target) }
      return
    }
    guard let activated = CarPlayVoiceStateActivation.activationTarget(
      lastActivated: lastActivatedState, newState: target
    ) else { return }
    let previous = lastActivatedState
    lastActivatedState = activated
    template?.activateVoiceControlState(withIdentifier: activated.identifier)
    if playsEarcon { playEarcon(from: previous, to: activated) }
  }

  @MainActor
  private func playEarcon(from previous: CarPlayVoiceState?, to state: CarPlayVoiceState) {
    guard preferences.playsSounds,
      let earcon = CarPlayEarcon.forTransition(from: previous, to: state)
    else { return }
    earcons.play(earcon)
  }

  // MARK: - Handlers

  @MainActor
  private func makeVoiceHandlers() -> CarPlayVoiceActionHandlers {
    let generation = connectionGeneration
    // CarPlay delivers button taps on the main thread.
    func fenced(_ action: @escaping @MainActor (AmbleCarPlay) -> Void) -> () -> Void {
      { [weak self] in
        MainActor.assumeIsolated {
          guard let self, self.isCurrent(generation) else { return }
          action(self)
        }
      }
    }
    return CarPlayVoiceActionHandlers(
      startListening: fenced { $0.listenTapped() },
      showHome: fenced { $0.showHome() },
      toggleMicrophone: fenced { $0.sendAction(["type": "toggleMicrophone"]) },
      endConversation: fenced { $0.endTapped() },
      stopReply: fenced { $0.sendAction(["type": "stopReply"]) }
    )
  }

  @MainActor
  private func makeBrowseHandlers() -> CarPlayBrowseHandlers {
    let generation = connectionGeneration
    return CarPlayBrowseHandlers(
      openChat: { [weak self] chat in
        MainActor.assumeIsolated {
          guard let self, self.isCurrent(generation) else { return }
          self.openChat(chat)
        }
      },
      newCall: { [weak self] in
        MainActor.assumeIsolated {
          guard let self, self.isCurrent(generation) else { return }
          self.newCall()
        }
      },
      selectBot: { [weak self] botId in
        guard let self, self.isCurrent(generation) else { return }
        self.sendAction(["type": "selectBot", "botId": botId])
      },
      callBot: { [weak self] botId in
        MainActor.assumeIsolated {
          guard let self, self.isCurrent(generation) else { return }
          self.newCall(botId: botId)
        }
      },
      openJob: { [weak self] job in
        MainActor.assumeIsolated {
          guard let self, self.isCurrent(generation) else { return }
          self.openJob(job)
        }
      },
      runShortcut: { [weak self] shortcutId in
        MainActor.assumeIsolated {
          guard let self, self.isCurrent(generation) else { return }
          self.startCall(["type": "shortcut", "shortcutId": shortcutId])
        }
      },
      openRoutine: { [weak self] routine in
        MainActor.assumeIsolated {
          guard let self, self.isCurrent(generation) else { return }
          self.confirmRoutine(routine)
        }
      },
      selectHost: { [weak self] hostId in
        guard let self, self.isCurrent(generation) else { return }
        self.sendAction(["type": "selectHost", "hostId": hostId])
      },
      showVoices: { [weak self] in
        guard let self, self.isCurrent(generation) else { return }
        self.openVoiceList()
      }
    )
  }

  @MainActor
  private func listenTapped() {
    guard isConnected else { return }
    pendingPresentationState = .processing
    forward(.processing)
    sendAction(["type": "listen"])
  }

  @MainActor
  private func newCall(botId: String? = nil) {
    var action: [String: Any] = ["type": "newCall"]
    action["botId"] = botId
    startCall(action)
  }

  @MainActor
  private func openChat(_ chat: AmbleCarPlaySnapshot.Chat) {
    startCall(["type": "openChat", "chatId": chat.id])
  }

  @MainActor
  private func openVoiceList() {
    guard isBrowsing, let interfaceController, interfaceController.templates.count < 3,
      let picker = snapshot.voicePicker,
      let bot = snapshot.bots.first(where: { $0.id == picker.botId })
    else { return }
    if let voiceList, interfaceController.topTemplate === voiceList { return }
    let generation = connectionGeneration
    let list = CarPlayBrowseTemplateFactory.voiceList(botName: bot.name, picker: picker) {
      [weak self] voiceId in
      guard let self, self.isCurrent(generation), let shown = self.voiceList,
        self.interfaceController?.topTemplate === shown
      else { return }
      self.voiceList = nil
      self.interfaceController?.popTemplate(animated: true, completion: nil)
      guard self.snapshot.voicePicker == picker else { return }
      self.sendAction(["type": "selectVoice", "botId": bot.id, "voiceId": voiceId])
    }
    voiceList = list
    interfaceController.pushTemplate(list, animated: true, completion: nil)
  }

  /// Run now is one tap away from a list, so the car asks first.
  @MainActor
  private func confirmRoutine(_ routine: AmbleCarPlaySnapshot.Routine) {
    let generation = connectionGeneration
    presentAlert(
      titles: ["Run \(routine.title) now?", "Run now?"],
      actions: [
        CPAlertAction(title: "Run now", style: .default) { [weak self] _ in
          Task { @MainActor [weak self] in
            guard let self, self.isCurrent(generation) else { return }
            self.dismissAlert {
              self.sendAction([
                "type": "runRoutine", "botId": routine.botId, "routineId": routine.id,
              ])
            }
          }
        },
        CPAlertAction(title: "Cancel", style: .cancel) { [weak self] _ in
          Task { @MainActor [weak self] in self?.dismissAlert() }
        },
      ])
  }

  /// What came of an action that has no screen of its own.
  @MainActor
  func showNotice(_ message: String) {
    guard enabled, isConnected, isBrowsing else { return }
    presentAlert(
      titles: [message],
      actions: [
        CPAlertAction(title: "OK", style: .default) { [weak self] _ in
          Task { @MainActor [weak self] in self?.dismissAlert() }
        }
      ])
  }

  /// CarPlay shows one presented template at a time; a second one is refused, so it is dropped.
  @MainActor
  private func presentAlert(titles: [String], actions: [CPAlertAction]) {
    guard let interfaceController, interfaceController.presentedTemplate == nil else { return }
    interfaceController.presentTemplate(
      CPAlertTemplate(titleVariants: titles, actions: actions), animated: true, completion: nil)
  }

  @MainActor
  private func dismissAlert(then: (@MainActor () -> Void)? = nil) {
    guard let interfaceController, interfaceController.presentedTemplate is CPAlertTemplate else {
      then?()
      return
    }
    interfaceController.dismissTemplate(animated: true) { _, _ in
      Task { @MainActor in then?() }
    }
  }

  /// A working or idle agent is called; one that waits for an answer shows what it asks first.
  @MainActor
  private func openJob(_ job: AmbleCarPlaySnapshot.Job) {
    guard isConnected, let interfaceController else { return }
    guard job.needsYou else {
      startCall(["type": "talk", "jobId": job.id])
      return
    }
    let generation = connectionGeneration
    let list = CarPlayBrowseTemplateFactory.promptList(
      job: job,
      answer: { [weak self] choice in
        guard let self, self.isCurrent(generation), let requestId = job.requestId else { return }
        self.closePrompt()
        self.sendAction([
          "type": "answer", "jobId": job.id, "requestId": requestId, "choiceId": choice.id,
        ])
      },
      talk: { [weak self] in
        guard let self, self.isCurrent(generation) else { return }
        self.closePrompt {
          self.startCall(["type": "talk", "jobId": job.id])
        }
      }
    )
    prompt = list
    promptedRequestId = job.requestId ?? job.id
    interfaceController.pushTemplate(list, animated: true, completion: nil)
  }

  @MainActor
  private func closePrompt(then: (@MainActor () -> Void)? = nil) {
    promptedRequestId = nil
    let shown = prompt
    prompt = nil
    // Back may have taken it away already.
    guard let interfaceController, let shown, interfaceController.topTemplate === shown else {
      then?()
      return
    }
    interfaceController.popTemplate(animated: false) { _, _ in
      Task { @MainActor in then?() }
    }
  }

  /// Brings the voice screen up at once and asks the phone to place the call.
  @MainActor
  private func startCall(_ action: [String: Any]) {
    guard isConnected else { return }
    returnToVoiceScreen(presenting: .processing)
    pendingPresentationState = .processing
    forward(.processing)
    sendAction(action)
  }

  @MainActor
  private func endTapped() {
    guard isConnected else { return }
    onEndCall?()
    sendAction(["type": "end"])
    forward(.ready)
    showHome(tab: preferences.choosesChatFirst ? .chats : nil)
  }

  private func sendAction(_ payload: [String: Any]) {
    onEvent?("onCarPlayAction", payload)
  }

  // MARK: - Home

  @MainActor
  func showHome(tab: CarPlayHomeTab? = nil) {
    guard isConnected, let home else { return }
    if isBrowsing {
      if let tab {
        selectedTab = tab
        // Selecting a tab from the app needs iOS 17; earlier systems keep the driver's tab.
        if #available(iOS 17.0, *) { home.tabBar.select(home.list(for: tab)) }
      }
      return
    }
    if let shown = shownState, shown != .ready, shown != .error { return }
    selectedTab = tab ?? firstHomeTab
    isBrowsing = true
    putVoiceScreenAway()
  }

  @MainActor
  private func putVoiceScreenAway() {
    guard isTemplatePresented, let home, let interfaceController else { return }
    pendingPresentationState = lastActivatedState
    lastActivatedState = nil
    isTemplatePresented = false
    let generation = connectionGeneration
    interfaceController.setRootTemplate(home.tabBar, animated: false) { [weak self] success, error in
      Task { @MainActor [weak self] in
        self?.homeShown(generation: generation, success: success, error: error)
      }
    }
  }

  @MainActor
  private func homeShown(
    generation: UInt64, success: Bool, error: (any Error)?
  ) {
    guard isCurrent(generation), isBrowsing, let home else { return }
    guard success, error == nil else {
      returnToVoiceScreen(presenting: pendingPresentationState ?? stateFromSnapshot())
      return
    }
    guard let tab = selectedTab, tab != firstHomeTab else { return }
    pendingTabReselect = tab
    reselectTask?.cancel()
    reselectTask = Task { @MainActor [weak self] in
      try? await Task.sleep(nanoseconds: 600_000_000)
      guard let self, !Task.isCancelled, self.isCurrent(generation),
        self.pendingTabReselect == tab
      else { return }
      self.pendingTabReselect = nil
      guard self.isBrowsing, self.selectedTab == tab, self.home?.tabBar === home.tabBar else {
        return
      }
      if #available(iOS 17.0, *) { home.tabBar.select(home.list(for: tab)) }
    }
  }

  @MainActor
  private func returnToVoiceScreen(presenting: CarPlayVoiceState? = nil) {
    isBrowsing = false
    pendingTabReselect = nil
    reselectTask?.cancel()
    reselectTask = nil
    guard isConnected, home != nil else { return }
    controls = controlsFromSnapshot()
    let state = presenting ?? pendingPresentationState ?? stateFromSnapshot()
    pendingPresentationState = nil
    installVoiceTemplate(presenting: state, replacing: nil)
  }

  @MainActor
  func handleTemplateDidAppear(_ appeared: CPTemplate) {
    guard let template, appeared === template, isTemplatePresented else { return }
    refreshHomeLists()
  }

  @MainActor
  func handleTemplateDidDisappear(_ disappeared: CPTemplate) {
    guard isConnected, !isBrowsing, let template, disappeared === template else { return }
    guard !(interfaceController?.templates.contains { $0 === template } ?? false) else { return }
    isTemplatePresented = false
    isBrowsing = true
    lastActivatedState = nil
    pendingPresentationState = nil
    sendAction(["type": "end"])
  }

  private func isCurrent(_ generation: UInt64) -> Bool {
    generation == connectionGeneration
  }
}

/// Declared in Info.plist as `AmbleCarPlaySceneDelegate`, only in a CarPlay build. The explicit
/// Objective-C name keeps the lookup independent of the pod's module name.
@objc(AmbleCarPlaySceneDelegate)
public final class AmbleCarPlaySceneDelegate: UIResponder, CPTemplateApplicationSceneDelegate,
  CPInterfaceControllerDelegate
{
  public func templateApplicationScene(
    _ templateApplicationScene: CPTemplateApplicationScene,
    didConnect interfaceController: CPInterfaceController
  ) {
    MainActor.assumeIsolated {
      interfaceController.delegate = self
      // The car can open Amble with no phone screen, where React Native has not started and
      // nothing would ever send the car its computers, Bots and chats.
      NotificationCenter.default.post(
        name: Notification.Name("AmbleCarPlayNeedsRuntime"), object: nil)
      AmbleCallPlatform.shared.carPlay.connect(interfaceController)
    }
  }

  public func templateApplicationScene(
    _ templateApplicationScene: CPTemplateApplicationScene,
    didDisconnectInterfaceController interfaceController: CPInterfaceController
  ) {
    MainActor.assumeIsolated {
      AmbleCallPlatform.shared.carPlay.disconnect()
    }
  }

  public func sceneWillEnterForeground(_ scene: UIScene) {
    MainActor.assumeIsolated {
      AmbleCallPlatform.shared.carPlay.handleSceneWillEnterForeground()
    }
  }

  public func templateDidAppear(_ aTemplate: CPTemplate, animated: Bool) {
    MainActor.assumeIsolated {
      AmbleCallPlatform.shared.carPlay.handleTemplateDidAppear(aTemplate)
    }
  }

  public func templateDidDisappear(_ aTemplate: CPTemplate, animated: Bool) {
    MainActor.assumeIsolated {
      AmbleCallPlatform.shared.carPlay.handleTemplateDidDisappear(aTemplate)
    }
  }
}
