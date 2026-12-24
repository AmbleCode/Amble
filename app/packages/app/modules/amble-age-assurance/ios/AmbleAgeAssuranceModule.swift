import ExpoModulesCore
import UIKit
import DeclaredAgeRange
import PermissionKit
import StoreKit
import CryptoKit

public final class AmbleAgeAssuranceModule: Module {
  private var engine: AmbleAgeAssuranceEngine?

  @MainActor
  private func owner() -> AmbleAgeAssuranceEngine {
    if let engine { return engine }
    let owner = AmbleAgeAssuranceEngine {
      self.sendEvent("onAgeAssuranceChanged", [:])
    }
    engine = owner
    return owner
  }

  public func definition() -> ModuleDefinition {
    Name("AmbleAgeAssurance")
    Events("onAgeAssuranceChanged")
    AsyncFunction("checkAccess") { () async -> [String: String] in
      await self.owner().checkAccess()
    }
    AsyncFunction("requestConsent") { () async -> [String: String] in
      await self.owner().requestConsent()
    }
    AsyncFunction("checkBackgroundAccess") { () async -> [String: String] in
      await self.owner().checkBackgroundAccess()
    }
    OnDestroy {
      Task { @MainActor in
        self.engine?.dispose()
        self.engine = nil
      }
    }
  }
}

private struct AmbleAgePolicy: Decodable {
  struct Update: Decodable {
    let id: String
    let introducedBuild: String
    let description: String
  }
  let schemaVersion: Int
  let releaseVersion: String
  let enforcement: String
  let updates: [Update]
}

@MainActor
private final class AmbleAgeAssuranceEngine {
  private let changed: () -> Void
  private var responses: Task<Void, Never>?
  private var check: Task<[String: String], Never>?
  private var foreground: NSObjectProtocol?
  private var background: NSObjectProtocol?
  private var epoch = 0
  private var overlay: UIWindow?
  private weak var previousWindow: UIWindow?
  private var disposed = false
  private var requesting = false
  private var status = "checking"
  private var consentKey: String?
  private var update: AmbleAgePolicy.Update?
  private let defaults = UserDefaults.standard

