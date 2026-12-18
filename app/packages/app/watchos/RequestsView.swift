import SwiftUI

// What the Bots wait on. A row opens the whole request; nothing is answered from the list.

/// The face of the Bot that asked, when the list still holds that Bot.
struct WatchAskFace: View {
  let ask: WatchAsk
  let bots: [WatchBot]
  let size: CGFloat

  var body: some View {
    if let bot = bots.first(where: { $0.key == ask.botKey }) {
      WatchBotFace(bot: bot, size: size)
    } else {
      WatchBotFace(look: WatchBotLook(kind: "none"),
                   initial: String(ask.botName.prefix(1)).uppercased(), state: "idle", size: size)
    }
  }
}

struct RequestsView: View {
  @ObservedObject var client: WatchClient
  @ScaledMetric private var faceSize: CGFloat = 36

  var body: some View {
    TimelineView(.periodic(from: .now, by: 15)) { _ in
      let snapshot = client.snapshot.flatMap { $0.isRetained() ? $0 : nil }
      let asks = (snapshot?.requests ?? []).filter { !$0.isExpired() }
      List {
        if let snapshot {
          SnapshotNotice(snapshot: snapshot, reachable: client.reachable)
          ForEach(asks) { ask in
            NavigationLink(value: WatchRoute.request(ask.id)) { row(ask, snapshot.bots ?? []) }
          }
          if let total = snapshot.requestsTotal, total > (snapshot.requests?.count ?? 0) {
            Text("\(total - (snapshot.requests?.count ?? 0)) more on iPhone.")
              .font(.footnote).foregroundStyle(.secondary)
          }
          if asks.isEmpty {
            VStack(spacing: 6) {
              Image(systemName: "checkmark.circle.fill").font(.largeTitle).foregroundStyle(Color.watchReady)
              Text("Nothing needs you").font(.headline)
              Text("Requests from your Bots appear here.")
                .font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
            }
            .frame(maxWidth: .infinity)
            .listRowBackground(Color.clear)
          }
        }
        Button("Refresh") { client.refresh() }.disabled(client.refreshing)
      }
    }
    .navigationTitle("Requests")
    .watchBackdrop()
  }

  private func row(_ ask: WatchAsk, _ bots: [WatchBot]) -> some View {
    HStack(spacing: 8) {
      WatchAskFace(ask: ask, bots: bots, size: faceSize)
      VStack(alignment: .leading, spacing: 2) {
        Text(ask.botName).font(.headline).lineLimit(1)
        Text(ask.title).font(.caption)
          .foregroundStyle(ask.allow || ask.deny ? Color.watchAttention : Color.secondary)
        Group {
          if let expiresAt = ask.expiresAt {
            Text("Expires in \(Date(timeIntervalSince1970: expiresAt / 1000), style: .relative)")
          } else if let sentence = ask.blockedSentence, !ask.deny {
            Text(sentence)
          } else {
            Text("\(ask.computer) · \(Date(timeIntervalSince1970: ask.askedAt / 1000), style: .relative)")
          }
        }
        .font(.caption2).foregroundStyle(.secondary).lineLimit(2)
      }
    }
    .accessibilityElement(children: .combine)
  }
}
