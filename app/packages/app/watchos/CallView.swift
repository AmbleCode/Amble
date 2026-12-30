// The call screen: one page for the call (captions, state and controls) and one for what was
// said, with a sheet when a request waits during the call and a summary once it ends. The screen
// shows the Bot's face and name, never host credentials or provider keys. Ending is one tap and
// sends nothing the person had not already sent. Layout and states follow the watch call view of
// Hermes Conduit (MIT, Copyright (c) 2026 kaishi00); no code is copied from it.
import SwiftUI

struct CallView: View {
  @ObservedObject var client: WatchClient
  @State private var reviewing = false
  @State private var dismissedApprovalId: String?
  @Environment(\.watchTint) private var tint

  var body: some View {
    Group {
      if let ended = ending {
        NavigationStack {
          CallSummaryView(client: client, ended: ended)
            .navigationTitle("Call")
            .navigationBarTitleDisplayMode(.inline)
        }
      } else {
        NavigationStack {
          TabView {
            CallControlsPage(client: client, onReview: reviewNote)
            CallTranscriptPage(client: client)
          }
          .tabViewStyle(.verticalPage)
          .containerBackground(for: .tabView) {
            LinearGradient(colors: [tint.opacity(0.18), .black], startPoint: .top, endPoint: .center)
          }
          .navigationTitle(title)
          .navigationBarTitleDisplayMode(.inline)
          // Back to the call once the reviewed note has gone.
          .onChange(of: client.callTurns.count) { _, _ in
            if client.callTurns.last?.isPerson == true { reviewing = false }
          }
          .navigationDestination(isPresented: $reviewing) {
            NoteView(client: client, botKey: botKey ?? "")
          }
          .toolbar {
            ToolbarItem(placement: .cancellationAction) {
              Button { hide() } label: { Image(systemName: "chevron.down") }
                .accessibilityLabel("Hide call")
            }
          }
        }
      }
    }
    .watchBackdrop()
    .sheet(item: approvalItemBinding) { item in
      CallApprovalCard(client: client, item: item, onDefer: { dismissedApprovalId = item.id })
    }
  }

  private var ending: WatchEndedCall? {
    guard client.call == nil, client.incomingCall == nil, client.connectingCall == nil,
          client.failedCall == nil else { return nil }
    return client.endedCall
  }

  private var botKey: String? {
    client.incomingCall?.botKey ?? client.call?.botKey ?? client.connectingCall?.botKey
      ?? client.failedCall?.botKey ?? client.endedCall?.botKey
  }

  private var title: String {
    let snapshot = client.snapshot.flatMap { $0.isRetained() ? $0 : nil }
    if let key = botKey, let bot = snapshot?.bots?.first(where: { $0.key == key }) {
      return bot.name
    }
    if let title = client.call?.title ?? client.incomingCall?.title ?? client.connectingCall?.title
      ?? client.failedCall?.title, !title.isEmpty {
      return title
    }
    return "Call"
  }

  /// Ringing and live calls go on out of sight; a finished one is simply closed.
  private func hide() {
    if client.incomingCall != nil || client.call != nil || client.connectingCall != nil {
      client.callHidden = true
    } else {
      client.dismissFailedCall()
      client.dismissEndedCall()
    }
  }

  private func reviewNote() {
    // With no Bot, the note is reviewed on the chat's own screen behind the call.
    if botKey == nil { client.callHidden = true } else { reviewing = true }
  }

  private func currentApproval(_ snapshot: WatchSnapshot?) -> CallApprovalItem? {
    guard let snapshot, let call = client.call, !client.callHidden else { return nil }
    if let conversation = client.callConversation,
       let agent = snapshot.conversation(conversation),
       let approval = agent.approval {
      return callApprovalItem(approval: approval, agent: agent)
    }
    if let botKey = call.botKey,
       let ask = snapshot.requests?.first(where: { $0.botKey == botKey && !$0.isExpired() }) {
      return callApprovalItem(ask: ask)
    }
    return nil
  }

  private var approvalItemBinding: Binding<CallApprovalItem?> {
    Binding(
      get: {
        guard let item = currentApproval(client.snapshot), item.id != dismissedApprovalId
        else { return nil }
        return item
      },
      set: { next in
        if next == nil { dismissedApprovalId = currentApproval(client.snapshot)?.id }
      }
    )
  }
}

// MARK: - Controls

private struct CallControlsPage: View {
  @ObservedObject var client: WatchClient
  let onReview: () -> Void
  @ScaledMetric private var faceSize: CGFloat = 48

