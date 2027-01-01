import SwiftUI
import WatchKit

@main
struct AmbleWatchApp: App {
  @WKApplicationDelegateAdaptor(WatchAppDelegate.self) private var delegate
  @StateObject private var client = WatchClient.shared
  @Environment(\.scenePhase) private var scenePhase

  init() {
    // App Intents run in the app: Siri, the Shortcuts app and watchOS 26 controls ask here.
    WatchCallRequests.handler = { source in
      DispatchQueue.main.async { WatchClient.shared.requestCall(source: source) }
    }
  }

  var body: some Scene {
    WindowGroup {
      AgentsView(client: client)
        .fullScreenCover(isPresented: Binding(
          get: { client.hasCallScreen && !client.callHidden },
          // Only the screen's own controls put a call away.
          set: { _ in }
        )) {
          CallView(client: client)
        }
        .environment(\.watchTint, watchTintColor(client.snapshot?.accent))
        .tint(watchTintColor(client.snapshot?.accent))
        .onOpenURL { url in
          // A watch face complication opens the app on a call.
          if url.scheme == "amble-watch", url.host == "talk" {
            client.requestCall(source: "complication")
          }
        }
        .task(id: scenePhase) {
          // A recording never continues once the app is not in front. Work while the app is not
          // open needs the watch's own Run in background switch.
          client.sceneChanged(sceneState)
          guard scenePhase == .active else { return }
          client.start()
          client.refresh()
          // Polling is foreground only. There is no background socket or recording.
          var waited = 0
          while !Task.isCancelled {
            // Poll faster while a sent note waits for its reply. Checked every second, so a
            // note sent just after a poll does not sit out the slow interval.
            do { try await Task.sleep(nanoseconds: 1_000_000_000) } catch { return }
            waited += 1
            guard waited >= (client.isAwaitingReply ? 3 : 30) else { continue }
            waited = 0
            client.refresh()
          }
        }
    }
  }

  private var sceneState: WatchSceneState {
    switch scenePhase {
    case .active: return .active
    case .background: return .background
    default: return .inactive
    }
  }
}

/// Says why a shown snapshot can only be read.
struct SnapshotNotice: View {
  let snapshot: WatchSnapshot
  var reachable = true

  var body: some View {
    if !reachable {
      VStack(alignment: .leading, spacing: 2) {
        Label("iPhone not connected", systemImage: "iphone.slash").font(.caption)
        Text("Showing \(Date(timeIntervalSince1970: snapshot.updatedAt / 1000), style: .time). Read only.")
          .font(.caption2).foregroundStyle(.secondary)
      }
      .foregroundStyle(Color.watchAttention)
    } else if !snapshot.isFresh() {
      VStack(alignment: .leading, spacing: 2) {
        Text("Last update \(Date(timeIntervalSince1970: snapshot.updatedAt / 1000), style: .relative) ago")
          .font(.caption)
        Text("Refresh to act.").font(.caption2).foregroundStyle(.secondary)
      }
      .foregroundStyle(Color.watchAttention)
    } else if !snapshot.allowsActions {
      Text("Amble is in the background on your iPhone. Open it to send, answer or record.")
        .font(.caption2).foregroundStyle(.secondary)
    }
  }
}

private struct AgentsView: View {
  @ObservedObject var client: WatchClient

  private var callTarget: WatchAgent? {
    guard let snapshot = client.snapshot, snapshot.isRetained() else { return nil }
    return snapshot.ordered.first(where: { snapshot.holds($0) })
  }

