import SwiftUI

// One Bot: its face and state, the latest reply, Talk, and the review screen. Nothing is sent
// from here without a tap on Send, and Double Tap only ever starts Talk.

struct BotView: View {
  @ObservedObject var client: WatchClient
  let botKey: String
  @State private var showWholeReply = false
  @State private var reviewing = false
  @ScaledMetric private var faceSize: CGFloat = 64

  var body: some View {
    TimelineView(.periodic(from: .now, by: 15)) { _ in
      let snapshot = client.snapshot.flatMap { $0.isRetained() ? $0 : nil }
      let bot = snapshot?.bots?.first { $0.key == botKey }
      List {
        if let snapshot, let bot {
          content(snapshot, bot)
        } else {
          Text("Refresh to reconnect to this Bot.")
          Button("Refresh") { client.refresh() }.disabled(client.refreshing)
        }
      }
      .navigationTitle(bot?.name ?? "Bot")
      // The reply is read when the Bot is opened and again when the iPhone has something newer.
      .task(id: snapshot?.updatedAt) {
        if let bot { client.openBot(bot) }
      }
      // A transcript only fills the draft: open the review screen for it.
      .onChange(of: client.draft(bot?.chat?.conversationId ?? "").text) { old, new in
        if old.isEmpty && !new.isEmpty && !client.draft(bot?.chat?.conversationId ?? "").attempted {
          reviewing = true
        }
      }
    }
    .navigationDestination(isPresented: $reviewing) {
      NoteView(client: client, botKey: botKey)
    }
    .watchBackdrop()
  }

  @ViewBuilder private func content(_ snapshot: WatchSnapshot, _ bot: WatchBot) -> some View {
    SnapshotNotice(snapshot: snapshot, reachable: client.reachable)
    VStack(spacing: 4) {
      WatchBotFace(bot: bot, size: faceSize)
      Text(bot.name).font(.headline).multilineTextAlignment(.center).lineLimit(2)
      WatchBotStateLabel(bot: bot)
    }
    .frame(maxWidth: .infinity)
    .listRowBackground(Color.clear)
    .accessibilityElement(children: .combine)

    if bot.state == "needsYou" {
      NavigationLink(value: WatchRoute.requests) {
        Label("Answer what it asks", systemImage: "exclamationmark.bubble.fill")
          .foregroundStyle(Color.watchAttention)
      }
    }
    if let detail = client.botDetails[bot.key], !detail.reply.isEmpty { reply(detail) }

    if let chat = bot.chat, let agent = snapshot.conversation(chat.conversationId) {
      talk(snapshot, agent)
      if client.canLiveCall && !client.hasCallScreen {
        Button { client.startCall(for: agent, botKey: bot.key) } label: {
          Label("Call", systemImage: "phone.fill")
        }
        .disabled(!client.canAct)
      }
      if let asks = snapshot.quickAsks, !asks.isEmpty {
        NavigationLink {
          QuickAsksView(client: client, botKey: botKey)
        } label: {
          Label("Quick asks", systemImage: "text.bubble")
        }
      }
      footer(bot)
    } else if bot.state == "offline" {
      Text("\(bot.computer.isEmpty ? "Its computer" : bot.computer) is not connected. Nothing can be sent to \(bot.name) until it is.")
        .font(.footnote)
    } else {
      Text("Start a chat with this Bot on iPhone.").font(.footnote)
    }
    if let list = client.routines[bot.key], !list.isEmpty { routines(list) }
    if let text = bot.look.credit { credit(text) }
  }

  private func routines(_ list: [WatchRoutine]) -> some View {
    Section("Routines") {
      ForEach(list) { routine in
        NavigationLink {
          RoutineView(client: client, botKey: botKey, routineId: routine.id)
        } label: {
          VStack(alignment: .leading) {
            Text(routine.name).lineLimit(2).privacySensitive()
            WatchRoutineNext(paused: routine.paused, nextRunAt: routine.nextRunAt)
          }
        }
      }
    }
  }

  private func credit(_ text: String) -> some View {
    Text(text).font(.caption2).foregroundStyle(.secondary).listRowBackground(Color.clear)
  }

  private func reply(_ detail: WatchBotDetail) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      Text("Latest reply · \(Date(timeIntervalSince1970: detail.updatedAt / 1000), style: .relative)")
        .font(.caption2).foregroundStyle(.secondary)
      WatchMarkdownText(blocks: showWholeReply ? WatchMarkdown.blocks(detail.reply) : WatchMarkdown.preview(detail.reply, characters: 240))
        .privacySensitive()
      if detail.reply.count > 240 && !showWholeReply {
        Button("Show more") { showWholeReply = true }
          .buttonStyle(.borderless).font(.footnote).foregroundStyle(Color.watchAccent)
      }
    }
  }

  @ViewBuilder private func talk(_ snapshot: WatchSnapshot, _ agent: WatchAgent) -> some View {
    let conversation = agent.conversationId
    let draft = client.draft(conversation)
    if let voice = snapshot.capabilities?.voiceNotes, !voice.available {
      Text(watchCapabilityReason(voice.reason) ?? "Voice notes are unavailable right now.")
        .font(.footnote).foregroundStyle(.secondary)
    } else {
      WatchTalkButton(client: client, agent: agent, title: "Talk")
    }
    if let failure = client.failure, failure.conversation == conversation {
      Text("\(failure.summary.title) \(failure.summary.detail)")
        .font(.footnote).foregroundStyle(Color.watchAttention)
    }
    Button {
      reviewing = true
    } label: {
      Label(draft.text.isEmpty ? "Type or scribble" : "Review your note", systemImage: "keyboard")
    }
  }

  private func footer(_ bot: WatchBot) -> some View {
    let title = client.botDetails[bot.key]?.chatTitle
    return Text(title.map { "Goes to “\($0)” on \(bot.computer)." } ?? "Goes to its newest chat on \(bot.computer).")
      .font(.caption2).foregroundStyle(.secondary).listRowBackground(Color.clear)
  }
}