  private var snapshot: WatchSnapshot? {
    client.snapshot.flatMap { $0.isRetained() ? $0 : nil }
  }

  var body: some View {
    TimelineView(.periodic(from: .now, by: 1)) { _ in
      GeometryReader { space in
        // Centred while it fits; larger text or a waiting note scrolls instead of clipping.
        ScrollView {
          VStack(spacing: 6) {
            if let incoming = client.incomingCall {
              incomingView(incoming)
            } else if let connecting = client.connectingCall {
              connectingView(connecting)
            } else if let call = client.call {
              activeView(call)
            } else if let failed = client.failedCall {
              failedView(failed)
            }
          }
          .padding(.horizontal, 6)
          .frame(maxWidth: .infinity, minHeight: space.size.height)
        }
      }
    }
  }

  @ViewBuilder private func face(_ title: String, botKey: String?) -> some View {
    let bot = snapshot?.bots?.first(where: { $0.key == botKey })
    Group {
      if let bot {
        WatchBotFace(bot: bot, size: faceSize)
      } else {
        Image(systemName: "phone.fill").font(.title2).foregroundStyle(Color.watchAccent)
      }
    }
    Text(bot?.name ?? title).font(.headline).lineLimit(2).privacySensitive()
  }

  @ViewBuilder private func incomingView(_ incoming: WatchCallInfo) -> some View {
    face(incoming.title, botKey: incoming.botKey)
    Text("is calling").font(.caption).foregroundStyle(.secondary)
    // Side by side, so both answers are on screen on every watch size.
    HStack(spacing: 24) {
      roundButton("Decline", icon: "phone.down.fill", color: .red) { client.declineCall() }
      roundButton("Accept", icon: "phone.fill", color: .green) { client.answerCall() }
        .disabled(!client.canAct)
    }
    if !client.canAct {
      Text("Open Amble on your iPhone to answer.")
        .font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
    }
  }

  private func roundButton(_ label: String, icon: String, color: Color,
                           action: @escaping () -> Void) -> some View {
    Button(action: action) {
      Image(systemName: icon)
        .font(.body.weight(.semibold))
        .foregroundStyle(.white)
        .frame(width: 48, height: 48)
        .background(Circle().fill(color))
    }
    .buttonStyle(.plain)
    .accessibilityLabel(label)
  }

  @ViewBuilder private func connectingView(_ connecting: WatchCallAttempt) -> some View {
    face(connecting.title, botKey: connecting.botKey)
    Text("Connecting...").font(.caption).foregroundStyle(.secondary)
    Button(role: .destructive) { client.cancelConnecting() } label: {
      Label("Cancel", systemImage: "xmark")
    }
    Text("Setting up the call through your iPhone.")
      .font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
  }

  @ViewBuilder private func failedView(_ failed: WatchCallAttempt) -> some View {
    face(failed.title, botKey: failed.botKey)
    Text("Couldn't connect").font(.caption)
    Text(failed.reason ?? "Calls go through your iPhone.")
      .font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
    if let agent = client.snapshot?.conversation(failed.conversation) {
      Button("Try again") { client.startCall(for: agent, botKey: failed.botKey) }
        .disabled(!client.canAct)
    }
    Button("Done") { client.dismissFailedCall() }
  }

  /// Face beside the name, so Talk and End stay on screen on every watch size.
  @ViewBuilder private func compactFace(_ title: String, botKey: String?) -> some View {
    let bot = snapshot?.bots?.first(where: { $0.key == botKey })
    HStack(spacing: 6) {
      if let bot { WatchBotFace(bot: bot, size: 24) }
      Text(bot?.name ?? title).font(.headline).lineLimit(1).privacySensitive()
    }
  }

  @ViewBuilder private func activeView(_ call: WatchCallInfo) -> some View {
    let botKey = call.botKey
    compactFace(call.title, botKey: botKey)
    caption
    statusLine(call)
    if call.state == "active" {
      callActions(call)
    } else {
      Button(role: .destructive) { client.endCall() } label: {
        Label("Cancel call", systemImage: "phone.down.fill")
      }
    }
    if let bot = snapshot?.bots?.first(where: { $0.key == botKey }), bot.state == "needsYou" {
      Text("\(bot.name) is asking for something. Hide the call to answer it.")
        .font(.caption2).foregroundStyle(Color.watchAttention).multilineTextAlignment(.center)
    }
  }

  @ViewBuilder private var caption: some View {
    if let line = client.callTurns.last?.text {
      Text(watchCallNewestWords(line, limit: 84))
        .font(.body.weight(.semibold))
        .lineLimit(2)
        .minimumScaleFactor(0.8)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityLabel(line)
    } else {
      Text("What you say during the call appears here.")
        .font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
    }
  }