  var body: some View {
    NavigationStack {
      TimelineView(.periodic(from: .now, by: 15)) { _ in
        List {
          if client.hasCallScreen && client.callHidden {
            Button { client.callHidden = false } label: {
              Label("Return to call", systemImage: "phone.fill")
            }
          }
          if let snapshot = client.snapshot, snapshot.isRetained() {
            SnapshotNotice(snapshot: snapshot, reachable: client.reachable)
            if !client.hasCallScreen, client.canLiveCall, let agent = callTarget {
              Button { client.startCall(for: agent) } label: {
                Label("Call \(agent.title)", systemImage: "phone.fill")
                  .frame(maxWidth: .infinity)
              }
              .disabled(!client.canAct)
            }
            if let bots = snapshot.bots {
              BotRows(bots: bots, total: snapshot.botsTotal ?? bots.count, agentCount: snapshot.agents.count,
                      requestCount: snapshot.requests.map { _ in snapshot.requestsTotal ?? 0 })
            } else {
              // An older iPhone app sends no Bots: the agent list is the home screen.
              AgentRows(snapshot: snapshot)
            }
          } else if client.contentHidden {
            VStack(spacing: 6) {
              Image(systemName: "iphone").font(.title2).foregroundStyle(Color.watchAccent)
              Text("Open Amble on your iPhone").font(.headline)
              Text("Your Bots are hidden on this watch until Amble can check access.")
                .font(.footnote).foregroundStyle(.secondary)
            }
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
            .listRowBackground(Color.clear)
          } else {
            Label("Connect your iPhone", systemImage: "iphone")
            Text("Open Amble on your iPhone and connect to your computer, then refresh.")
              .font(.footnote).foregroundStyle(.secondary)
          }
          if let error = client.refreshError { Text(error).font(.footnote).foregroundStyle(Color.watchAttention) }
          if let notice = client.callNotice {
            Text(notice).font(.footnote).foregroundStyle(Color.watchAttention)
          }
          Button { client.refresh() } label: {
            Label(client.refreshing ? "Refreshing…" : "Refresh", systemImage: "arrow.clockwise")
          }
          .disabled(client.refreshing)
          .doubleTapPrimary()
          if let snapshot = client.snapshot, snapshot.isRetained(), snapshot.bots != nil {
            Text("Updated \(Date(timeIntervalSince1970: snapshot.updatedAt / 1000), style: .time)")
              .font(.caption2).foregroundStyle(.secondary).listRowBackground(Color.clear)
          }
        }
      }
      .navigationTitle(client.snapshot?.bots == nil ? "Amble" : "Bots")
      .watchBackdrop()
      .toolbar {
        ToolbarItem(placement: .topBarTrailing) {
          NavigationLink { SettingsView(client: client) } label: { Image(systemName: "gearshape").foregroundStyle(.white) }
            .accessibilityLabel("Settings")
        }
      }
      .navigationDestination(for: String.self) { conversation in
        AgentView(client: client, conversation: conversation)
      }
      .navigationDestination(for: WatchRoute.self) { route in
        switch route {
        case .bot(let botKey):
          BotView(client: client, botKey: botKey)
        case .requests:
          RequestsView(client: client)
        case .request(let id):
          RequestDetailView(client: client, askId: id)
        case .agents:
          AgentListView(client: client)
        }
      }
    }
  }
}

/// The agent rows: the whole home with an older iPhone app, "Other agents" otherwise.
private struct AgentRows: View {
  let snapshot: WatchSnapshot

  var body: some View {
    if snapshot.agents.isEmpty {
      Text("No agents available").font(.headline)
      Text("Open Amble on your iPhone to check the connection and project access.").foregroundStyle(.secondary)
    } else {
      summaryStrip(snapshot.summary)
    }
    ForEach(snapshot.ordered) { agent in
      NavigationLink(value: agent.conversationId) {
        HStack(alignment: .top, spacing: 8) {
          Image(systemName: agent.symbol).foregroundStyle(Color.watchStatus(agent.status)).frame(width: 18)
          VStack(alignment: .leading, spacing: 3) {
            Text(agent.title).lineLimit(2)
            Text(agent.statusLabel).font(.caption).foregroundStyle(Color.watchStatus(agent.status))
            Text("\(agent.project) · \(agent.computer)").font(.caption2).foregroundStyle(.secondary).lineLimit(2)
          }
        }
      }
      .accessibilityLabel("\(agent.title), \(agent.statusLabel), \(agent.project), \(agent.computer)")
    }
    if snapshot.total > snapshot.agents.count {
      Text("\(snapshot.agents.count) recent agents. See all \(snapshot.total) on iPhone.")
        .font(.footnote).foregroundStyle(.secondary)
    }
  }

