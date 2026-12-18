// The call screen: ringing, connecting, live, muted, ended and couldn't connect. It shows the
// Bot's face and name, never a reply, a request or a project. Ending is always one tap. A call
// never allows anything: what a Bot asks during one is answered under the same rules as always.
// Screen order and the mute and end controls follow the watch call view of Hermes Conduit
// (MIT, Copyright (c) 2026 kaishi00); no code is copied from it.
import SwiftUI

struct CallView: View {
  @ObservedObject var client: WatchClient
  @State private var reviewing = false
  @ScaledMetric private var faceSize: CGFloat = 56

  var body: some View {
    NavigationStack {
      TimelineView(.periodic(from: .now, by: 15)) { _ in
        let snapshot = client.snapshot.flatMap { $0.isRetained() ? $0 : nil }
        ScrollView {
          VStack(spacing: 8) { screen(snapshot) }
            .frame(maxWidth: .infinity)
            .multilineTextAlignment(.center)
        }
      }
      .navigationDestination(isPresented: $reviewing) {
        NoteView(client: client, botKey: botKey ?? "")
      }
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button {
            hide()
          } label: {
            Image(systemName: "chevron.down")
          }
          .accessibilityLabel("Hide call")
        }
      }
      .watchBackdrop()
    }
  }

  private var botKey: String? {
    client.incomingCall?.botKey ?? client.call?.botKey ?? client.connectingCall?.botKey
      ?? client.failedCall?.botKey ?? client.endedCall?.botKey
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

  @ViewBuilder private func face(_ snapshot: WatchSnapshot?, _ title: String, dimmed: Bool = false) -> some View {
    let bot = snapshot?.bots?.first { $0.key == botKey }
    Group {
      if let bot {
        WatchBotFace(bot: bot, size: faceSize)
      } else {
        Image(systemName: "phone.fill").font(.title2).foregroundStyle(Color.watchAccent)
      }
    }
    .opacity(dimmed ? 0.45 : 1)
    Text(bot?.name ?? title).font(.headline).lineLimit(2).privacySensitive()
  }

  @ViewBuilder private func screen(_ snapshot: WatchSnapshot?) -> some View {
    if let incoming = client.incomingCall {
      face(snapshot, incoming.title)
      Text("is calling").font(.caption).foregroundStyle(.secondary)
      Button { client.answerCall() } label: { Label("Accept", systemImage: "phone.fill") }
        .disabled(!client.canAct)
      Button(role: .destructive) { client.declineCall() } label: { Label("Decline", systemImage: "phone.down.fill") }
      Text(client.canAct ? "Answering uses the watch's microphone." : "Open Amble on your iPhone to answer.")
        .font(.caption2).foregroundStyle(.secondary)
    } else if let pending = client.connectingCall {
      face(snapshot, pending.title)
      Text("Connecting…").font(.caption).foregroundStyle(.secondary)
      Button(role: .destructive) { client.cancelConnecting() } label: { Label("Cancel", systemImage: "xmark") }
      Text("Setting up the call through your iPhone.").font(.caption2).foregroundStyle(.secondary)
    } else if let call = client.call {
      live(snapshot, call)
    } else if let failed = client.failedCall {
      face(snapshot, failed.title, dimmed: true)
      Text("Couldn't connect").font(.caption)
      Text(failed.reason ?? "Calls go through your iPhone.").font(.caption2).foregroundStyle(.secondary)
      if let agent = snapshot?.conversation(failed.conversation) {
        Button("Try again") { client.startCall(for: agent, botKey: failed.botKey) }
          .disabled(!client.canAct)
      }
      Button("Done") { client.dismissFailedCall() }
    } else if let ended = client.endedCall {
      face(snapshot, ended.who, dimmed: true)
      Text(ended.title).font(.caption)
      if ended.discardedRecording {
        Text("The recording in progress was discarded.").font(.caption2).foregroundStyle(.secondary)
      }
      if snapshot?.conversation(ended.conversation)?.pendingSend != nil {
        Text("Your note is still waiting for the chat.").font(.caption2)
      } else if client.draft(ended.conversation).canSend {
        Text("Your note has not been sent.").font(.caption2)
      }
      Button("Done") { client.dismissEndedCall() }
    }
  }

  @ViewBuilder private func live(_ snapshot: WatchSnapshot?, _ call: WatchCallInfo) -> some View {
    face(snapshot, call.title)
    if call.state == "active" && call.startedAt > 0 {
      HStack(spacing: 4) {
        Text(call.muted ? "Muted ·" : "Connected ·")
        Text(Date(timeIntervalSince1970: call.startedAt / 1000), style: .timer)
          .monospacedDigit().accessibilityLabel("Call time")
      }
      .font(.caption).foregroundStyle(.secondary)
    } else {
      Text("Ringing…").font(.caption).foregroundStyle(.secondary)
    }
    if call.state == "active", let conversation = client.callConversation,
       let agent = snapshot?.conversation(conversation) {
      if !call.muted { WatchTalkButton(client: client, agent: agent, title: "Talk") }
      if !client.draft(conversation).text.isEmpty {
        // With no Bot, the note is reviewed on the chat's own screen behind the call.
        Button("Review your note") {
          if botKey == nil { client.callHidden = true } else { reviewing = true }
        }
      }
    }
    HStack {
      Button { client.toggleMute() } label: {
        Image(systemName: call.muted ? "mic.slash.fill" : "mic.fill")
      }
      .tint(call.muted ? Color.watchAttention : nil)
      .accessibilityLabel(call.muted ? "Unmute" : "Mute")
      Button(role: .destructive) { client.endCall() } label: {
        Image(systemName: "phone.down.fill")
      }
      .accessibilityLabel("End call")
    }
    if let bot = snapshot?.bots?.first(where: { $0.key == botKey }), bot.state == "needsYou" {
      Text("\(bot.name) is asking for something. Hide the call to answer it.")
        .font(.caption2).foregroundStyle(Color.watchAttention)
    }
  }
}