  @ViewBuilder private func statusLine(_ call: WatchCallInfo) -> some View {
    HStack(spacing: 5) {
      Text(statusText(call))
        .font(.footnote.weight(.semibold))
        .foregroundStyle(.secondary)
        .lineLimit(1)
        .minimumScaleFactor(0.8)
      if call.state == "active", call.startedAt > 0 {
        Text(Date(timeIntervalSince1970: call.startedAt / 1000), style: .timer)
          .font(.footnote.monospacedDigit())
          .foregroundStyle(.secondary)
          .fixedSize()
          .accessibilityHidden(true)
      }
      if let bot = snapshot?.bots?.first(where: { $0.key == call.botKey }), bot.waiting > 0 {
        Label("\(bot.waiting)", systemImage: "exclamationmark.bubble.fill")
          .font(.caption2.weight(.semibold))
          .labelStyle(.titleAndIcon)
          .padding(.horizontal, 5)
          .padding(.vertical, 1)
          .background(Capsule().fill(Color.white.opacity(0.14)))
          .fixedSize()
          .accessibilityLabel("\(bot.waiting) waiting")
      }
    }
    if let hint = statusHint {
      Text(hint)
        .font(.caption2)
        .foregroundStyle(.secondary)
        .multilineTextAlignment(.center)
        .lineLimit(3)
        .minimumScaleFactor(0.85)
    }
  }

  @ViewBuilder private func callActions(_ call: WatchCallInfo) -> some View {
    if let conversation = client.callConversation,
       let agent = snapshot?.conversation(conversation) {
      HStack(spacing: 6) {
        VStack(spacing: 4) { WatchTalkButton(client: client, agent: agent, title: "Talk") }
        endButton
      }
      if !client.draft(conversation).text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
        Button("Review your note") { onReview() }
          .font(.footnote)
      }
      if agent.pendingSend != nil {
        Text("Your note is waiting for the chat to be free.")
          .font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
      }
    } else {
      endButton
    }
  }

  private func statusText(_ call: WatchCallInfo) -> String {
    if call.state != "active" { return "Ringing..." }
    switch client.voiceState {
    case .recording: return "Listening..."
    case .starting: return "Starting..."
    case .sending: return "Transcribing..."
    default: break
    }
    if client.speaking { return "Speaking..." }
    return "On call"
  }

  private var statusHint: String? {
    if client.incomingCall != nil {
      return client.canAct ? "Answering uses the watch's microphone." : "Open Amble on your iPhone to answer."
    }
    if client.connectingCall != nil { return "Setting up the call through your iPhone." }
    if let failed = client.failedCall { return failed.reason ?? "Try again or review this on your iPhone." }
    guard let call = client.call else { return nil }
    if call.state != "active" { return "Waiting for the call to connect." }
    if case .failed(let message) = client.voiceState { return message }
    if let conversation = client.callConversation,
       client.snapshot?.conversation(conversation)?.pendingSend != nil {
      return nil
    }
    let noteWaiting = client.callConversation.map { !client.draft($0).text.isEmpty } ?? false
    if client.callTurns.isEmpty, client.voiceState == .idle, !client.speaking, !noteWaiting {
      return "Talk, then review and send."
    }
    return nil
  }

  private var endButton: some View {
    Button(role: .destructive) { client.endCall() } label: {
      Image(systemName: "phone.down.fill")
        .font(.body.weight(.semibold))
        .foregroundStyle(.white)
        .frame(width: 44, height: 44)
        .background(Circle().fill(Color.red))
    }
    .buttonStyle(.plain)
    .accessibilityLabel("End call")
  }
}

// MARK: - Transcript

private struct CallTranscriptPage: View {
  @ObservedObject var client: WatchClient

  var body: some View {
    ScrollViewReader { proxy in
      ScrollView {
        LazyVStack(alignment: .leading, spacing: 6) {
          if client.callTurns.isEmpty {
            Text("What you and your agent say appears here.")
              .font(.footnote)
              .foregroundStyle(.secondary)
              .multilineTextAlignment(.center)
              .frame(maxWidth: .infinity)
              .padding(.top, 20)
          }
          ForEach(Array(client.callTurns.enumerated()), id: \.offset) { index, turn in
            CallTranscriptLine(turn: turn).id(index)
          }
        }
        .padding(.horizontal, 4)
      }
      .onChange(of: client.callTurns.count) { _, count in
        guard count > 0 else { return }
        withAnimation { proxy.scrollTo(count - 1, anchor: .bottom) }
      }
    }
  }
}