  private func summaryStrip(_ summary: WatchSummary) -> some View {
    HStack(spacing: 4) {
      WatchCount(symbol: "exclamationmark.bubble.fill", value: summary.needsInput, label: "Needs you", tint: .watchAttention)
      WatchCount(symbol: "checkmark.circle.fill", value: summary.ready, label: "Ready", tint: .watchReady)
      WatchCount(symbol: "ellipsis.circle.fill", value: summary.working, label: "Working", tint: .watchAccent)
    }
    .padding(.vertical, 6)
    .listRowBackground(WatchCard())
  }
}

private struct AgentListView: View {
  @ObservedObject var client: WatchClient

  var body: some View {
    TimelineView(.periodic(from: .now, by: 15)) { _ in
      List {
        if let snapshot = client.snapshot, snapshot.isRetained() {
          SnapshotNotice(snapshot: snapshot, reachable: client.reachable)
          AgentRows(snapshot: snapshot)
        }
      }
    }
    .navigationTitle("Agents")
    .watchBackdrop()
  }
}

private struct AgentView: View {
  @ObservedObject var client: WatchClient
  let conversation: String
  @State private var confirmDiscard = false
  @State private var confirmAllow = false
  /// Requests whose command has been on screen to its end.
  @State private var seenEnd: Set<String> = []

  /// Record on the watch, transcribe on the iPhone, then review. Nothing is sent from here.
  @ViewBuilder private func voiceControl(_ agent: WatchAgent) -> some View {
    let mine = client.voiceConversation == agent.conversationId
    switch client.voiceState {
    case .recording(let since) where mine:
      Button { client.finishVoice() } label: {
        Label { Text(since, style: .timer).monospacedDigit() } icon: { Image(systemName: "stop.circle.fill").foregroundStyle(Color.watchError) }
      }
      .accessibilityLabel("Stop recording")
      .doubleTapPrimary()
      Button("Cancel recording", role: .destructive) { client.cancelVoice() }
    case .starting where mine:
      Label("Starting…", systemImage: "mic")
    case .sending where mine:
      Label("Transcribing on iPhone…", systemImage: "waveform")
    default:
      if client.speaking {
        Button { client.stopSpeaking() } label: { Label("Stop speaking", systemImage: "speaker.slash") }
      }
      Button { client.startVoice(for: agent) } label: {
        Label(client.talkMode ? "Reply" : "Dictate to iPhone", systemImage: "mic")
      }
        .disabled(client.voiceState.isBusy || !client.canAct)
        // In talk mode double tap records, then stops, then sends: one action at a time.
        .doubleTapPrimary(enabled: client.talkMode && agent.approval == nil && client.draft(conversation).text.isEmpty)
        .accessibilityHint("Records up to 30 seconds. Your iPhone turns it into text for you to review.")
      if case .failed(let message) = client.voiceState, mine || client.voiceConversation == nil {
        Text(message).font(.footnote).foregroundStyle(Color.watchAttention)
      }
      Text("Audio goes to your iPhone and your computer's speech provider.")
        .font(.caption2).foregroundStyle(.secondary)
    }
  }

  /// What the agent is doing, from the last snapshot, and the call controls.
  @ViewBuilder private func statusSection(_ agent: WatchAgent, _ snapshot: WatchSnapshot) -> some View {
    Section {
      SnapshotNotice(snapshot: snapshot)
      Text(agent.title).font(.headline)
      Text("\(agent.project) · \(agent.computer)").font(.caption).foregroundStyle(.secondary)
      Label(agent.statusLabel, systemImage: agent.symbol).foregroundStyle(Color.watchStatus(agent.status))
      if !agent.latestReply.isEmpty { Text(agent.latestReply).font(.footnote).privacySensitive() }
      if agent.status == "needsInput" && agent.approval == nil {
        Text("Review this request on your iPhone.").font(.footnote)
      }
      if !client.hasCallScreen { callOffer(agent, snapshot) }
    }
  }

  @ViewBuilder private func callOffer(_ agent: WatchAgent, _ snapshot: WatchSnapshot) -> some View {
    if client.canLiveCall {
      Button { client.startCall(for: agent) } label: {
        Label("Call agent", systemImage: "phone")
      }
      .disabled(!client.canAct)
    } else if let reason = snapshot.capabilities?.liveCalls.reason, reason != "unavailable",
              let sentence = watchCapabilityReason(reason) {
      Text("Calls: \(sentence)").font(.caption2).foregroundStyle(.secondary)
    }
  }

