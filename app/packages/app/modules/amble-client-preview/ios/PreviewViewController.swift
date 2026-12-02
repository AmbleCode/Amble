import UIKit
import WebKit
import Security

/// Generated content runs in WebKit's content process with a fresh, nonpersistent data store.
/// No script message handler, injected app runtime, credential or file URL is exposed to it.
final class PreviewViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, UIGestureRecognizerDelegate {
  let origin: URL
  let initialURL: URL
  private let server: PreviewIdentity
  private let client: PreviewIdentity
  private let workspaceTools: Bool
  private let label: String
  private var browser: WKWebView?
  private var media: PreviewMediaPermissions?
  private var location: PreviewLocationPermissions?
  private var uploads: PreviewFileUploads?
  private var contactHeld = false
  /// The app learned that the host denied access; cleared only by fresh authorization.
  private(set) var accessLost = false
  private var authentication: PreviewAuthenticationUi?
  var onAuthentication: ((String, String, String?) -> Void)?
  var authenticationDeparture: Bool { authentication?.ownedDeparture == true }
  func authPrompt(_ json: String) { authentication?.prompt(json) }
  func authLaunch(_ json: String, completion: @escaping (Bool) -> Void) { guard let authentication else { completion(false); return }; authentication.launch(json, completion: completion) }
  func authComplete(_ json: String, completion: @escaping (Bool) -> Void) { guard let authentication else { completion(false); return }; authentication.complete(json, completion: completion) }
  func authRetire(_ scope: String) { authentication?.retire(scope) }
  private let previewContainer = UIView()
  private let stopDeviceAccess = UIButton(type: .system)
  private let status = UILabel()
  private var suspended = false
  private var stopped = false
  private var idleDeadlineAt: Double = 0
  private var dismissedIdleDeadlineAt: Double = 0
  private var idleAlert: UIAlertController?
  private var idleTimer: Timer?
  private var idleKeepFailed = false
  private var idleStopFailedState = false
  private var ready = false
  private var captureGeneration = 0
  private var documentRetention = PreviewDocumentRetention()
  private var retainedForAuthentication = false
  private var swipeEligible = false
  private(set) var expanded: Bool
  private var navigationVisible = false
  private var keepContentInSafeArea = false
  private var lightSystemIcons: Bool?
  private let chrome = UIStackView()
  private let workspaceDock = UIStackView()
  private var dockContainer: UIStackView?
  private let appDestination = UIButton(type: .system)
  private let agentActivity = UIButton(type: .system)
  private let backButton = UIButton(type: .system)
  private let forwardButton = UIButton(type: .system)
  private var backObservation: NSKeyValueObservation?
  private var forwardObservation: NSKeyValueObservation?
  private let floatingControls = UIButton(type: .system)
  private var floatingDrag: PreviewFloatingControls?
  private var developerPan: UIPanGestureRecognizer?
  private var chromePan: UIPanGestureRecognizer?
  private var swipeOrigin: Double = 0
  private var swipeWidth: Double = 0
  private weak var swipeBrowser: WKWebView?
  private(set) var destination: PreviewDestination = .app
  private var browserTop: NSLayoutConstraint?
  private var browserBottom: NSLayoutConstraint?
  private var browserLeading: NSLayoutConstraint?
  private var browserTrailing: NSLayoutConstraint?
  var onAction: ((String) -> Void)?
  var onQuickAccess: ((String, String?) -> Void)?
  var onState: ((String, String?) -> Void)?
  var onDiagnostic: ((String, String) -> Void)?
  var onInteraction: (() -> Void)?
  var onKeepRunning: (() -> Void)?

