// Allow waits until the end of the request has been on screen. The lazy stack with a marker
// after the text is adapted from Tapapprove's RequestView (MIT, Copyright (c) 2026 Omer Saleem).
import SwiftUI

/// One request in full. Double Tap is bound to nothing here.
struct RequestDetailView: View {
  @ObservedObject var client: WatchClient
  let askId: String
  @Environment(\.dismiss) private var dismiss
  /// The request as first read, so its outcome can still be shown after it leaves the list.
  @State private var shown: WatchAsk?
  @State private var seenEnd = false
  @State private var confirmAllow = false
  @ScaledMetric private var faceSize: CGFloat = 56

  var body: some View {
    TimelineView(.periodic(from: .now, by: 5)) { _ in
      let live = client.snapshot?.requests?.first { $0.id == askId }
      ScrollView {
        if let outcome = client.askOutcomes[askId] {
          outcomeView(outcome)
        } else if let live, !live.isExpired() {
          detail(live)
        } else {
          Text(shown?.isExpired() == true ? "This request ran out."
               : "This request was answered or changed. Check on your iPhone.")
            .font(.footnote).multilineTextAlignment(.center)
          Button("Done") { dismiss() }
        }
      }
      .onAppear { if shown == nil { shown = live } }
    }
    .navigationTitle("Request")
    .watchBackdrop()
    .confirmationDialog("Allow this request once?", isPresented: $confirmAllow, titleVisibility: .visible) {
      Button("Allow once") {
        if let ask = client.snapshot?.requests?.first(where: { $0.id == askId }) {
          client.answer(ask, decision: "allow")
        }
      }
    } message: { Text("It runs on your computer. This does not allow future requests.") }
  }

  @ViewBuilder private func detail(_ ask: WatchAsk) -> some View {
    let sending = client.askSending.contains(ask.id)
    LazyVStack(spacing: 8) {
      VStack(spacing: 4) {
        WatchAskFace(ask: ask, bots: client.snapshot?.bots ?? [], size: faceSize)
        Text(ask.botName).font(.headline).multilineTextAlignment(.center)
        Text(ask.title).font(.caption).foregroundStyle(Color.watchAttention)
      }
      .accessibilityElement(children: .combine)
      Text(ask.command ?? ask.summary)
        .font(ask.command == nil ? .footnote : .system(.caption, design: .monospaced))
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(8)
        .background(WatchCard())
        .privacySensitive()
      Text([ask.computer, ask.project ?? ""].filter { !$0.isEmpty }.joined(separator: " · ")
           + (ask.commandRedacted == true ? ". Secrets are hidden." : ""))
        .font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
      if let expiresAt = ask.expiresAt {
        Text("Expires in \(Date(timeIntervalSince1970: expiresAt / 1000), style: .relative)")
          .font(.caption2).foregroundStyle(.secondary)
      }
      if let sentence = ask.blockedSentence {
        Text(sentence).font(.footnote).foregroundStyle(Color.watchAttention).multilineTextAlignment(.center)
      }
      // Lazy stack: this appears only once the reader reaches the end of the text.
      Color.clear.frame(height: 1).onAppear { seenEnd = true }
      if ask.allow || ask.deny {
        Button { confirmAllow = true } label: {
          Label(sending ? "Sending…" : "Allow once", systemImage: ask.canAllow ? "checkmark" : "lock.fill")
            .frame(maxWidth: .infinity)
        }
        .tint(Color.watchReady)
        .disabled(!ask.canAllow || !seenEnd || sending || !client.canAct)
        Button(role: .destructive) { client.answer(ask, decision: "deny") } label: {
          Label("Deny", systemImage: "xmark").frame(maxWidth: .infinity)
        }
        .disabled(!ask.deny || sending || !client.canAct)
      }
      if !client.canAct { Text("Open Amble on your iPhone to answer.").font(.footnote) }
      if let feedback = client.askFeedback[ask.id] {
        Text(feedback).font(.footnote).accessibilityAddTraits(.updatesFrequently)
      }
    }
  }

  private func outcomeView(_ outcome: WatchAskOutcome) -> some View {
    VStack(spacing: 8) {
      Image(systemName: outcome == .unconfirmed ? "exclamationmark.triangle.fill"
            : outcome == .allowed ? "checkmark.circle.fill" : "xmark.circle.fill")
        .font(.largeTitle)
        .foregroundStyle(outcome == .unconfirmed ? Color.watchAttention
                         : outcome == .allowed ? Color.watchReady : Color.watchError)
      Text(outcome == .unconfirmed ? "Not confirmed" : outcome == .allowed ? "Allowed once" : "Denied")
        .font(.headline)
      if outcome == .unconfirmed {
        Text("Check this request on your iPhone. Amble will not send it again.")
          .font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
      }
      Button("Done") { dismiss() }
    }
    .frame(maxWidth: .infinity)
  }
}