  @ViewBuilder private func approvalSection(_ agent: WatchAgent, _ approval: WatchApproval,
                                            _ snapshot: WatchSnapshot) -> some View {
    Section("Approval needed") {
      Text(approval.title).font(.headline)
      if let command = approval.command {
        Text(command)
          .font(.system(.caption, design: .monospaced))
          .frame(maxWidth: .infinity, alignment: .leading)
          .privacySensitive()
        Color.clear
          .frame(height: 1)
          .listRowBackground(Color.clear)
          .onAppear { seenEnd.insert(approval.id) }
        if approval.commandRedacted {
          Text("Secrets are hidden.").font(.caption2).foregroundStyle(.secondary)
        }
        if approval.commandTruncated {
          Text("The command was too long to show in full. Allow is disabled here; review it on your iPhone.")
            .font(.footnote).foregroundStyle(Color.watchAttention)
        }
      } else {
        Text(approval.detail).font(.footnote).foregroundStyle(.secondary).privacySensitive()
      }
      if let readiness = snapshot.capabilities?.approvals, !readiness.available,
         let sentence = watchCapabilityReason(readiness.reason) {
        Text(sentence).font(.footnote).foregroundStyle(.secondary)
      }
      approvalButtons(agent, approval)
    }
  }

  @ViewBuilder private func approvalButtons(_ agent: WatchAgent, _ approval: WatchApproval) -> some View {
    let locked = client.lockedApprovals.contains(approval.id)
    let busy = client.answering.contains(approval.id)
    // Allow needs a second, explicit confirmation. Double tap is never bound here.
    Button { confirmAllow = true } label: {
      Label(busy ? "Sending…" : "Allow once", systemImage: "checkmark.circle")
    }
    .disabled(locked || busy || !client.canAct || approval.commandTruncated ||
              (approval.command != nil && !seenEnd.contains(approval.id)))
    Button(role: .destructive) { client.respond(to: agent, decision: "deny") } label: {
      Label("Deny", systemImage: "xmark.circle")
    }
    .disabled(locked || busy || !client.canAct)
    if !client.canAct { Text("Open Amble on your iPhone to answer.").font(.footnote) }
    if let result = client.approvalFeedback[approval.id] {
      Text(result).font(.footnote).accessibilityAddTraits(.updatesFrequently)
    }
  }

  /// A failed recording and an audio interruption, each with its next step.
  @ViewBuilder private func endedSections(_ agent: WatchAgent, _ draft: WatchDraft) -> some View {
    if let failure = client.failure, failure.conversation == conversation {
      Section("Recording ended") {
        Text(failure.summary.title).font(.headline)
        Text(failure.summary.detail).font(.footnote).foregroundStyle(.secondary)
        Button { client.retryVoice(for: agent) } label: {
          Label("Try again", systemImage: "arrow.clockwise")
        }
        .disabled(!client.canAct || client.voiceState.isBusy)
      }
    }
    if client.talkMode, let notice = client.audioNotice {
      Section {
        Text(notice).font(.footnote)
        Button("Continue") { client.continueTalking(for: agent) }
          .disabled(!client.canAct)
      }
    }
  }

