// UNVERIFIED: written without a Mac or Xcode; not compiled, not run on a watch.
//
// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit),
// Shared/WatchVoice/WatchJobStarts.swift at 984a5f49932350b77a251529fd91bf327e6fd1bb.
// Modified by Amble: the outcome type is Amble's own (a job is a message to a Bot's chat that the
// computer answers as accepted or refused, over the Watch's own session), the request id is a
// plain UUID, and the counters for Hermes' job slots are not kept.
//
// A start belongs to one call and one grant. A transport timeout spends a possible job slot, but isn't a
// receipt. Never infer a match from a title, the number of running jobs or the most recent unrelated
// news item.
import Foundation

/// How the computer answered one job start, or did not.
enum WatchCallOutcome: Equatable {
  /// The computer took custody of the message (`send_agent_message_response.accepted`).
  case accepted
  /// The computer refused before doing anything, with its bounded code.
  case refused(code: String)
  case timedOut
  /// The link failed. `sent` is whether the request had already left the Watch.
  case unavailable(sent: Bool)

  /// Only a refusal or an unsent request rules out a side effect.
  var startUnconfirmed: Bool {
    switch self {
    case .accepted, .refused: return false
    case .timedOut: return true
    case .unavailable(let sent): return sent
    }
  }
}

struct WatchJobStarts {
  struct Request: Equatable {
    let grant: String
    let rid: String
    let words: String
    let retry: Bool
  }

  private(set) var attempts = 0
  private(set) var accepted = 0
  private(set) var uncertain = 0
  private(set) var outstanding = Set<String>()
  private var pending = Set<String>()
  private var latest: Request?
  private var unresolvedWords: [String: String] = [:]
  var reserved: Int { accepted + outstanding.union(pending).count }
  var unconfirmed: Bool { !outstanding.isEmpty }

  // Check the user's own words, never a model's rewritten instructions. Only the latest unresolved request
  // can be retried. Never carry its identity over to a renewed grant (a different replay boundary).
  func needsCheck(_ words: String?) -> Bool {
    guard unconfirmed || !pending.isEmpty else { return false }
    guard let words, !words.isEmpty else { return true }
    return Self.retryWords(words) || unresolvedWords.values.contains(Self.normalized(words))
  }

  static func retryWords(_ words: String) -> Bool {
    // Whole commands only: "retry that" is not "retry the test tomorrow".
    let phrase = words.lowercased().split { !$0.isLetter && !$0.isNumber }.joined(separator: " ")
    let opener = #"^(?:amble )?(?:(?:can|could|would|will) you )?(?:please )?"#
    let action = #"(?:(?:retry|re try|resend|resubmit)(?: it| that| the job| the request)?|(?:try|run|send|submit|do|check) (?:it |that |this |the job |the request |that job )?(?:again|once more|one more time)|give (?:it|that) another (?:try|go))"#
    if phrase.range(of: opener + action + #"(?: please)?$"#, options: .regularExpression) != nil { return true }
    return ["再试", "再试一次", "重试", "再試", "再試一次", "もう一度", "다시", "noch mal", "nochmal", "réessaie",
            "de nuevo", "outra vez", "di nuovo", "ещё раз", "еще раз", "tekrar", "coba lagi", "ponownie"].contains(phrase)
  }

  private static func normalized(_ words: String) -> String {
    let trim = CharacterSet.whitespacesAndNewlines.union(.punctuationCharacters)
    return words.trimmingCharacters(in: trim).lowercased()
  }

  mutating func begin(grant: String, spoken: String?, words: String) -> Request {
    let request = Request(grant: grant, rid: UUID().uuidString.lowercased(), words: words, retry: false)
    latest = Request(grant: grant, rid: request.rid, words: "", retry: true)
    // The job text can be rewritten, routed, clipped or carry a marked transcript. Compare speech with
    // speech, never with that envelope.
    if let spoken { unresolvedWords[request.rid] = Self.normalized(spoken) }
    pending.insert(request.rid)
    attempts += 1
    return request
  }

  mutating func retry(grant: String) -> Request? {
    guard let latest, latest.grant == grant, pending.isEmpty, outstanding == [latest.rid] else { return nil }
    pending.insert(latest.rid)
    attempts += 1
    return latest
  }

  /// `accepted` confirms the computer has the message, not that an agent finished anything. A failed
  /// receipt check says nothing about the original dispatch. Returns true when the start is unconfirmed.
  @discardableResult
  mutating func finish(_ request: Request, _ outcome: WatchCallOutcome) -> Bool {
    guard pending.remove(request.rid) != nil else { return false }
    if outcome.startUnconfirmed {
      uncertain += 1
      outstanding.insert(request.rid)
      return true
    }
    if outcome == .accepted { accepted += 1 }
    outstanding.remove(request.rid)
    unresolvedWords[request.rid] = nil
    if latest?.rid == request.rid { latest = nil }
    return false
  }

  static let warning = "The job's start is unconfirmed. It may already be running. Check the chat before starting another copy."
}
