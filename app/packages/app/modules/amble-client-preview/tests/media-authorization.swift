import Foundation

private let origin = URL(string: "https://127.0.0.1:43210")!
private var assertions = 0
private func check(_ condition: @autoclosure () -> Bool, _ label: String) {
  assertions += 1
  precondition(condition(), label)
}
private final class Fixture {
  var active = true
  var consent: ((Bool) -> Void)?
  var system: ((Bool) -> Void)?
  var resources: [[PreviewMediaResource]] = []
  var osRequests: [PreviewMediaResource] = []
  var replies: [Bool] = []
  var denied = 0
  var granted = 0
  lazy var owner = PreviewMediaAuthorization(origin: origin, ports: .init(
    active: { [unowned self] in self.active },
    consent: { [unowned self] resources, reply in self.resources.append(resources); self.consent = reply },
    cancelConsent: { [unowned self] in self.consent = nil },
    systemPermission: { [unowned self] resource, reply in self.osRequests.append(resource); self.system = reply },
    granted: { [unowned self] in self.granted += 1 },
    denied: { [unowned self] in self.denied += 1 }
  ))
  func request(_ resources: [PreviewMediaResource] = [.camera], candidate: URL = origin, frame: URL = origin) {
    owner.request(origin: candidate, frameOrigin: frame, resources: resources) { [unowned self] in self.replies.append($0) }
  }
}