  @ViewBuilder private func messageSection(_ agent: WatchAgent?, _ draft: WatchDraft,
                                           _ snapshot: WatchSnapshot?) -> some View {
    Section("Message") {
      if let agent, !draft.attempted, !draft.sent, snapshot?.isFresh() == true {
        if let voice = snapshot?.capabilities?.voiceNotes, !voice.available {
          Text(watchCapabilityReason(voice.reason) ?? "Voice notes are unavailable right now.")
            .font(.footnote)
            .foregroundStyle(.secondary)
        } else {
          voiceControl(agent)
        }
      }
      TextField("Dictate a note", text: Binding(
        get: { client.draft(conversation).text },
        set: { client.edit(conversation, text: $0) }
      ))
      .disabled(draft.attempted)
      .accessibilityHint("Use dictation or the keyboard, then review your note before sending.")
      if draft.text.utf16.count > 2000 { Text("Keep your note under 2,000 characters.").font(.footnote) }
      if let agent { sendControls(agent, draft, snapshot) }
      if !client.canAct { Text("Open Amble on your iPhone to send. Your draft stays here.").font(.footnote) }
      // The waiting lines above already say this.
      if let feedback = client.feedback[conversation],
         agent?.pendingSend == nil || feedback != "Waiting for the chat to be free." {
        Text(feedback).font(.footnote).accessibilityAddTraits(.updatesFrequently)
      }
      else if draft.attempted && !draft.sent && !client.sending.contains(conversation) && agent?.pendingSend == nil {
        Text(watchRecovery("WATCH_DELIVERY_UNKNOWN")).font(.footnote)
      }
      if draft.sent { Button("New message") { client.newNote(conversation) } }
      else if !draft.text.isEmpty {
        Button("Discard draft", role: .destructive) { confirmDiscard = true }
          .disabled(client.sending.contains(conversation))
      }
    }
  }

  @ViewBuilder private func sendControls(_ agent: WatchAgent, _ draft: WatchDraft,
                                         _ snapshot: WatchSnapshot?) -> some View {
    Button { client.send(to: agent) } label: {
      Label(client.sending.contains(conversation) ? "Sending…" : "Send to agent", systemImage: "paperplane")
    }
    .disabled(!draft.canSend || !client.canAct || client.sending.contains(conversation))
    .doubleTapPrimary(enabled: agent.approval == nil && agent.pendingSend == nil && draft.canSend && client.canAct)
    if let pending = agent.pendingSend {
      Text("Waiting for the chat to be free.").font(.footnote)
      Text("Ends \(Date(timeIntervalSince1970: pending.expiresAt / 1000), style: .relative).")
        .font(.caption2).foregroundStyle(.secondary)
      Button("Cancel waiting note", role: .destructive) { client.cancelQueued(for: agent) }
    } else if client.canQueue.contains(conversation) {
      Button { client.queueSend(to: agent) } label: {
        Label("Wait for chat", systemImage: "clock")
      }
      .disabled(!client.canAct)
    } else if let readiness = snapshot?.capabilities?.queuedSend, !readiness.available,
              readiness.reason != "phone", let sentence = watchCapabilityReason(readiness.reason) {
      Text(sentence).font(.caption2).foregroundStyle(.secondary)
    }
  }

  var body: some View {
    TimelineView(.periodic(from: .now, by: 15)) { _ in
      let draft = client.draft(conversation)
      let snapshot = client.snapshot.flatMap { $0.isRetained() ? $0 : nil }
      let agent = snapshot?.agents.first(where: { $0.conversationId == conversation })
      List {
        if let agent, let snapshot {
          statusSection(agent, snapshot)
          if let approval = agent.approval { approvalSection(agent, approval, snapshot) }
          endedSections(agent, draft)
        } else {
          Text("Refresh to reconnect to this agent.")
          Button("Refresh agents") { client.refresh() }.disabled(client.refreshing)
        }
        messageSection(agent, draft, snapshot)
      }
    }
    .navigationTitle("Agent")
    .watchBackdrop()
    .confirmationDialog("Allow this request once?", isPresented: $confirmAllow, titleVisibility: .visible) {
      Button("Allow once") {
        if let agent = client.snapshot?.agents.first(where: { $0.conversationId == conversation }) {
          client.respond(to: agent, decision: "allow")
        }
      }
    } message: { Text("It runs on your computer. This does not allow future requests.") }
    .confirmationDialog("Discard this draft?", isPresented: $confirmDiscard, titleVisibility: .visible) {
      Button("Discard draft", role: .destructive) { client.newNote(conversation) }
    } message: { Text("A message already received by the computer keeps running.") }
  }
}

private struct SettingsView: View {
  @ObservedObject var client: WatchClient

