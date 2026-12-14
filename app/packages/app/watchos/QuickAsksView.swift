import SwiftUI

// The sentences written on the iPhone. Choosing one only fills the note: the same review screen
// shows who it goes to, and nothing is sent without Send.

struct QuickAsksView: View {
  @ObservedObject var client: WatchClient
  let botKey: String
  @State private var reviewing = false

  var body: some View {
    TimelineView(.periodic(from: .now, by: 15)) { _ in
      let snapshot = client.snapshot.flatMap { $0.isRetained() ? $0 : nil }
      let bot = snapshot?.bots?.first { $0.key == botKey }
      let conversation = bot?.chat?.conversationId ?? ""
      List {
        if let bot, !conversation.isEmpty, let asks = snapshot?.quickAsks, !asks.isEmpty {
          ForEach(Array(asks.enumerated()), id: \.offset) { _, ask in
            Button {
              choose(ask, conversation)
            } label: {
              Text(ask).privacySensitive()
            }
          }
          Button {
            reviewing = true
          } label: {
            Label("Type or scribble", systemImage: "keyboard")
          }
          Text("To \(bot.name). You check it before it is sent.")
            .font(.caption2).foregroundStyle(.secondary).listRowBackground(Color.clear)
        } else {
          Text("Write quick asks in Amble's Watch settings on your iPhone.").font(.footnote)
        }
      }
    }
    .navigationTitle("Quick asks")
    .navigationDestination(isPresented: $reviewing) {
      NoteView(client: client, botKey: botKey)
    }
    .watchBackdrop()
  }

  private func choose(_ ask: String, _ conversation: String) {
    let draft = client.draft(conversation)
    // A note whose delivery is unconfirmed is left as it is; the review screen says so.
    if draft.sent { client.newNote(conversation) }
    if draft.sent || !draft.attempted { client.edit(conversation, text: ask) }
    reviewing = true
  }
}