  init(changed: @escaping () -> Void) {
    self.changed = changed
    if #available(iOS 26.2, *) {
      responses = Task { [weak self] in
        for await response in AskCenter.shared.responses(for: SignificantAppUpdateTopic.self) {
          guard let self, !self.disposed else { return }
          self.receive(response)
        }
      }
    }
    foreground = NotificationCenter.default.addObserver(
      forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main
    ) { [weak self] _ in
      Task { @MainActor in
        guard let self, !self.disposed, !self.requesting, self.check == nil else { return }
        self.status = "checking"
        self.changed()
        _ = await self.checkAccess()
        self.changed()
      }
    }
    background = NotificationCenter.default.addObserver(
      forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main
    ) { [weak self] _ in
      Task { @MainActor in self?.retireCheck() }
    }
  }

  private func retireCheck() {
    epoch += 1
    check?.cancel()
    check = nil
    status = "checking"
    consentKey = nil
    update = nil
    releaseInput()
  }

  func dispose() {
    disposed = true
    retireCheck()
    responses?.cancel()
    check?.cancel()
    if let foreground { NotificationCenter.default.removeObserver(foreground) }
    if let background { NotificationCenter.default.removeObserver(background) }
    releaseInput()
  }

  func checkAccess() async -> [String: String] {
    if let check { return await check.value }
    let current = epoch
    let task = Task { await evaluate(epoch: current) }
    check = task
    let result = await task.value
    if current == epoch { check = nil }
    return result
  }

  private func isCurrent(_ current: Int) -> Bool {
    !disposed && current == epoch && !Task.isCancelled
  }

  private func evaluate(epoch current: Int) async -> [String: String] {
    guard isCurrent(current) else { return ["status": "checking"] }
    guard #available(iOS 26.2, *) else { return finish("unsupported-os") }
    blockInput()
    do {
      // Check Apple's current account/region signal before any age request.
      let eligible = try await AgeRangeService.shared.isEligibleForAgeFeatures
      guard isCurrent(current) else { return ["status": "checking"] }
      guard eligible else {
        consentKey = nil
        update = nil
        return finish("not-required")
      }
      guard let policyText = Bundle.main.object(forInfoDictionaryKey: "AmbleAgeAssurancePolicy") as? String,
            let policyData = policyText.data(using: .utf8) else { return finish("unavailable") }
      let policy = try JSONDecoder().decode(AmbleAgePolicy.self, from: policyData)
      guard policy.schemaVersion == 1,
            policy.enforcement == "apple-regulated-regions",
            policy.releaseVersion == Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String
      else { return finish("unavailable") }

      var parentRequired = true
      var adultRequired = false
      if #available(iOS 26.4, *) {
        let features = try await AgeRangeService.shared.requiredRegulatoryFeatures
        guard isCurrent(current) else { return ["status": "checking"] }
        parentRequired = features.contains(.significantAppChangeRequiresParentalConsent)
        adultRequired = features.contains(.significantAppChangeRequiresAdultNotification)
      }
      guard let presenter = overlay?.rootViewController else { return finish("unavailable") }
      let response = try await AgeRangeService.shared.requestAgeRange(ageGates: 13, 16, 18, in: presenter)
      guard isCurrent(current) else { return ["status": "checking"] }
      guard case let .sharing(age) = response else { return finish("unavailable") }
      let minor = age.upperBound.map { $0 < 18 } ?? false
      let adult = age.lowerBound.map { $0 >= 18 } ?? false
      guard minor || adult else { return finish("unavailable") }
      guard (minor && parentRequired) || (adult && adultRequired), !policy.updates.isEmpty else {
        consentKey = nil
        update = nil
        return finish("ready")
      }
      // StoreKit's verified download identity prevents transferring one Apple
      // account's consent to another. Only an app-scoped hash is saved locally.
      let transactionResult = try await AppTransaction.shared
      guard isCurrent(current) else { return ["status": "checking"] }
      guard case let .verified(transaction) = transactionResult else { return finish("unavailable") }
      let scope = SHA256.hash(data: Data(transaction.appTransactionID.utf8))
        .map { String(format: "%02x", $0) }.joined()
      let candidate = policy.updates.first {
        transaction.originalAppVersion.compare($0.introducedBuild, options: .numeric) == .orderedAscending
          && !defaults.bool(forKey: "\(keyForUpdate($0, scope: scope)).approved")
      }
      guard let candidate else { return finish("ready") }
      update = candidate
      consentKey = keyForUpdate(candidate, scope: scope)
      if adult {
        guard confirmedAdult(age) else { return finish("verification-required") }
        return finish("adult-acknowledgement-required")
      }
      if defaults.bool(forKey: "\(consentKey!).denied") { return finish("denied") }
      if defaults.data(forKey: "\(consentKey!).question") != nil { return finish("pending") }
      return finish("parental-consent-required")
    } catch {
      // Do not expose Apple's errors, age values, identifiers or account details.
      guard isCurrent(current) else { return ["status": "checking"] }
      return finish("unavailable")
    }
  }

  private func keyForUpdate(_ update: AmbleAgePolicy.Update, scope: String) -> String {
    let content = SHA256.hash(data: Data("\(update.introducedBuild):\(update.description)".utf8))
      .map { String(format: "%02x", $0) }.joined()
    return "amble.age-consent.\(scope).\(update.id).\(content)"
  }

  @available(iOS 26.2, *)
  private func confirmedAdult(_ age: AgeRangeService.AgeRange) -> Bool {
    if #available(iOS 26.5, *) { return age.ageRangeDeclaration == .confirmed }
    guard let declaration = age.ageRangeDeclaration else { return false }
    switch declaration {
    case .paymentChecked, .governmentIDChecked, .checkedByOtherMethod,
         .guardianPaymentChecked, .guardianGovernmentIDChecked, .guardianCheckedByOtherMethod:
      return true
    default: return false
    }
  }

  func requestConsent() async -> [String: String] {
    guard !requesting, !disposed else { return ["status": status] }
    requesting = true
    defer { requesting = false }
    _ = await checkAccess()
    let current = epoch
    guard #available(iOS 26.2, *), let update, let key = consentKey else {
      return ["status": status]
    }
    let currentStatus = status
    guard ["adult-acknowledgement-required", "parental-consent-required", "denied", "pending"].contains(currentStatus) else {
      return ["status": status]
    }
    blockInput()
    do {
      if currentStatus == "adult-acknowledgement-required" {
        guard #available(iOS 26.4, *), let scene = overlay?.windowScene else { return finish("unavailable") }
        try await AgeRangeService.shared.showSignificantUpdateAcknowledgment(in: scene, updateDescription: update.description)
        guard isCurrent(current), consentKey == key else { return ["status": "checking"] }
        defaults.set(true, forKey: "\(key).approved")
        return await evaluate(epoch: current)
      }
      let question: PermissionQuestion<SignificantAppUpdateTopic>
      if currentStatus == "pending", let data = defaults.data(forKey: "\(key).question") {
        question = try JSONDecoder().decode(PermissionQuestion<SignificantAppUpdateTopic>.self, from: data)
      } else {
        question = PermissionQuestion(significantAppUpdateTopic: SignificantAppUpdateTopic(description: update.description))
      }
      let encoded = try JSONEncoder().encode(question)
      guard isCurrent(current), UIApplication.shared.applicationState == .active,
            let presenter = overlay?.rootViewController else { return finish("unavailable") }
      // Persist before dispatch so responses survive process termination. Sending
      // the question does not grant access; only its matching approval does.
      defaults.set(encoded, forKey: "\(key).question")
      defaults.removeObject(forKey: "\(key).denied")
      do {
        try await AskCenter.shared.ask(question, in: presenter)
      } catch {
        defaults.removeObject(forKey: "\(key).question")
        throw error
      }
      guard isCurrent(current) else { return ["status": "checking"] }
      return await evaluate(epoch: current)
    } catch {
      guard isCurrent(current) else { return ["status": "checking"] }
      return finish("unavailable")
    }
  }

  // Eligibility only: no window, no question and no saved state, so it can answer while the
  // app is in the background. An eligible account is refused until the foreground gate runs.
  func checkBackgroundAccess() async -> [String: String] {
    guard !disposed else { return ["status": "unavailable"] }
    guard #available(iOS 26.2, *) else { return ["status": "unsupported-os"] }
    do {
      let eligible = try await AgeRangeService.shared.isEligibleForAgeFeatures
      return ["status": eligible ? "unavailable" : "not-required"]
    } catch {
      return ["status": "unavailable"]
    }
  }

  @available(iOS 26.2, *)
  private func receive(_ response: PermissionResponse<SignificantAppUpdateTopic>) {
    // Match the complete saved question, including scope and update. Old or
    // unrelated questions cannot acknowledge another account or newer update.
    for (key, value) in defaults.dictionaryRepresentation() where key.hasPrefix("amble.age-consent.") && key.hasSuffix(".question") {
      guard let data = value as? Data,
            let question = try? JSONDecoder().decode(PermissionQuestion<SignificantAppUpdateTopic>.self, from: data),
            question.id == response.question.id,
            question.topic.description == response.question.topic.description else { continue }
      let base = String(key.dropLast(".question".count))
      let approved = response.choice.answer == .approval
      defaults.set(approved, forKey: "\(base).approved")
      defaults.set(!approved, forKey: "\(base).denied")
      defaults.removeObject(forKey: key)
      changed()
      return
    }
  }

  private func finish(_ next: String) -> [String: String] {
    status = disposed ? "unavailable" : next
    if !["ready", "not-required", "unsupported-os"].contains(status) {
      previousWindow?.endEditing(true)
      // A native preview or other presented screen cannot remain interactive
      // behind the React gate. Normal dismissal preserves its owning lifecycle.
      previousWindow?.rootViewController?.presentedViewController?.dismiss(animated: false)
    }
    releaseInput()
    return ["status": status]
  }

  private func blockInput() {
    guard overlay == nil, !disposed,
          let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
            .first(where: { $0.activationState == .foregroundActive }),
          let window = scene.windows.first(where: { $0.isKeyWindow }) else { return }
    previousWindow = window
    let blocker = UIWindow(windowScene: scene)
    blocker.windowLevel = .alert + 1
    let controller = UIViewController()
    controller.view.backgroundColor = .systemBackground
    // Passive authority checks use the same mark as startup, without an access popup.
    let resourceURL = Bundle.main.url(forResource: "AmbleAgeAssuranceResources", withExtension: "bundle")
    let resourceBundle = resourceURL.flatMap { Bundle(url: $0) }
    let image = UIImage(named: "amble-symbol", in: resourceBundle, compatibleWith: nil)
    let mark = UIImageView(image: image?.withRenderingMode(.alwaysTemplate))
    mark.tintColor = .label
    mark.contentMode = .scaleAspectFit
    mark.accessibilityLabel = "Loading Amble"
    mark.isAccessibilityElement = true
    mark.translatesAutoresizingMaskIntoConstraints = false
    controller.view.addSubview(mark)
    NSLayoutConstraint.activate([
      mark.centerXAnchor.constraint(equalTo: controller.view.centerXAnchor),
      mark.centerYAnchor.constraint(equalTo: controller.view.centerYAnchor),
      mark.widthAnchor.constraint(equalToConstant: 96),
      mark.heightAnchor.constraint(equalToConstant: 96)
    ])
    blocker.rootViewController = controller
    overlay = blocker
    blocker.makeKeyAndVisible()
  }

  private func releaseInput() {
    overlay?.isHidden = true
    overlay = nil
    previousWindow?.makeKey()
    previousWindow = nil
  }
}