  var body: some View {
    List {
      Section {
        Label(client.reachable ? "iPhone connected" : "iPhone not connected right now",
              systemImage: client.reachable ? "iphone" : "iphone.slash")
          .font(.footnote)
          .foregroundStyle(client.reachable ? .primary : .secondary)
        if let snapshot = client.snapshot, snapshot.isRetained() {
          Text("Updated \(Date(timeIntervalSince1970: snapshot.updatedAt / 1000), style: .relative) ago")
            .font(.caption2).foregroundStyle(.secondary)
        }
      } footer: {
        Text("Amble on your iPhone keeps the connection to your computer. Your watch never holds host credentials.")
      }
      Section {
        Toggle("Talk mode", isOn: $client.talkMode)
      } footer: {
        Text("Reads agent replies aloud on this watch and lets double tap dictate, stop and send. Nothing is sent without your tap. Replies are shortened to what fits here; see the full reply on your iPhone.")
      }
      Section {
        Toggle("Call on open", isOn: $client.startsOnOpen)
        NavigationLink {
          CallVoiceView(client: client)
        } label: {
          Label("Voice", systemImage: "waveform")
        }
        NavigationLink {
          CallLogView(client: client)
        } label: {
          Label("Call log", systemImage: "list.bullet.rectangle")
        }
      } footer: {
        Text("Call on open starts a call with your first agent when Amble opens. It needs a current connection and permission to act, and stays off until you turn it on.")
      }
      Section {
        Toggle("Run in background", isOn: $client.backgroundEnabled)
      } footer: {
        VStack(alignment: .leading, spacing: 4) {
          Text("Lets this watch refresh agent status, receive calls and deliver its problem log while the app is closed. watchOS decides how often that happens. A closed app cannot sound or vibrate for a call.")
          if client.watchFaceCountsAvailable {
            Text("The Amble watch face shows counts, for up to 30 minutes after an update.")
          }
          Text("Off by default; turning it off stops that work at once. Recording and speech only run while the app is in front.")
        }
      }
      if client.watchFaceCountsAvailable && client.backgroundEnabled {
        Section {
          Toggle("Bot on watch face", isOn: $client.showsBotOnFace)
        } footer: {
          Text("Shows the name and picture of a Bot that needs you. Off shows only a count.")
        }
      }
      Section {
        NavigationLink { ProblemLogView(client: client) } label: {
          Label("Problem log", systemImage: "list.bullet.rectangle")
        }
      }
      Section("Notifications") {
        Text("Choose notifications in Amble on your iPhone. In the iPhone Watch app, open Notifications and enable Amble.")
        Text("Apple Watch receives eligible iPhone alerts when your iPhone is locked. Focus and watch notification settings still apply.")
          .font(.footnote).foregroundStyle(.secondary)
      }
      if let version {
        Text("Version \(version)").font(.caption2).foregroundStyle(.secondary).listRowBackground(Color.clear)
      }
    }
    .navigationTitle("Settings")
    .watchBackdrop()
  }

  private var version: String? {
    let info = Bundle.main.infoDictionary
    guard let short = info?["CFBundleShortVersionString"] as? String else { return nil }
    return (info?["CFBundleVersion"] as? String).map { "\(short) (\($0))" } ?? short
  }
}

/// The newest events on this watch. The iPhone keeps the longer log to share.
private struct ProblemLogView: View {
  @ObservedObject var client: WatchClient
  @State private var events: [WatchProblemEvent] = []
  @State private var confirmClear = false

  var body: some View {
    List {
      Section {
        Text("Events and timings only. No notes, titles, paths or audio. Share the full log from Amble on your iPhone.")
          .font(.caption2).foregroundStyle(.secondary).listRowBackground(Color.clear)
      }
      if events.isEmpty {
        Text("No events recorded.").font(.footnote)
      } else {
        Button("Clear", role: .destructive) { confirmClear = true }
        ForEach(Array(events.enumerated()), id: \.offset) { _, event in
          VStack(alignment: .leading, spacing: 2) {
            Text(event.summary).font(.caption2.monospaced())
            Text(event.date, style: .time).font(.caption2).foregroundStyle(.secondary)
          }
          .accessibilityElement(children: .combine)
        }
      }
    }
    .navigationTitle("Problem log")
    .watchBackdrop()
    .onAppear { events = client.recentProblems() }
    .confirmationDialog("Clear this watch's log?", isPresented: $confirmClear, titleVisibility: .visible) {
      Button("Clear", role: .destructive) {
        client.clearProblems()
        events = []
      }
    }
  }
}