private struct CallTranscriptLine: View {
  let turn: WatchCallTurn
  @Environment(\.watchTint) private var tint

  var body: some View {
    HStack {
      if turn.isPerson { Spacer(minLength: 16) }
      Text(turn.text)
        .font(.footnote)
        .padding(.horizontal, turn.isPerson ? 8 : 2)
        .padding(.vertical, turn.isPerson ? 5 : 2)
        .background(
          RoundedRectangle(cornerRadius: 12, style: .continuous)
            .fill(turn.isPerson ? tint.opacity(0.32) : Color.clear)
        )
      if !turn.isPerson { Spacer(minLength: 16) }
    }
    .accessibilityElement(children: .combine)
    .accessibilityLabel(turn.isPerson ? "You: \(turn.text)" : "Agent: \(turn.text)")
  }
}

// MARK: - Approval

struct CallApprovalItem: Identifiable {
  let id: String
  let title: String
  let detail: String
  let command: String?
  let commandTruncated: Bool
  let commandRedacted: Bool
  let allow: Bool
  let agent: WatchAgent?
  let ask: WatchAsk?
}

private func callApprovalItem(approval: WatchApproval, agent: WatchAgent) -> CallApprovalItem {
  CallApprovalItem(
    id: approval.id,
    title: approval.title,
    detail: approval.detail,
    command: approval.command,
    commandTruncated: approval.commandTruncated,
    commandRedacted: approval.commandRedacted,
    allow: !approval.commandTruncated,
    agent: agent,
    ask: nil
  )
}

private func callApprovalItem(ask: WatchAsk) -> CallApprovalItem {
  CallApprovalItem(
    id: ask.id,
    title: ask.title,
    detail: ask.summary,
    command: ask.command,
    commandTruncated: ask.commandTruncated == true,
    commandRedacted: ask.commandRedacted == true,
    allow: ask.canAllow,
    agent: nil,
    ask: ask
  )
}

private struct CallApprovalCard: View {
  @ObservedObject var client: WatchClient
  let item: CallApprovalItem
  let onDefer: () -> Void
  @State private var confirmAllow = false

  private var busy: Bool {
    if let ask = item.ask {
      return client.askSending.contains(ask.id) || client.askOutcomes[ask.id] != nil
    }
    return client.answering.contains(item.id) || client.lockedApprovals.contains(item.id)
  }

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 6) {
        Label("Approval needed", systemImage: "exclamationmark.shield.fill")
          .font(.headline).foregroundStyle(Color.watchAttention)
        Text(item.title).font(.footnote.weight(.semibold)).lineLimit(3)
        if !item.detail.isEmpty {
          Text(item.detail).font(.caption2).foregroundStyle(.secondary).lineLimit(4)
        }
        if let command = item.command {
          Text(command)
            .font(.system(.caption, design: .monospaced))
            .padding(6)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 8).fill(Color.white.opacity(0.1)))
            .privacySensitive()
          if item.commandRedacted {
            Text("Secrets are hidden.").font(.caption2).foregroundStyle(.secondary)
          }
          if item.commandTruncated {
            Text("The command was too long to show in full. Review it on your iPhone.")
              .font(.caption2).foregroundStyle(Color.watchAttention)
          }
        }
        if let ask = item.ask, let blocked = ask.blockedSentence, !blocked.isEmpty {
          Text(blocked).font(.caption2).foregroundStyle(.secondary)
        }
        Button { confirmAllow = true } label: {
          Label("Allow once", systemImage: "checkmark").frame(maxWidth: .infinity)
        }
        .disabled(!item.allow || busy || !client.canAct)
        Button(role: .destructive) { decide(false) } label: {
          Label("Deny", systemImage: "xmark").frame(maxWidth: .infinity)
        }
        .disabled(busy || !client.canAct)
        Button("Later") { onDefer() }.font(.footnote)
        feedback
        if !client.canAct {
          Text("Open Amble on your iPhone to answer.")
            .font(.caption2).foregroundStyle(.secondary)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
    .confirmationDialog("Allow this request once?", isPresented: $confirmAllow, titleVisibility: .visible) {
      Button("Allow once") { decide(true) }
    } message: {
      Text("It runs on your computer. This does not allow future requests.")
    }
  }

  @ViewBuilder private var feedback: some View {
    if let ask = item.ask {
      if let outcome = client.askOutcomes[ask.id] {
        Text(outcome == .allowed ? "Allowed once"
          : outcome == .denied ? "Denied"
          : "Not confirmed. Check this request on your iPhone.")
          .font(.footnote)
      } else if let text = client.askFeedback[ask.id] {
        Text(text).font(.footnote)
      }
    } else if let text = client.approvalFeedback[item.id] {
      Text(text).font(.footnote)
    }
  }

  private func decide(_ allow: Bool) {
    let decision = allow ? "allow" : "deny"
    if let ask = item.ask {
      client.answer(ask, decision: decision)
    } else if let agent = item.agent {
      client.respond(to: agent, decision: decision)
    }
  }
}