/// Record on the watch, transcribe on the iPhone, then review.
struct WatchTalkButton: View {
  @ObservedObject var client: WatchClient
  let agent: WatchAgent
  let title: String

  var body: some View {
    let mine = client.voiceConversation == agent.conversationId
    let draft = client.draft(agent.conversationId)
    switch client.voiceState {
    case .recording(let since) where mine:
      Button { client.finishVoice() } label: {
        Label {
          Text(since, style: .timer).monospacedDigit()
        } icon: {
          Image(systemName: "stop.circle.fill").foregroundStyle(Color.watchError)
        }
      }
      .accessibilityLabel("Stop recording")
      .doubleTapPrimary()
      Button("Cancel recording", role: .destructive) { client.cancelVoice() }
    case .starting where mine:
      Label("Starting…", systemImage: "mic")
    case .sending where mine:
      Label("Transcribing on iPhone…", systemImage: "waveform")
    default:
      Button { client.startVoice(for: agent) } label: {
        Label(title, systemImage: "mic.fill").frame(maxWidth: .infinity)
      }
      .disabled(client.voiceState.isBusy || !client.canAct || draft.attempted || draft.sent)
      .doubleTapPrimary(enabled: draft.text.isEmpty)
      .accessibilityHint("Records up to 30 seconds. Your iPhone turns it into text for you to review.")
      if draft.sent { Button("New message") { client.newNote(agent.conversationId) } }
    }
  }
}

/// The note before it goes: who it is for, the text, Send, and saying it again.
struct NoteView: View {
  @ObservedObject var client: WatchClient
  let botKey: String
  @ScaledMetric private var faceSize: CGFloat = 28

  var body: some View {
    TimelineView(.periodic(from: .now, by: 15)) { _ in
      let snapshot = client.snapshot.flatMap { $0.isRetained() ? $0 : nil }
      let bot = snapshot?.bots?.first { $0.key == botKey }
      let conversation = bot?.chat?.conversationId ?? ""
      let agent = snapshot?.conversation(conversation)
      List {
        if let snapshot, let bot, let agent {
          HStack(spacing: 6) {
            WatchBotFace(bot: bot, size: faceSize)
            Text("To \(bot.name)").font(.headline).lineLimit(1)
          }
          .listRowBackground(Color.clear)
          note(snapshot, agent, conversation)
        } else {
          Text("Refresh to reconnect to this Bot. Your draft stays here.")
          Button("Refresh") { client.refresh() }.disabled(client.refreshing)
        }
      }
    }
    .navigationTitle("Note")
    .watchBackdrop()
  }

  @ViewBuilder private func note(_ snapshot: WatchSnapshot, _ agent: WatchAgent,
                                 _ conversation: String) -> some View {
    let draft = client.draft(conversation)
    let sending = client.sending.contains(conversation)
    TextField("Your note", text: Binding(
      get: { client.draft(conversation).text },
      set: { client.edit(conversation, text: $0) }
    ), axis: .vertical)
    .disabled(draft.attempted)
    if draft.text.utf16.count > 2000 { Text("Keep your note under 2,000 characters.").font(.footnote) }
    if !draft.sent {
      Button { client.send(to: agent) } label: {
        Label(sending ? "Sending…" : "Send", systemImage: "paperplane.fill").frame(maxWidth: .infinity)
      }
      .disabled(!draft.canSend || !client.canAct || sending)
    }
    if let pending = agent.pendingSend {
      Text("Waiting for the chat to be free.").font(.footnote)
      Text("Ends \(Date(timeIntervalSince1970: pending.expiresAt / 1000), style: .relative).")
        .font(.caption2).foregroundStyle(.secondary)
      Button("Cancel waiting note", role: .destructive) { client.cancelQueued(for: agent) }
    } else if client.canQueue.contains(conversation) {
      Button { client.queueSend(to: agent) } label: { Label("Wait for chat", systemImage: "clock") }
        .disabled(!client.canAct)
    }
    if !draft.attempted && !draft.sent && snapshot.capabilities?.voiceNotes.available != false {
      if case .idle = client.voiceState, !draft.text.isEmpty {
        Button {
          client.newNote(conversation)
          client.startVoice(for: agent)
        } label: {
          Label("Say it again", systemImage: "mic")
        }
        .disabled(!client.canAct)
      } else {
        WatchTalkButton(client: client, agent: agent, title: "Talk")
      }
    }
    if !client.canAct { Text("Open Amble on your iPhone to send. Your draft stays here.").font(.footnote) }
    // The waiting lines above already say this.
    if let feedback = client.feedback[conversation],
       agent.pendingSend == nil || feedback != "Waiting for the chat to be free." {
      Text(feedback).font(.footnote).accessibilityAddTraits(.updatesFrequently)
    } else if draft.attempted && !draft.sent && !sending && agent.pendingSend == nil {
      Text(watchRecovery("WATCH_DELIVERY_UNKNOWN")).font(.footnote)
    }
    if draft.sent || (draft.attempted && !sending && agent.pendingSend == nil) {
      Button("New message") { client.newNote(conversation) }
    }
  }
}