  private func dismissIdleWarning() {
    idleTimer?.invalidate(); idleTimer = nil
    idleAlert?.dismiss(animated: false); idleAlert = nil
  }
  func updateIdleDeadline(_ deadlineAt: Double) {
    guard !stopped else { return }
    let bounded = deadlineAt.isFinite && deadlineAt > 0 &&
      deadlineAt < (Date().timeIntervalSince1970 + 86_400) * 1000 ? deadlineAt : 0
    if bounded != idleDeadlineAt { dismissedIdleDeadlineAt = 0; idleKeepFailed = false; idleStopFailedState = false }
    idleDeadlineAt = bounded
    showIdleWarning()
  }
  func idleKeepRunningFailed() {
    dismissedIdleDeadlineAt = 0; idleKeepFailed = true
    showIdleWarning()
  }
  func reportIdleStopFailed() {
    if !idleStopFailedState { dismissedIdleDeadlineAt = 0 }
    idleStopFailedState = true
    showIdleWarning()
  }
  private func showIdleWarning() {
    let seconds = Int(ceil(idleDeadlineAt / 1000 - Date().timeIntervalSince1970))
    guard !stopped, !suspended, idleDeadlineAt > 0, seconds <= 30,
      dismissedIdleDeadlineAt != idleDeadlineAt else { dismissIdleWarning(); return }
    let message = idleStopFailedState ? "Automatic app stop failed. Keep running to reset its idle timer." :
      (idleKeepFailed ? "Could not keep the app running. Try again.\n" : "") +
      (seconds > 0 ? "App stops in \(seconds)s" : "Stopping idle app…")
    if let idleAlert {
      idleAlert.message = message
      idleAlert.actions.first?.isEnabled = seconds > 0 || idleStopFailedState
      return
    }
    guard isViewLoaded, presentedViewController == nil else { return }
    let alert = UIAlertController(title: "App idle warning", message: message, preferredStyle: .alert)
    alert.addAction(UIAlertAction(title: "Keep running", style: .default) { [weak self] _ in
      guard let self else { return }
      self.dismissedIdleDeadlineAt = self.idleDeadlineAt
      self.idleAlert = nil; self.idleTimer?.invalidate(); self.idleTimer = nil
      self.onKeepRunning?()
    })
    alert.addAction(UIAlertAction(title: "Dismiss", style: .cancel) { [weak self] _ in
      guard let self else { return }
      self.dismissedIdleDeadlineAt = self.idleDeadlineAt
      self.idleAlert = nil; self.idleTimer?.invalidate(); self.idleTimer = nil
    })
    alert.actions.first?.isEnabled = seconds > 0 || idleStopFailedState
    idleAlert = alert
    present(alert, animated: true)
    idleTimer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
      self?.showIdleWarning()
    }
  }

  init(origin: URL, initialURL: URL, server: PreviewIdentity, client: PreviewIdentity, label: String, workspaceTools: Bool, expanded: Bool) {
    self.origin = origin; self.server = server; self.client = client
    self.initialURL = initialURL
    self.label = label; self.workspaceTools = workspaceTools
    self.expanded = expanded
    super.init(nibName: nil, bundle: nil)
    modalPresentationStyle = .fullScreen
    isModalInPresentation = true
  }
  required init?(coder: NSCoder) { fatalError("Use the preview initializer") }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .systemBackground
    let toolbar = UIStackView()
    toolbar.axis = .horizontal; toolbar.alignment = .center; toolbar.spacing = 12
    // Equal thirds keep the controls menu centred with page Back and Forward on the
    // sides. The device label is not shown; the header is browser chrome, not a title bar.
    toolbar.distribution = .fillEqually
    toolbar.isLayoutMarginsRelativeArrangement = true
    toolbar.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 0, leading: 12, bottom: 0, trailing: 12)
    toolbar.translatesAutoresizingMaskIntoConstraints = false
    backButton.setImage(UIImage(systemName: "chevron.left"), for: .normal)
    backButton.accessibilityLabel = "Back"
    backButton.isEnabled = false
    backButton.addTarget(self, action: #selector(previewBack), for: .touchUpInside)
    let controls = UIButton(type: .system)
    controls.setImage(UIImage(systemName: "ellipsis.circle"), for: .normal)
    controls.accessibilityLabel = "Preview controls"
    controls.addTarget(self, action: #selector(showControls), for: .touchUpInside)
    forwardButton.setImage(UIImage(systemName: "chevron.right"), for: .normal)
    forwardButton.accessibilityLabel = "Forward"
    forwardButton.isEnabled = false
    forwardButton.addTarget(self, action: #selector(previewForward), for: .touchUpInside)
    toolbar.addArrangedSubview(backButton); toolbar.addArrangedSubview(controls); toolbar.addArrangedSubview(forwardButton)
    for button in [backButton, controls, forwardButton] {
      button.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
    }
    // WKWebView has no intrinsic height. Prefer compact chrome so it gets the
    // remaining space, while allowing accessibility-sized labels to grow.
    let compactToolbarHeight = toolbar.heightAnchor.constraint(equalToConstant: 48)
    compactToolbarHeight.priority = .defaultLow
    compactToolbarHeight.isActive = true
    chrome.axis = .vertical; chrome.spacing = 8; chrome.translatesAutoresizingMaskIntoConstraints = false
    // The chrome is the page-history toolbar only. It is pinned to the top safe area and must
    // stay at its fitting height: the vertical chain (chrome -> preview -> dock) is
    // otherwise ambiguous, because the chrome has an intrinsic height while the preview
    // has none, so Auto Layout can stretch it and push the preview down the screen.
    chrome.setContentHuggingPriority(.required, for: .vertical)
    chrome.addArrangedSubview(toolbar)
    previewContainer.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(chrome); view.addSubview(previewContainer)
    workspaceDock.axis = .horizontal; workspaceDock.distribution = .fillEqually
    workspaceDock.backgroundColor = .secondarySystemBackground
    workspaceDock.translatesAutoresizingMaskIntoConstraints = false
    appDestination.setTitle("App", for: .normal)
    appDestination.accessibilityLabel = "App"
    appDestination.accessibilityTraits.insert(.selected)
    appDestination.addTarget(self, action: #selector(showApp), for: .touchUpInside)
    let agentDestination = UIButton(type: .system)
    agentDestination.setTitle("Agent", for: .normal)
    agentDestination.accessibilityLabel = "Agent"
    agentDestination.addTarget(self, action: #selector(returnToWorkspace), for: .touchUpInside)
    // Same left-to-right order as the retained React workspace dock.
    for button in [appDestination, agentDestination] {
      button.titleLabel?.font = .preferredFont(forTextStyle: .body)
      button.titleLabel?.adjustsFontForContentSizeCategory = true
      button.heightAnchor.constraint(greaterThanOrEqualToConstant: 52).isActive = true
      workspaceDock.addArrangedSubview(button)
    }
    let dockContainer = UIStackView(arrangedSubviews: [agentActivity, workspaceDock])
    dockContainer.axis = .vertical; dockContainer.translatesAutoresizingMaskIntoConstraints = false
    agentActivity.isHidden = true
    agentActivity.titleLabel?.font = .preferredFont(forTextStyle: .subheadline)
    agentActivity.titleLabel?.adjustsFontForContentSizeCategory = true
    agentActivity.titleLabel?.numberOfLines = 0
    let activityHeight = agentActivity.heightAnchor.constraint(greaterThanOrEqualToConstant: 44)
    activityHeight.priority = .defaultHigh; activityHeight.isActive = true
    agentActivity.addTarget(self, action: #selector(returnToWorkspace), for: .touchUpInside)
    view.addSubview(dockContainer)
    self.dockContainer = dockContainer
    NSLayoutConstraint.activate([
      dockContainer.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
      dockContainer.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor),
      dockContainer.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor)
    ])
    NSLayoutConstraint.activate([
      chrome.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
      chrome.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor), chrome.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor),
      toolbar.heightAnchor.constraint(greaterThanOrEqualToConstant: 48)
    ])
    status.text = "Reconnecting…"; status.textAlignment = .center
    status.font = .preferredFont(forTextStyle: .body); status.numberOfLines = 0
    status.adjustsFontForContentSizeCategory = true
    status.backgroundColor = .systemBackground; status.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(status)
    NSLayoutConstraint.activate([
      status.topAnchor.constraint(equalTo: previewContainer.topAnchor), status.bottomAnchor.constraint(equalTo: previewContainer.bottomAnchor),
      status.leadingAnchor.constraint(equalTo: previewContainer.leadingAnchor), status.trailingAnchor.constraint(equalTo: previewContainer.trailingAnchor)
    ])
    status.isHidden = !suspended
    var controlsStyle = UIButton.Configuration.filled()
    controlsStyle.image = UIImage(systemName: "ellipsis.circle")
    controlsStyle.baseBackgroundColor = .secondarySystemBackground
    controlsStyle.baseForegroundColor = .label; controlsStyle.cornerStyle = .capsule
    floatingControls.configuration = controlsStyle
    floatingControls.accessibilityLabel = "Preview controls"
    floatingControls.translatesAutoresizingMaskIntoConstraints = false
    floatingControls.addTarget(self, action: #selector(showControls), for: .touchUpInside)
    view.addSubview(floatingControls)
    NSLayoutConstraint.activate([
      floatingControls.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 8),
      floatingControls.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -12),
      floatingControls.widthAnchor.constraint(greaterThanOrEqualToConstant: 44),
      floatingControls.heightAnchor.constraint(greaterThanOrEqualToConstant: 44)
    ])
    floatingDrag = PreviewFloatingControls(button: floatingControls, container: view, interaction: { [weak self] in
      guard let self, !self.suspended, !self.stopped else { return }
      self.onInteraction?()
    }) { [weak self] in
      guard let self else { return .zero }
      let safe = self.view.safeAreaLayoutGuide.layoutFrame.intersection(self.previewContainer.frame)
      guard !safe.isNull, !safe.isEmpty else { return self.view.safeAreaLayoutGuide.layoutFrame }
      var bottom = min(safe.maxY, self.view.keyboardLayoutGuide.layoutFrame.minY)
      if !self.stopDeviceAccess.isHidden { bottom = min(bottom, self.stopDeviceAccess.frame.minY) }
      return CGRect(x: safe.minX, y: safe.minY, width: safe.width, height: max(0, bottom - safe.minY))
    }
    var accessStyle = UIButton.Configuration.filled()
    accessStyle.title = "Device access on · Stop & close"
    accessStyle.image = UIImage(systemName: "stop.circle")
    accessStyle.imagePadding = 8; accessStyle.cornerStyle = .capsule
    accessStyle.baseBackgroundColor = .secondarySystemBackground; accessStyle.baseForegroundColor = .label
    stopDeviceAccess.configuration = accessStyle
    stopDeviceAccess.titleLabel?.adjustsFontForContentSizeCategory = true
    // iOS 27 and later let Amble answer WebKit's location request; earlier versions show
    // WebKit's own per-site prompt, which Amble cannot replace or claim to block.
    if #available(iOS 27.0, *) {
      stopDeviceAccess.accessibilityLabel = "Camera, microphone or location access enabled. Stop device access and close preview"
    } else {
      stopDeviceAccess.accessibilityLabel = "Camera or microphone access enabled. Stop device access and close preview"
    }
    stopDeviceAccess.translatesAutoresizingMaskIntoConstraints = false
    stopDeviceAccess.isHidden = true
    stopDeviceAccess.addTarget(self, action: #selector(closeDeviceAccess), for: .touchUpInside)
    view.addSubview(stopDeviceAccess)
    NSLayoutConstraint.activate([
      stopDeviceAccess.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -8),
      stopDeviceAccess.centerXAnchor.constraint(equalTo: view.centerXAnchor),
      stopDeviceAccess.leadingAnchor.constraint(greaterThanOrEqualTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 12),
      stopDeviceAccess.trailingAnchor.constraint(lessThanOrEqualTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -12),
      stopDeviceAccess.heightAnchor.constraint(greaterThanOrEqualToConstant: 44)
    ])
    view.bringSubviewToFront(stopDeviceAccess)
    setExpanded(expanded)
    let headerSwipe = UIPanGestureRecognizer(target: self, action: #selector(developerSwipe(_:)))
    headerSwipe.maximumNumberOfTouches = 1; headerSwipe.delegate = self
    chrome.addGestureRecognizer(headerSwipe); chromePan = headerSwipe
    let edge = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(edgeBack(_:)))
    edge.maximumNumberOfTouches = 1; edge.edges = .left; edge.delegate = self; view.addGestureRecognizer(edge)
    if !suspended { createBrowser() }
    if workspaceTools { onQuickAccess?("refresh", nil) }
  }

  private func createBrowser() {
    guard browser == nil, !suspended, !stopped else { return }
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = .nonPersistent()
    configuration.userContentController = WKUserContentController()
    // WebKit can advertise speech recognition without the hosted service or purpose
    // string this preview needs. Remove it before page scripts so apps take their
    // getUserMedia/MediaRecorder fallback and use this device's microphone instead.
    configuration.userContentController.addUserScript(WKUserScript(
      source: "for (const key of ['SpeechRecognition','webkitSpeechRecognition']) { try { delete window[key]; } catch {} }",
      injectionTime: .atDocumentStart,
      forMainFrameOnly: false
    ))
    configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
    configuration.mediaTypesRequiringUserActionForPlayback = .all
    configuration.allowsInlineMediaPlayback = true
    configuration.allowsPictureInPictureMediaPlayback = false
    configuration.allowsAirPlayForMediaPlayback = false
    // Generated pages have no bridge, so the viewer identifies itself through the user
    // agent, which also survives client-side navigation. It is a presentation hint for
    // apps that must offer a same-origin sign-in path here; the origin lock below stays
    // the enforcement boundary.
    configuration.applicationNameForUserAgent = "AmblePreview/1 AmblePreviewAuth/1"
    let browser = WKWebView(frame: .zero, configuration: configuration)
    let interaction = UITapGestureRecognizer(target: self, action: #selector(previewInteraction))
    interaction.cancelsTouchesInView = false
    interaction.delegate = self
    browser.addGestureRecognizer(interaction)
    let scrolling = UIPanGestureRecognizer(target: self, action: #selector(previewScrollInteraction))
    scrolling.cancelsTouchesInView = false
    scrolling.delegate = self
    browser.addGestureRecognizer(scrolling)
    self.browser = browser
    authentication = PreviewAuthenticationUi(browser: browser, owner: self, origin: origin,
      active: { [weak self] in guard let self else { return false }; return !self.stopped && !self.suspended && !self.contactHeld && self.browser === browser && UIApplication.shared.applicationState == .active },
      granted: { [weak self] in self?.holdsDeviceAccess == true },
      event: { [weak self] type, id, data in self?.onAuthentication?(type, id, data) })
    // WKWebView exposes its history state through KVO. Mirror it on the page
    // Back/Forward buttons so each action disables when the page cannot move.
    backObservation = browser.observe(\.canGoBack, options: [.initial, .new]) { [weak self] view, _ in
      DispatchQueue.main.async { self?.backButton.isEnabled = view.canGoBack }
    }
    forwardObservation = browser.observe(\.canGoForward, options: [.initial, .new]) { [weak self] view, _ in
      DispatchQueue.main.async { self?.forwardButton.isEnabled = view.canGoForward }
    }
    browser.navigationDelegate = self; browser.uiDelegate = self
    browser.allowsBackForwardNavigationGestures = false; browser.allowsLinkPreview = false
    browser.translatesAutoresizingMaskIntoConstraints = false
    previewContainer.addSubview(browser)
    NSLayoutConstraint.activate([
      browser.topAnchor.constraint(equalTo: previewContainer.topAnchor), browser.bottomAnchor.constraint(equalTo: previewContainer.bottomAnchor),
      browser.leadingAnchor.constraint(equalTo: previewContainer.leadingAnchor), browser.trailingAnchor.constraint(equalTo: previewContainer.trailingAnchor)
    ])
    // Only a visible, authorized and connected document may prompt, grant or receive files.
    let interactive: () -> Bool = { [weak self, weak browser] in
      guard let self, let browser else { return false }
      return self.browser === browser && !self.stopped && !self.suspended && !self.contactHeld && !self.accessLost
        && UIApplication.shared.applicationState == .active
    }
    media = PreviewMediaPermissions(origin: origin, label: label,
      active: interactive,
      presenter: { [weak self] in self },
      changed: { [weak self] in self?.stopDeviceAccess.isHidden = false },
      denied: { [weak self] in self?.onDiagnostic?("warning", "RUNTIME_CAPABILITY_DENIED") })
    location = PreviewLocationPermissions(origin: origin, label: label,
      active: interactive,
      presenter: { [weak self] in self },
      changed: { [weak self] in self?.stopDeviceAccess.isHidden = false },
      denied: { [weak self] in self?.onDiagnostic?("warning", "RUNTIME_CAPABILITY_DENIED") })
    uploads = PreviewFileUploads(label: label,
      active: interactive,
      presenter: { [weak self] in self },
      diagnostic: { [weak self] level in self?.onDiagnostic?(level, "RUNTIME_CAPABILITY_DENIED") })
    let swipe = UIPanGestureRecognizer(target: self, action: #selector(developerSwipe(_:)))
    swipe.maximumNumberOfTouches = 1; swipe.cancelsTouchesInView = true; swipe.delegate = self
    browser.addGestureRecognizer(swipe)
    developerPan = swipe
    onDiagnostic?("info", "PREVIEW_WEBVIEW_CREATED")
    browser.load(URLRequest(url: initialURL))
  }

  /// A picker, camera or OS prompt this viewer opened may take the app inactive.
  var ownsDeparture: Bool {
    !suspended && !stopped && !contactHeld && (media?.systemPromptPending == true || location?.systemPromptPending == true || uploads?.departing == true)
  }
  var holdsDeviceAccess: Bool { media?.hasGrantedMedia == true || location?.hasGrantedLocation == true }
  func becameActive() { media?.becameActive(); location?.becameActive(); uploads?.becameActive() }

  /// Keep the visible document, its capture and the Stop control while host streams stay closed.
  func setContactHeld(_ value: Bool) {
    guard !stopped, contactHeld != value else { return }
    contactHeld = value
    if value {
      captureGeneration += 1
      floatingDrag?.cancel(); swipeEligible = false
      dismissIdleWarning()
      media?.cancel(); location?.cancel(); uploads?.cancel()
      authentication?.suspend(retain: false)
    } else { accessLost = false }
    updateDeviceAccessTitle()
  }

  /// A learned denial withdraws every new grant until the host authorizes this viewer again.
  func loseAccess() {
    guard !stopped else { return }
    accessLost = true
    media?.cancel(); location?.cancel(); uploads?.cancel()
  }
  func restoreAccess() { accessLost = false }

  private func updateDeviceAccessTitle() {
    stopDeviceAccess.configuration?.title = contactHeld ? "Reconnecting · Device access on · Stop & close" : "Device access on · Stop & close"
  }

  func setSuspended(_ value: Bool, preserveDocument: Bool = false, authDeparture: Bool = false) {
    guard !stopped else { return }
    if value { captureGeneration += 1 }
    if value { floatingDrag?.cancel() }
    let owned = authDeparture && authenticationDeparture
    if value && (!suspended || !owned) { documentRetention.suspend(allow: (workspaceTools && preserveDocument) || owned, ready: ready, grantedAccess: holdsDeviceAccess); retainedForAuthentication = owned }
    if value { authentication?.suspend(retain: owned) }
    if suspended != value { browser?.setAllMediaPlaybackSuspended(value, completionHandler: nil) }
    suspended = value
    if value { dismissIdleWarning() }
    swipeEligible = false
    if value { ready = false }
    browser?.isHidden = value; browser?.isUserInteractionEnabled = !value
    status.isHidden = !value
    if value {
      contactHeld = false
      updateDeviceAccessTitle()
      media?.cancel()
      location?.cancel()
      uploads?.cancel()
      if let browser { PreviewMediaPermissions.stopCapture(browser) }
      browser?.stopLoading()
      browser?.closeAllMediaPresentations(completionHandler: nil)
      // WebKit caches origin grants. A hidden granted document must not retain
      // a path to reacquire capture or location, even if its JavaScript ignores cleanup.
      if holdsDeviceAccess { discardBrowser() }
    }
    else if isViewLoaded {
      accessLost = false
      // Derive the caption from what actually happens on resume: a retained document is
      // ready without a reload and no navigation callback will follow, so keep it Ready.
      if retainedForAuthentication && !authenticationDeparture { documentRetention.suspend(allow: false, ready: false, grantedAccess: holdsDeviceAccess); authentication?.retire() }
      let retained = documentRetention.resume(); retainedForAuthentication = false
      if browser == nil { createBrowser() }
      else if retained { ready = true; onState?("ready", nil) }
      else { browser?.load(URLRequest(url: initialURL)) }
      authentication?.authorized()
    }
    updateDestinationView()
  }

  func stop() {
    stopped = true
    floatingDrag?.cancel()
    dismissIdleWarning()
    discardBrowser()
    leave()
  }
  private func discardBrowser() {
    captureGeneration += 1
    authentication?.close(); authentication = nil
    backObservation?.invalidate(); backObservation = nil
    forwardObservation?.invalidate(); forwardObservation = nil
    backButton.isEnabled = false; forwardButton.isEnabled = false
    media?.cancel()
    location?.cancel()
    if let browser { PreviewMediaPermissions.stopCapture(browser) }
    uploads?.dispose(); uploads = nil
    browser?.setAllMediaPlaybackSuspended(true, completionHandler: nil)
    browser?.closeAllMediaPresentations(completionHandler: nil)
    browser?.stopLoading(); browser?.navigationDelegate = nil; browser?.uiDelegate = nil
    browser?.removeFromSuperview(); browser = nil
    media = nil; location = nil; ready = false; swipeEligible = false; stopDeviceAccess.isHidden = true; developerPan = nil
  }
  @objc private func closeDeviceAccess() { onAction?("close") }
  func leave(completion: @escaping () -> Void = {}) {
    if let presenter = presentingViewController { presenter.dismiss(animated: true, completion: completion) }
    else { completion() }
  }
  @objc private func returnToWorkspace() { onAction?("agent") }
  @objc private func showApp() { setDestination(.app) }
  /** Page history, not workspace navigation; leaving stays in the controls menu. */
  @objc private func previewBack() {
    guard let browser, !stopped, !suspended, browser.canGoBack else { return }
    browser.goBack()
  }
  @objc private func previewForward() {
    guard let browser, !stopped, !suspended, browser.canGoForward else { return }
    browser.goForward()
  }
  @objc private func edgeBack(_ gesture: UIScreenEdgePanGestureRecognizer) {
    // The normal workspace uses the long gesture with explicit destinations, including from an edge.
    if workspaceTools && !expanded { return }
    if gesture.state == .ended && gesture.translation(in: view).x > 60
      && ready && !suspended && !stopped && UIApplication.shared.applicationState == .active { returnToWorkspace() }
  }
  // The page owns edge-to-edge backgrounds and its viewport-fit/CSS safe-area
  // handling. Amble's controls remain inside the native safe area.
  override var prefersStatusBarHidden: Bool { false }
  override var preferredStatusBarStyle: UIStatusBarStyle {
    guard let lightSystemIcons else { return .default }
    return lightSystemIcons ? .lightContent : .darkContent
  }
  func setExpanded(_ value: Bool) {
    expanded = value; swipeEligible = false
    floatingDrag?.cancel()
    guard isViewLoaded else { return }
    if value { destination = .app }
    chrome.isHidden = value && !navigationVisible
    floatingControls.isHidden = !value || navigationVisible
    dockContainer?.isHidden = value || !workspaceTools
    browserTop?.isActive = false; browserBottom?.isActive = false
    browserLeading?.isActive = false; browserTrailing?.isActive = false
    let layout = PreviewPresentation(expanded: value, navigationVisible: navigationVisible,
      workspaceTools: workspaceTools, keepContentInSafeArea: keepContentInSafeArea)
    let top = layout.top == .screen ? view.topAnchor : (layout.top == .safeArea ? view.safeAreaLayoutGuide.topAnchor : chrome.bottomAnchor)
    browserTop = previewContainer.topAnchor.constraint(equalTo: top, constant: value ? 0 : 8)
    let bottom = layout.bottom == .screen ? view.bottomAnchor : (layout.bottom == .dock ? (dockContainer?.topAnchor ?? view.safeAreaLayoutGuide.bottomAnchor) : view.safeAreaLayoutGuide.bottomAnchor)
    browserBottom = previewContainer.bottomAnchor.constraint(equalTo: bottom)
    browserLeading = previewContainer.leadingAnchor.constraint(equalTo: layout.fitted ? view.safeAreaLayoutGuide.leadingAnchor : view.leadingAnchor)
    browserTrailing = previewContainer.trailingAnchor.constraint(equalTo: layout.fitted ? view.safeAreaLayoutGuide.trailingAnchor : view.trailingAnchor)
    browserTop?.isActive = true; browserBottom?.isActive = true
    browserLeading?.isActive = true; browserTrailing?.isActive = true
    setNeedsStatusBarAppearanceUpdate()
    updateDestinationView()
  }
  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    floatingDrag?.layout()
  }
  func setDestination(_ next: PreviewDestination) {
    guard workspaceTools, !stopped else { destination = .app; updateDestinationView(); return }
    // Agent leaves for the standard running agent; the viewer contains only the app.
    guard next != .agent else { returnToWorkspace(); return }
    destination = next
    swipeEligible = false
    updateDestinationView()
  }
  /** Keep activity in native chrome through the bounded compatibility payload. It never
   *  reaches the generated page; the retired project list is not rendered or stored. */
  func updateQuickAccess(json: String) {
    guard workspaceTools, !stopped else { return }
    guard json.utf8.count <= 32_000, let data = json.data(using: .utf8),
      let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
      root["projects"] is [[String: Any]] else {
      onDiagnostic?("warning", "PREVIEW_QUICK_ACCESS_REJECTED"); return
    }
    let activity = root["activity"] as? [String: Any]
    let labels = ["working": "Agent working…", "finished": "Agent finished · View reply", "needs-input": "Agent needs your input", "error": "Agent needs attention"]
    let activityLabel = (activity?["state"] as? String).flatMap { labels[$0] }
    agentActivity.setTitle(activityLabel, for: .normal)
    agentActivity.isHidden = activityLabel == nil
  }
  private func updateDestinationView() {
    guard isViewLoaded else { return }
    // The App dock uses the approved selected treatment (filled accent with a light label),
    // not a neutral fill.
    appDestination.accessibilityTraits = [.button, .selected]
    appDestination.backgroundColor = view.tintColor
    appDestination.setTitleColor(.white, for: .normal)
    appDestination.layer.cornerRadius = 10
    status.isHidden = !suspended
  }
  /// Snapshot the usable app viewport for the app tools. Native chrome is excluded,
  /// the image is bounded to 2048 pixels and the JPEG stays within the transport limit.
  func captureViewport(completion: @escaping (String?) -> Void) {
    guard workspaceTools, !stopped, !suspended,
      UIApplication.shared.applicationState == .active, let browser, browser.window != nil else {
      NSLog("PREVIEW_SCREENSHOT_FAILED: unavailable")
      completion(nil); return
    }
    browser.layoutIfNeeded()
    let bounds = browser.bounds
    let scale = browser.traitCollection.displayScale
    guard bounds.width.isFinite, bounds.height.isFinite, bounds.width >= 1, bounds.height >= 1,
      scale.isFinite, scale > 0 else {
      NSLog("PREVIEW_SCREENSHOT_FAILED: geometry")
      completion(nil); return
    }
    let generation = captureGeneration
    let configuration = WKSnapshotConfiguration()
    configuration.rect = bounds
    // Capture the frame already on screen. Waiting for another WebKit presentation
    // after the controls sheet dismisses can stall until the capture deadline.
    configuration.afterScreenUpdates = false
    // WebKit multiplies snapshotWidth (points) by the display scale. Bound the
    // allocation here as well as the final JPEG, including on 3x iPhones.
    let ratio = min(1, 2048 / (max(bounds.width, bounds.height) * scale))
    configuration.snapshotWidth = NSNumber(value: Double(bounds.width * ratio))
    // Tools must still open if WebKit never answers this optional snapshot.
    // The same one-shot completion also rejects a late image after departure.
    var completed = false
    let finish: (String?, String) -> Void = { dataUrl, reason in
      guard !completed else { return }
      completed = true
      if dataUrl == nil { NSLog("PREVIEW_SCREENSHOT_FAILED: %@", reason) }
      completion(dataUrl)
    }
    let timeout = DispatchWorkItem { finish(nil, "timeout") }
    DispatchQueue.main.asyncAfter(deadline: .now() + 2, execute: timeout)
    browser.takeSnapshot(with: configuration) { [weak self, weak browser] image, error in
      timeout.cancel()
      guard !completed else { return }
      guard let self, let browser, self.browser === browser, self.captureGeneration == generation,
        !self.stopped, !self.suspended, browser.window != nil, browser.bounds == bounds,
        UIApplication.shared.applicationState == .active else { finish(nil, "stale"); return }
      guard error == nil, image != nil else { finish(nil, "snapshot"); return }
      finish(Self.boundedJpegDataUrl(image), "encoding")
    }
  }
  private static func boundedJpegDataUrl(_ image: UIImage?) -> String? {
    guard let image else { return nil }
    let pixelWidth = image.size.width * image.scale
    let pixelHeight = image.size.height * image.scale
    guard pixelWidth >= 1, pixelHeight >= 1 else { return nil }
    let ratio = min(1, min(2048 / pixelWidth, 2048 / pixelHeight))
    let target = CGSize(
      width: max(1, (pixelWidth * ratio).rounded(.down)),
      height: max(1, (pixelHeight * ratio).rounded(.down))
    )
    let format = UIGraphicsImageRendererFormat.default()
    format.scale = 1; format.opaque = true
    let rendered = UIGraphicsImageRenderer(size: target, format: format).image { _ in
      image.draw(in: CGRect(origin: .zero, size: target))
    }
    guard let data = rendered.jpegData(compressionQuality: 0.85), !data.isEmpty, data.count <= 4_000_000 else { return nil }
    return "data:image/jpeg;base64," + data.base64EncodedString()
  }
  func reportCaptureFailure() {
    let alert = UIAlertController(title: "Screenshot failed", message: "PREVIEW_SCREENSHOT_FAILED · The app viewport could not be captured. Try again.", preferredStyle: .alert)
    alert.addAction(UIAlertAction(title: "OK", style: .default))
    present(alert, animated: true)
  }
  func gestureRecognizerShouldBegin(_ gesture: UIGestureRecognizer) -> Bool {
    if gesture is UIScreenEdgePanGestureRecognizer { return !workspaceTools || expanded }
    if gesture.view === browser && gesture !== developerPan { return !suspended && !stopped }
    let eligible = workspaceTools && ready && !suspended && !stopped
      && UIApplication.shared.applicationState == .active && view.window != nil
    guard eligible, let pan = gesture as? UIPanGestureRecognizer,
      pan === developerPan || pan === chromePan else { return false }
    let velocity = pan.velocity(in: view)
    guard pan.numberOfTouches == 1, velocity.x < 0, abs(velocity.x) > abs(velocity.y) * 2 else { return false }
    let delta = pan.translation(in: view)
    swipeOrigin = Double(pan.location(in: view).x - delta.x)
    swipeWidth = Double(view.bounds.width)
    if expanded && pan === developerPan && swipeOrigin < swipeWidth - PreviewNavigation.edgeBand { return false }
    swipeBrowser = browser
    return pan === chromePan || PreviewNavigation.beginsInEdgeBand(
      x: swipeOrigin, width: Double(view.bounds.width))
  }
  func gestureRecognizer(_ gesture: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
    // A button touch belongs to its tap/hold recognizer even after moving to an edge.
    var touched = touch.view
    while let current = touched {
      if current === floatingControls { return false }
      touched = current.superview
    }
    return true
  }
  func gestureRecognizer(_ gesture: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }
  @objc private func previewInteraction(_ gesture: UITapGestureRecognizer) {
    if gesture.state == .ended && !suspended && !stopped { onInteraction?() }
  }
  @objc private func previewScrollInteraction(_ gesture: UIPanGestureRecognizer) {
    if gesture.state == .began && !suspended && !stopped {
      let delta = gesture.translation(in: view)
      let velocity = gesture.velocity(in: view)
      let origin = Double(gesture.location(in: view).x - delta.x)
      let reserved = workspaceTools && ready && velocity.x < 0 && abs(velocity.x) > abs(velocity.y) * 2
        && PreviewNavigation.beginsInEdgeBand(x: origin, width: Double(view.bounds.width))
      if !reserved { onInteraction?() }
    }
  }
  @objc private func developerSwipe(_ gesture: UIPanGestureRecognizer) {
    if gesture.state == .began {
      swipeEligible = workspaceTools && ready && !suspended && !stopped && swipeBrowser === browser
    }
    let delta = gesture.translation(in: view)
    if gesture.state == .cancelled || gesture.state == .failed || gesture.numberOfTouches > 1
      || (abs(delta.y) > 32 && abs(delta.y) > abs(delta.x)) { swipeEligible = false }
    guard gesture.state == .ended else { return }
    let eligible = swipeEligible
    swipeEligible = false
    guard let next = PreviewNavigation.swipeDestination(from: destination,
      x: swipeOrigin, chrome: gesture === chromePan, dx: Double(delta.x), dy: Double(delta.y),
      width: Double(view.bounds.width), workspaceTools: workspaceTools, expanded: expanded,
      ready: ready, active: !suspended && !stopped && swipeBrowser === browser
        && UIApplication.shared.applicationState == .active && view.window != nil && swipeWidth == Double(view.bounds.width),
      cancelled: !eligible) else { return }
    setDestination(next)
  }
  private func performControlsAction(_ action: String, from sheet: UIAlertController) {
    // UIKit is still dismissing the action sheet when its handler runs. Finish that
    // transition before capturing or dismissing the preview underneath it.
    sheet.dismiss(animated: true) { [weak self] in self?.onAction?(action) }
  }
  @objc private func showControls(_ sender: UIButton) {
    let sheet = UIAlertController(title: "Preview", message: nil, preferredStyle: .actionSheet)
    sheet.addAction(UIAlertAction(title: "Refresh", style: .default) { [weak self, weak sheet] _ in
      guard let self, let sheet, !self.suspended, !self.stopped else { return }
      // A new document during a lost connection ends the hold and reconnects normally.
      if self.contactHeld { self.performControlsAction("reset", from: sheet) }
      else if self.holdsDeviceAccess { self.discardBrowser(); self.createBrowser() }
      else if self.browser == nil { self.createBrowser() }
      else { self.media?.cancel(); self.location?.cancel(); self.uploads?.cancel(); self.browser?.reload() }
    })
    if holdsDeviceAccess {
      sheet.addAction(UIAlertAction(title: "Stop device access and close", style: .destructive) { [weak self, weak sheet] _ in
        guard let sheet else { return }; self?.performControlsAction("close", from: sheet)
      })
    }
    if workspaceTools {
      sheet.addAction(UIAlertAction(title: "Attach screenshot to AI draft", style: .default) { [weak self, weak sheet] _ in
        guard let sheet else { return }; self?.performControlsAction("screenshot", from: sheet)
      })
      sheet.addAction(UIAlertAction(title: "Workspace tools", style: .default) { [weak self, weak sheet] _ in
        guard let sheet else { return }; self?.performControlsAction("tools", from: sheet)
      })
    }
    if expanded {
      sheet.addAction(UIAlertAction(title: navigationVisible ? "Hide browser navigation" : "Show browser navigation", style: .default) { [weak self] _ in
        guard let self else { return }
        self.navigationVisible.toggle()
        self.setExpanded(self.expanded)
      })
      sheet.addAction(UIAlertAction(title: keepContentInSafeArea ? "Let app fill screen" : "Keep content within safe area", style: .default) { [weak self] _ in
        guard let self else { return }
        self.keepContentInSafeArea.toggle()
        self.setExpanded(self.expanded)
      })
    }
    let usesLightIcons = lightSystemIcons ?? (traitCollection.userInterfaceStyle == .dark)
    sheet.addAction(UIAlertAction(title: usesLightIcons ? "Use dark system icons" : "Use light system icons", style: .default) { [weak self] _ in
      self?.lightSystemIcons = !usesLightIcons
      self?.setNeedsStatusBarAppearanceUpdate()
    })
    // The header back button belongs to page history, so leaving the preview lives here.
    sheet.addAction(UIAlertAction(title: workspaceTools ? "Return to agent" : "Return to library", style: .default) { [weak self, weak sheet] _ in
      guard let sheet else { return }; self?.performControlsAction("agent", from: sheet)
    })
    sheet.addAction(UIAlertAction(title: "Close preview", style: .destructive) { [weak self, weak sheet] _ in
      guard let sheet else { return }; self?.performControlsAction("close", from: sheet)
    })
    sheet.addAction(UIAlertAction(title: "Cancel", style: .cancel))
    sheet.popoverPresentationController?.sourceView = sender
    sheet.popoverPresentationController?.sourceRect = sender.bounds
    present(sheet, animated: true)
  }

  private func allows(_ url: URL?) -> Bool {
    guard !stopped, !suspended, let url else { return false }
    return url.scheme == "https" && url.host == origin.host && url.port == origin.port
      && url.user == nil && url.password == nil
  }

  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    guard webView === browser else { decisionHandler(.cancel); return }
    if authentication?.intercept(action.request.url, mainFrame: action.targetFrame?.isMainFrame == true) == true { decisionHandler(.cancel); return }
    let allowed = allows(action.request.url) && action.targetFrame != nil && !action.shouldPerformDownload
    if allowed && action.targetFrame?.isMainFrame == true {
      media?.cancel(); location?.cancel()
      if holdsDeviceAccess {
        decisionHandler(.cancel); onAction?("close"); return
      }
    }
    if !allowed { onDiagnostic?("warning", "PREVIEW_NAVIGATION_BLOCKED") }
    decisionHandler(allowed ? .allow : .cancel)
  }
  func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
    guard webView === browser, !suspended, !stopped else { decisionHandler(.cancel); return }
    if let http = response.response as? HTTPURLResponse, http.statusCode >= 400 {
      onDiagnostic?("error", "PREVIEW_WEB_HTTP_FAILED")
      showFailure()
      decisionHandler(.cancel)
      return
    }
    // A response the preview refuses on origin grounds is a blocked navigation, not a
    // render failure: report it like the action path and leave the document in place.
    if let url = response.response.url, !allows(url) {
      onDiagnostic?("warning", "PREVIEW_NAVIGATION_BLOCKED")
      decisionHandler(.cancel)
      return
    }
    decisionHandler(response.canShowMIMEType ? .allow : .cancel)
  }
  func webView(_ webView: WKWebView, didReceive challenge: URLAuthenticationChallenge, completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
    let space = challenge.protectionSpace
    guard !stopped, !suspended, webView === browser, space.host == origin.host,
      space.port == origin.port, space.protocol == "https", challenge.previousFailureCount == 0 else {
      completionHandler(.cancelAuthenticationChallenge, nil); return
    }
    if space.authenticationMethod == NSURLAuthenticationMethodClientCertificate {
      completionHandler(.useCredential, URLCredential(identity: client.identity, certificates: [client.certificate], persistence: .forSession)); return
    }
    if space.authenticationMethod == NSURLAuthenticationMethodServerTrust, let trust = space.serverTrust,
      PreviewTrust.accepts(trust, certificate: server.certificate, server: true) {
      completionHandler(.useCredential, URLCredential(trust: trust)); return
    }
    onDiagnostic?("error", "PREVIEW_TLS_REJECTED")
    completionHandler(.cancelAuthenticationChallenge, nil)
  }
  func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
    guard webView === browser, !suspended, !stopped, let media else {
      onDiagnostic?("warning", "RUNTIME_CAPABILITY_DENIED"); decisionHandler(.deny); return
    }
    media.request(origin: origin, frame: frame, type: type, reply: decisionHandler)
  }
  @available(iOS 27.0, *)
  func webView(_ webView: WKWebView, requestGeolocationPermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
    // iOS 27 lets Amble answer before WebKit shows anything. iOS 18.4 through 26 have no
    // public hook, so WebKit shows its own per-site prompt there and Amble does not claim
    // to replace or block it.
    guard webView === browser, !suspended, !stopped, !contactHeld, !accessLost, let location else {
      onDiagnostic?("warning", "RUNTIME_CAPABILITY_DENIED"); decisionHandler(.deny); return
    }
    location.request(origin: origin, frame: frame, reply: decisionHandler)
  }
  @available(iOS 18.4, *)
  func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
    // File inputs can invoke camera/photo pickers without a getUserMedia request, so
    // Amble replaces WebKit's panel and asks before any system picker or the camera.
    let source = frame.securityOrigin
    guard webView === browser, !suspended, !stopped, !contactHeld, !accessLost, let uploads,
      source.protocol == origin.scheme, source.host == origin.host, source.port == origin.port else {
      onDiagnostic?("warning", "RUNTIME_CAPABILITY_DENIED")
      completionHandler(nil)
      return
    }
    uploads.request(multiple: parameters.allowsMultipleSelection, directories: parameters.allowsDirectories, reply: completionHandler)
  }
  func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? { nil }
  func webView(_ webView: WKWebView, contextMenuConfigurationForElement elementInfo: WKContextMenuElementInfo, completionHandler: @escaping (UIContextMenuConfiguration?) -> Void) { completionHandler(nil) }
  func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
    guard webView === browser, !suspended, !stopped else { return }
    captureGeneration += 1
    authentication?.documentChanged()
    media?.cancel(); location?.cancel(); uploads?.cancel()
    if holdsDeviceAccess { onAction?("close"); return }
    ready = false; swipeEligible = false
    if !suspended { onState?("loading", nil); onDiagnostic?("info", "PREVIEW_PAGE_STARTED") }
  }
  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    if webView === browser && !suspended && !stopped { ready = true; status.isHidden = true; onState?("ready", nil); onDiagnostic?("info", "PREVIEW_PAGE_READY") }
  }
  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { if webView === browser { failed(error) } }
  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { if webView === browser { failed(error) } }
  private func failed(_ error: Error) {
    guard !suspended, !stopped, !isPolicyCancellation(error) else { return }
    onDiagnostic?("error", "PREVIEW_WEB_RESOURCE_FAILED")
    showFailure()
  }
  /// Cancelling a navigation in either policy delegate surfaces as NSURLErrorCancelled or as
  /// WebKit's legacy frame-load interruption. Both mean this preview refused the navigation,
  /// which is already reported as a blocked diagnostic; the loaded document must survive
  /// instead of being replaced by a failure.
  private func isPolicyCancellation(_ error: Error) -> Bool {
    let failure = error as NSError
    if failure.domain == NSURLErrorDomain, failure.code == NSURLErrorCancelled { return true }
    // The legacy WebKit error domain has no Swift symbol; 102 is the documented value.
    return (failure.domain == "WebKitErrorDomain" || failure.domain == WKErrorDomain)
      && failure.code == 102
  }
  private func showFailure() {
    media?.cancel(); location?.cancel()
    if holdsDeviceAccess { discardBrowser() }
    ready = false; swipeEligible = false
    onState?("error", "PREVIEW_RENDER_FAILED")
    status.text = "Preview could not load. Use Refresh to try again."
    status.isHidden = false
  }
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    guard webView === browser else { return }
    onDiagnostic?("error", "PREVIEW_WEB_RENDERER_GONE"); onAction?("close")
  }
}