// MARK: - Summary

private struct CallSummaryView: View {
  @ObservedObject var client: WatchClient
  let ended: WatchEndedCall

  var body: some View {
    ScrollView {
      VStack(spacing: 8) {
        Image(systemName: "checkmark.circle.fill")
          .font(.system(size: 36))
          .foregroundStyle(Color.watchReady)
          .accessibilityHidden(true)
        Text("Call ended").font(.headline)
        Text(ended.title).font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
        if ended.discardedRecording {
          Text("The recording in progress was discarded.")
            .font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
        }
        if let snapshot = client.snapshot,
           snapshot.conversation(ended.conversation)?.pendingSend != nil {
          Text("Your waiting note is still waiting for the chat.")
            .font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
        } else if !client.draft(ended.conversation).text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
          Text("Your note has not been sent.")
            .font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
        }
        Button { client.dismissEndedCall() } label: {
          Text("Done").frame(maxWidth: .infinity)
        }
        .buttonStyle(.borderedProminent)
        .buttonBorderShape(.capsule)
        .tint(Color.watchAccent)
        if let agent = client.snapshot?.conversation(ended.conversation), client.canLiveCall {
          Button {
            client.dismissEndedCall()
            client.startCall(for: agent, botKey: ended.botKey)
          } label: {
            Text("Try again").frame(maxWidth: .infinity)
          }
          .disabled(!client.canAct)
        }
      }
      .padding(.horizontal, 4)
    }
  }
}

// MARK: - Voice and call log

/// The voice settings on the wrist: what replies talk with and what calls need. Provider keys
/// and the call voice itself stay on the iPhone, as ADR-0079 requires.
struct CallVoiceView: View {
  @ObservedObject var client: WatchClient

  var body: some View {
    List {
      Section {
        Toggle("Talk mode", isOn: $client.talkMode)
      } footer: {
        Text("Reads agent replies aloud on this watch and lets double tap dictate, stop and send. Nothing is sent without your tap.")
      }
      Section {
        Label("Calls speak with the voice chosen in Amble on your iPhone.", systemImage: "iphone")
          .font(.footnote)
        if let readiness = client.snapshot?.capabilities?.liveCalls, !readiness.available {
          Text(watchCapabilityReason(readiness.reason) ?? "Calls are unavailable right now.")
            .font(.footnote).foregroundStyle(.secondary)
        } else {
          Text("Calls use this watch's microphone and speaker, or a connected headset. Provider keys and computer sign-in stay on your iPhone.")
            .font(.footnote).foregroundStyle(.secondary)
        }
      }
    }
    .navigationTitle("Voice")
    .watchBackdrop()
  }
}

/// The watch's own call events, newest first. Metadata only: no note, reply or name is stored.
struct CallLogView: View {
  @ObservedObject var client: WatchClient
  @State private var events: [WatchProblemEvent] = []
  @State private var confirmClear = false

  var body: some View {
    List {
      Section {
        Text("Calls stay on this watch as event times only: no notes, replies or names. Call events also reach your iPhone with the problem log.")
          .font(.caption2).foregroundStyle(.secondary).listRowBackground(Color.clear)
        if events.isEmpty {
          Text("No calls yet.").font(.footnote)
        } else {
          Button("Clear call log", role: .destructive) { confirmClear = true }
          ForEach(Array(events.enumerated()), id: \.offset) { _, event in
            VStack(alignment: .leading, spacing: 2) {
              Text(watchCallLogText(event) ?? event.summary).font(.footnote)
              Text(event.date, style: .time).font(.caption2).foregroundStyle(.secondary)
            }
            .accessibilityElement(children: .combine)
          }
        }
      }
    }
    .navigationTitle("Call log")
    .watchBackdrop()
    .onAppear { events = client.recentCallProblems() }
    .confirmationDialog("Clear this watch's call log?", isPresented: $confirmClear,
                        titleVisibility: .visible) {
      Button("Clear", role: .destructive) {
        client.clearCallLog()
        events = []
      }
    }
  }
}