@main struct MediaAuthorizationTests {
  static func main() {
    for resource in PreviewMediaResource.allCases {
      let f = Fixture(); f.request([resource])
      check(f.resources == [[resource]], "native declaration shown exactly")
      check(f.osRequests.isEmpty && f.replies.isEmpty, "no OS request before consent")
      f.consent?(true)
      check(f.osRequests == [resource], "only consented resource reaches OS")
      check(f.replies.isEmpty, "no grant before OS result")
      f.system?(true)
      check(f.replies == [true] && f.granted == 1 && f.owner.hasGrantedMedia, "consent plus OS grant succeeds")
    }
    let both = Fixture(); both.request([.camera, .microphone]); both.consent?(true)
    check(both.osRequests == [.camera], "system prompts are sequential")
    both.system?(true)
    check(both.osRequests == [.camera, .microphone] && both.replies.isEmpty, "both resources required")
    both.system?(false)
    check(both.replies == [false] && !both.owner.hasGrantedMedia, "partial OS permission denies combined WebKit request")

    let denied = Fixture(); denied.request(); denied.consent?(false)
    check(denied.replies == [false] && denied.osRequests.isEmpty, "explicit denial reaches no OS capability")
    check(denied.denied == 1 && denied.granted == 0, "denial is diagnosed")

    for url in ["http://127.0.0.1:43210", "https://127.0.0.1:43211", "https://localhost:43210", "https://127.0.0.1.evil.test:43210", "https://user@127.0.0.1:43210", "https://127.0.0.1:43210/path", "https://127.0.0.1:43210?x=1", "https://127.0.0.1:43210#x"] {
      let candidate = URL(string: url)!
      let a = Fixture(); a.request(candidate: candidate)
      check(a.replies == [false] && a.resources.isEmpty, "wrong request origin denied")
      let b = Fixture(); b.request(frame: candidate)
      check(b.replies == [false] && b.resources.isEmpty, "wrong frame origin denied")
    }
    for resources: [PreviewMediaResource] in [[], [.camera, .camera], [.camera, .microphone, .camera]] {
      let f = Fixture(); f.request(resources)
      check(f.replies == [false] && f.resources.isEmpty, "empty, duplicate and oversized declarations denied")
    }
    let inactive = Fixture(); inactive.active = false; inactive.request()
    check(inactive.replies == [false] && inactive.resources.isEmpty, "hidden viewer cannot prompt")

    let cancelled = Fixture(); cancelled.request(); let lateConsent = cancelled.consent
    cancelled.owner.cancel(); lateConsent?(true)
    check(cancelled.replies == [false] && cancelled.osRequests.isEmpty, "late consent cannot survive departure")
    cancelled.owner.cancel()
    check(cancelled.replies == [false], "reply resolves once")

    let staleOS = Fixture(); staleOS.request([.camera, .microphone]); staleOS.consent?(true)
    let oldSystem = staleOS.system
    staleOS.owner.cancel(); staleOS.request()
    check(staleOS.replies == [false, false], "pending OS request blocks another request after cancel")
    oldSystem?(true)
    check(staleOS.osRequests == [.camera] && staleOS.granted == 0, "stale OS grant cannot start microphone or commit")
    staleOS.request([.microphone]); staleOS.consent?(true); staleOS.system?(true)
    check(staleOS.replies == [false, false, true], "explicit retry works after old OS request finishes")

    let overlapping = Fixture(); overlapping.request(); overlapping.request([.microphone])
    check(overlapping.replies == [false] && overlapping.resources == [[.camera]], "concurrent request denied without replacing prompt")
    overlapping.consent?(true); overlapping.system?(true)
    check(overlapping.replies == [false, true], "original request still owns its result")

    let lost = Fixture(); lost.request(); lost.consent?(true); lost.active = false; lost.system?(true)
    check(lost.replies == [false] && !lost.owner.hasGrantedMedia, "background or authorization loss denies in-flight result")

    let deviceA = Fixture(); let deviceB = Fixture()
    deviceA.request(); deviceA.consent?(true); deviceA.system?(true)
    deviceB.request()
    check(deviceB.replies.isEmpty && deviceB.osRequests.isEmpty && !deviceB.owner.hasGrantedMedia, "grants never transfer across viewer or device owners")
    deviceA.owner.cancel()
    check(deviceA.owner.hasGrantedMedia, "teardown remembers that a granted WebView must be discarded")

    let reused = Fixture(); reused.request(); reused.consent?(true); reused.system?(true)
    reused.request([.microphone])
    check(reused.replies == [true] && reused.resources == [[.camera], [.microphone]], "previous OS grant does not substitute for new resource consent")
    reused.consent?(false)
    check(reused.osRequests == [.camera] && reused.replies == [true, false], "new resource denial never reaches OS")

    var applicationActive = true
    let prompt = PreviewMediaSystemPrompt(active: { applicationActive })
    var osReply: ((Bool) -> Void)?
    var results: [Bool] = []
    prompt.request(operation: { osReply = $0 }, reply: { results.append($0) })
    check(prompt.waiting && results.isEmpty, "OS prompt owns its pending state")
    applicationActive = false; osReply?(true)
    check(prompt.waiting && results.isEmpty, "OS success while inactive cannot release grant")
    prompt.becameActive()
    check(results.isEmpty, "activation callback alone does not fabricate active state")
    prompt.request(operation: { _ in preconditionFailure("overlapping OS request") }, reply: { results.append($0) })
    check(results == [false], "second OS prompt denied until previous result delivered")
    applicationActive = true; prompt.becameActive(); prompt.becameActive(); osReply?(false)
    check(results == [false, true] && !prompt.waiting, "foreground drains the OS reply exactly once")
    prompt.request(operation: { $0(false) }, reply: { results.append($0) })
    check(results == [false, true, false] && !prompt.waiting, "synchronous denial releases OS gate")
    let start = Date(timeIntervalSince1970: 1_000)
    var departure = PreviewDeparture()
    check(!departure.pending && !departure.active(now: start), "no departure means ordinary leaving")
    check(departure.begin(now: start) && !departure.begin(now: start), "one owned departure at a time")
    check(departure.active(now: start.addingTimeInterval(179)), "departure owned inside its limit")
    check(!departure.active(now: start.addingTimeInterval(180)) && departure.pending, "departure expires at its limit")
    departure.end()
    check(!departure.pending && departure.begin(now: start), "an ended departure can be replaced")

    for allowed in [false, true] {
      for access in [false, true] {
        for onScreen in [false, true] {
          for lost in [false, true] {
            for departing in [false, true] {
              check(PreviewContactHold.eligible(allowed: allowed, deviceAccess: access, onScreen: onScreen, accessLost: lost, departing: departing)
                == (allowed && access && onScreen && !lost && !departing), "hold needs opt-in, device access, a visible viewer, no denial and no owned departure")
            }
          }
        }
      }
    }
    var hold = PreviewContactHold()
    check(!hold.held && !hold.restore(generation: 1, now: start), "nothing to restore without a hold")
    hold.begin(generation: 4, lostAt: start)
    check(hold.held && hold.remaining(now: start.addingTimeInterval(10)) == 50, "limit counts from lost contact")
    check(!hold.restore(generation: 3, now: start.addingTimeInterval(20)) && hold.held, "stale authorization cannot restore")
    check(!hold.expired(now: start.addingTimeInterval(59)) && hold.expired(now: start.addingTimeInterval(60)), "sixty second limit")
    check(!hold.restore(generation: 4, now: start.addingTimeInterval(60)) && hold.held, "late authorization cannot restore")
    check(hold.restore(generation: 4, now: start.addingTimeInterval(59)) && !hold.held, "fresh authorization restores once")
    check(!hold.restore(generation: 4, now: start.addingTimeInterval(59)), "restore is single use")
    hold.begin(generation: 5, lostAt: start); hold.end()
    check(!hold.held && !hold.expired(now: start.addingTimeInterval(61)), "leaving ends the hold")

    var place = PreviewLocationPolicy(origin: origin)
    check(!place.hasGrantedLocation, "location starts unasked for each viewer")
    for url in ["https://127.0.0.1:43211", "http://127.0.0.1:43210", "https://localhost:43210", "https://127.0.0.1:43210/path", "https://127.0.0.1:43210?x=1", "https://user@127.0.0.1:43210"] {
      let candidate = URL(string: url)!
      var deniedPolicy = PreviewLocationPolicy(origin: origin)
      let denied = deniedPolicy.begin(candidate: candidate, canPrompt: true, canReuse: true)
      check(denied == PreviewLocationPolicy.deny, "wrong location origin denied")
    }
    check(place.begin(candidate: origin, canPrompt: false, canReuse: true) == PreviewLocationPolicy.deny, "hidden viewer cannot prompt for location")
    let asked = place.begin(candidate: URL(string: "https://127.0.0.1:43210/")!, canPrompt: true, canReuse: true)
    check(asked > 0, "interactive viewer gets one location prompt")
    check(place.begin(candidate: origin, canPrompt: true, canReuse: true) == PreviewLocationPolicy.deny, "concurrent location prompt denied")
    check(!place.grant(asked, allowed: false, active: true) && !place.hasGrantedLocation, "denied location consent never grants")
    place.cancel()
    check(!place.grant(asked, allowed: true, active: true) && !place.hasGrantedLocation, "cancelled location prompt cannot grant")
    let nextPlace = place.begin(candidate: origin, canPrompt: true, canReuse: true)
    check(place.current(nextPlace, active: true) && !place.current(nextPlace, active: false), "location grant needs the current interactive request")
    check(!place.grant(nextPlace, allowed: true, active: false) && !place.hasGrantedLocation, "inactive location grant denied")
    check(place.grant(nextPlace, allowed: true, active: true) && place.hasGrantedLocation, "consent plus OS grant succeeds")
    check(place.begin(candidate: origin, canPrompt: false, canReuse: true) == PreviewLocationPolicy.reuse, "this viewer reuses its own location answer")
    check(place.begin(candidate: origin, canPrompt: true, canReuse: false) == PreviewLocationPolicy.deny, "a hidden viewer cannot reuse location")
    place.cancel()
    check(place.hasGrantedLocation, "teardown remembers that a granted document must be discarded")
    check(!PreviewLocationPolicy(origin: origin).hasGrantedLocation, "location grants never transfer across viewers")
    print("PASS \(assertions) native media authorization and retention assertions")
  }
}
