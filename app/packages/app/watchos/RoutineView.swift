// One routine: when it runs next, how the last run went, and Run now after a confirmation.
// Routines are made and changed on the iPhone or a computer.
// A list of actions that are each confirmed before they run follows the Home Assistant iOS
// watch app (Apache-2.0); no code is copied from it.
import SwiftUI

struct WatchRoutineNext: View {
  let paused: Bool
  let nextRunAt: Double?

  var body: some View {
    Group {
      if paused {
        Text("Paused")
      } else if let next = nextRunAt {
        Text("Next \(Date(timeIntervalSince1970: next / 1000), format: .dateTime.weekday().hour().minute())")
      }
    }
    .font(.caption2).foregroundStyle(.secondary)
  }
}

struct RoutineView: View {
  @ObservedObject var client: WatchClient
  let botKey: String
  let routineId: String
  @State private var confirming = false

  var body: some View {
    TimelineView(.periodic(from: .now, by: 15)) { _ in
      let snapshot = client.snapshot.flatMap { $0.isRetained() ? $0 : nil }
      let bot = snapshot?.bots?.first { $0.key == botKey }
      List {
        if let bot, let routine = client.routineDetails[routineId] {
          content(bot, routine)
        } else {
          Text(client.routineFeedback[routineId] ?? "Reading this routine…").font(.footnote)
          Button("Try again") { if let bot { client.openRoutine(bot, routineId) } }
            .disabled(bot == nil || !client.reachable)
        }
      }
      .task(id: snapshot?.sessionId) {
        if let bot { client.openRoutine(bot, routineId) }
      }
    }
    .navigationTitle("Routine")
    .watchBackdrop()
  }

  @ViewBuilder private func content(_ bot: WatchBot, _ routine: WatchRoutineDetail) -> some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(routine.name).font(.headline).privacySensitive()
      Text("\(bot.name) · \(routine.computer)").font(.caption2).foregroundStyle(.secondary)
      WatchRoutineNext(paused: routine.paused, nextRunAt: routine.nextRunAt)
    }
    .listRowBackground(Color.clear)
    lastRun(routine)

    let unconfirmed = client.routineUnconfirmed.contains(routineId)
    let sending = client.routineRunning.contains(routineId)
    Button {
      confirming = true
    } label: {
      Label(sending ? "Starting…" : routine.running ? "Running" : "Run now", systemImage: "play.fill")
        .frame(maxWidth: .infinity)
    }
    .disabled(routine.running || sending || unconfirmed || !client.canAct)
    .confirmationDialog("Run “\(routine.name)” now?", isPresented: $confirming, titleVisibility: .visible) {
      Button("Run now") { client.runRoutine(bot, routineId) }
      Button("Cancel", role: .cancel) {}
    }
    if unconfirmed || routine.running {
      Button("Check runs") { client.openRoutine(bot, routineId) }.disabled(!client.reachable)
    }
    if let feedback = client.routineFeedback[routineId] {
      Text(feedback).font(.footnote).accessibilityAddTraits(.updatesFrequently)
    }
    Text("Change routines on your iPhone or computer.")
      .font(.caption2).foregroundStyle(.secondary).listRowBackground(Color.clear)
  }

  @ViewBuilder private func lastRun(_ routine: WatchRoutineDetail) -> some View {
    if let run = routine.lastRun {
      let when = Date(timeIntervalSince1970: run.at / 1000)
      switch run.status {
      case "succeeded": Label("Last run worked, \(when, style: .relative) ago", systemImage: "checkmark.circle")
      case "failed":
        Label("Last run failed, \(when, style: .relative) ago", systemImage: "xmark.circle")
          .foregroundStyle(Color.watchError)
      default: Label("Running since \(when, style: .time)", systemImage: "hourglass")
      }
    } else {
      Text("It has not run yet.").font(.footnote)
    }
  }
}
