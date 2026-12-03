import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const directory = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(resolve(directory, "../ios/PreviewViewController.swift"), "utf8");

test("iOS workspace departures wait for the controls sheet to dismiss", () => {
  // Ordering and stalled/late capture behavior are exercised by run-workspace-controls.
  // This guard keeps the actual UIKit menu wired to that tested departure owner.
  for (const action of ["tools", "screenshot", "agent", "close"]) {
    assert.match(source, new RegExp(`performControlsAction\\("${action}", from: sheet\\)`));
  }
  const menu = source.slice(
    source.indexOf("@objc private func showControls"),
    source.indexOf("private func allows("),
  );
  assert.doesNotMatch(menu, /onAction\?\(|returnToWorkspace\(\)|closeDeviceAccess\(\)/);
});

test("iPhone capture requests the displayed viewport with a pixel bound before snapshotting", () => {
  const capture = source.slice(
    source.indexOf("  func captureViewport("),
    source.indexOf("  private static func boundedJpegDataUrl("),
  );
  assert.match(capture, /configuration\.rect = bounds/);
  assert.match(capture, /configuration\.afterScreenUpdates = false/);
  assert.match(capture, /2048 \/ \(max\(bounds\.width, bounds\.height\) \* scale\)/);
  assert.match(capture, /configuration\.snapshotWidth = NSNumber/);
  assert.match(capture, /browser\.takeSnapshot\(with: configuration\)/);
  assert.ok(capture.indexOf("browser.layoutIfNeeded()") < capture.indexOf("let bounds ="));
  assert.ok(
    capture.indexOf("configuration.snapshotWidth") < capture.indexOf("browser.takeSnapshot"),
  );
});

test("iPhone capture generation retires on suspension, document navigation and disposal", () => {
  for (const [start, end] of [
    ["  func setSuspended(", "  func stop()"],
    ["  private func discardBrowser()", "  @objc private func closeDeviceAccess"],
    [
      "  func webView(_ webView: WKWebView, didStartProvisionalNavigation",
      "  func webView(_ webView: WKWebView, didFinish",
    ],
  ]) {
    const method = source.slice(source.indexOf(start), source.indexOf(end));
    assert.match(method, /captureGeneration \+= 1/);
  }
  assert.match(source, /self\.captureGeneration == generation/);
  assert.match(source, /browser\.bounds == bounds/);
  assert.match(source, /!self\.stopped, !self\.suspended, browser\.window != nil/);
});

test("iPhone screenshot completion stays with the visible authorized coordinator", () => {
  const coordinator = readFileSync(resolve(directory, "../ios/PreviewCoordinator.swift"), "utf8");
  const capture = coordinator.slice(
    coordinator.indexOf("    controller.captureViewport"),
    coordinator.indexOf("  private func emit("),
  );
  assert.match(capture, /self\.viewer == id, self\.controller === controller/);
  const departure = capture.slice(capture.indexOf("      controller.leave"));
  assert.match(departure, /self\.viewer == id, self\.controller === controller/);
  assert.match(
    departure,
    /self\.resumeGeneration == departureGeneration, self\.suspended, !self\.visible/,
  );
  assert.match(departure, /UIApplication\.shared\.applicationState == \.active/);
  assert.match(
    capture,
    /self\.visible, !self\.suspended, UIApplication\.shared\.applicationState == \.active/,
  );
  assert.match(capture, /action == "screenshot", dataUrl == nil/);
  assert.match(capture, /reportCaptureFailure\(\); return/);
  assert.match(capture, /self\.emit\("workspace", stream: "screenshot", data: dataUrl\)/);
  assert.match(source, /NSLog\("PREVIEW_SCREENSHOT_FAILED: %@", reason\)/);
  assert.doesNotMatch(source, /NSLog\([^\n]*(?:localizedDescription|userInfo|browser\.url)/);
});

test("Android Back uses the exact one-use prompt outcome while replacement and returning retain their owners", () => {
  const auth = readFileSync(
    resolve(directory, "../android/src/main/java/org/amble/preview/PreviewAuthenticationUi.java"),
    "utf8",
  );
  assert.match(auth, /dialog\.setOnCancelListener\(d->outcome\.cancel\(\)\)/);
  assert.match(auth, /dialog\.setCancelable\(!"returning"\.equals\(phase\)\)/);
  assert.match(auth, /dialog\.setOnCancelListener\(null\);dialog\.dismiss\(\)/);
  assert.match(auth, /key\.equals\(promptKey\)&&dialog==shown\[0\]/);
  assert.match(
    auth,
    /setPositiveButton\("Continue sign-in",\(d,w\)->outcome\.continueSignIn\(\)\)/,
  );
});

test("iPhone presentation composes full-screen bounds and the explicit fitted fallback", () => {
  assert.match(source, /override var prefersStatusBarHidden: Bool \{ false \}/);
  assert.match(source, /private var keepContentInSafeArea = false/);
  assert.match(source, /let layout = PreviewPresentation\(expanded: value/);
  assert.match(source, /layout\.top == \.screen \? view\.topAnchor/);
  assert.match(source, /layout\.bottom == \.screen \? view\.bottomAnchor/);
  assert.match(
    source,
    /layout\.fitted \? view\.safeAreaLayoutGuide\.leadingAnchor : view\.leadingAnchor/,
  );
  assert.match(
    source,
    /layout\.fitted \? view\.safeAreaLayoutGuide\.trailingAnchor : view\.trailingAnchor/,
  );
  assert.match(
    source,
    /floatingControls\.topAnchor\.constraint\(equalTo: view\.safeAreaLayoutGuide\.topAnchor/,
  );
  assert.match(
    source,
    /stopDeviceAccess\.bottomAnchor\.constraint\(equalTo: view\.safeAreaLayoutGuide\.bottomAnchor/,
  );
  assert.match(
    source,
    /self\.keepContentInSafeArea\.toggle\(\)\s+self\.setExpanded\(self\.expanded\)/,
  );
  const presentation = source.slice(
    source.indexOf("  func setExpanded("),
    source.indexOf("  func setDestination("),
  );
  assert.doesNotMatch(
    presentation,
    /createBrowser|discardBrowser|reload\(|load\(|evaluateJavaScript/,
  );
});

test("Android keeps system bars visible by default and preserves keyboard inset updates", () => {
  const android = readFileSync(
    resolve(directory, "../android/src/main/java/org/amble/preview/PreviewActivity.java"),
    "utf8",
  );
  assert.match(android, /if\(expanded&&immersive\)controller\.hide/);
  assert.match(
    android,
    /else controller\.show\(android\.view\.WindowInsets\.Type\.systemBars\(\)\)/,
  );
  assert.match(android, /keepContentInSafeArea=!PreviewPresentation\.supportsInsets/);
  assert.match(
    android,
    /layout\.setOnApplyWindowInsetsListener\(\(view,insets\)->applyPreviewInsets\(insets\)\)/,
  );
  const insets = android.slice(
    android.indexOf("  private android.view.WindowInsets applyPreviewInsets("),
    android.indexOf("  @Override public void onConfigurationChanged("),
  );
  assert.match(
    insets,
    /new android\.view\.WindowInsets\.Builder\(insets\)\.setInsets\(android\.view\.WindowInsets\.Type\.systemBars\(\)\|android\.view\.WindowInsets\.Type\.displayCutout\(\),android\.graphics\.Insets\.NONE\)/,
  );
  assert.doesNotMatch(insets, /CONSUMED|Type\.ime\(\)/);
  const presentation = android.slice(
    android.indexOf("  private void applyPresentation(){"),
    android.indexOf("  @Override public void onConfigurationChanged("),
  );
  assert.doesNotMatch(presentation, /new WebView|\.reload\(|\.loadUrl\(|evaluateJavascript/);
  assert.match(android, /keepContentInSafeArea=!keepContentInSafeArea;applyPresentation\(\)/);
  assert.match(android, /immersive=!immersive;applyPresentation\(\)/);
});

test("native capture is stopped and granted documents are discarded rather than cooperatively paused", () => {
  const permissions = readFileSync(
    resolve(directory, "../ios/PreviewMediaPermissions.swift"),
    "utf8",
  );
  assert.match(permissions, /setCameraCaptureState\(\.none/);
  assert.match(permissions, /setMicrophoneCaptureState\(\.none/);
  assert.match(source, /if holdsDeviceAccess \{ discardBrowser\(\) \}/);
  assert.match(
    source,
    /private func discardBrowser\(\) \{[\s\S]*?media\?\.cancel\(\)\s+location\?\.cancel\(\)\s+if let browser \{ PreviewMediaPermissions\.stopCapture\(browser\) \}/,
  );
  assert.match(
    source,
    /browser\?\.removeFromSuperview\(\); browser = nil\s+media = nil; location = nil/,
  );
  assert.match(source, /else if self\.browser == nil \{ self\.createBrowser\(\) \}/);
  assert.match(source, /@objc private func closeDeviceAccess\(\) \{ onAction\?\("close"\) \}/);
  assert.match(source, /configuration\.websiteDataStore = \.nonPersistent\(\)/);
  assert.match(source, /configuration\.userContentController = WKUserContentController\(\)/);
  assert.doesNotMatch(source, /addScriptMessageHandler|evaluateJavaScript/);
  // The only user script is the fixed removal of an unusable platform capability.
  assert.equal(source.match(/addUserScript/g)?.length, 1);
  assert.match(
    source,
    /addUserScript\(WKUserScript\(\s*source: "for \(const key of \['SpeechRecognition','webkitSpeechRecognition'\]\) \{ try \{ delete window\[key\]; \} catch \{\} \}",\s*injectionTime: \.atDocumentStart,\s*forMainFrameOnly: false\s*\)\)/,
  );
  // WebKit's own panel can open the camera, so every file input goes through Amble consent.
  assert.match(
    source,
    /runOpenPanelWith[\s\S]*?!contactHeld, !accessLost, let uploads,[\s\S]*?completionHandler\(nil\)[\s\S]*?uploads\.request\(/,
  );
  assert.match(
    source,
    /requestMediaCapturePermissionFor[\s\S]*?guard webView === browser, !suspended, !stopped, let media else/,
  );
});

test("only an owned, bounded departure waits through inactivity; backgrounding always suspends", () => {
  const coordinator = readFileSync(resolve(directory, "../ios/PreviewCoordinator.swift"), "utf8");
  assert.match(
    coordinator,
    /willResignActiveNotification[\s\S]*?ownsDeparture == true \{ self\.boundInactiveDeparture\(\) \}\s+else \{ self\.suspend\(authenticationDeparture: true\) \}/,
  );
  assert.match(
    coordinator,
    /private func boundInactiveDeparture\(\)[\s\S]*?PreviewDeparture\.limit[\s\S]*?applicationState != \.active[\s\S]*?self\.suspend\(\)/,
  );
  assert.match(
    coordinator,
    /didEnterBackgroundNotification[^\n]+self\?\.suspend\(authenticationDeparture: true\)/,
  );
  assert.match(
    coordinator,
    /let authDeparture = authenticationDeparture && controller\?\.authenticationDeparture == true/,
  );
  assert.match(coordinator, /self\.controller\?\.becameActive\(\); self\.requestResume\(\)/);
  assert.match(
    source,
    /var ownsDeparture: Bool \{\s+!suspended && !stopped && !contactHeld && \(media\?\.systemPromptPending == true \|\| location\?\.systemPromptPending == true \|\| uploads\?\.departing == true\)/,
  );
});

test("the developer viewer has no app switcher or in-viewer Agent panel", () => {
  assert.doesNotMatch(source, /UISegmentedControl/);
  assert.doesNotMatch(source, /selectedSegmentIndex/);
  assert.doesNotMatch(source, /"Agent panel"/);
  assert.doesNotMatch(source, /"Library panel"|setDestination\(\.library\)/);
  assert.match(source, /guard workspaceTools, !stopped else \{ return \}/);
  assert.doesNotMatch(source, /"Exit full screen"/);
  assert.doesNotMatch(source, /"Develop"/);
  const android = readFileSync(
    resolve(directory, "../android/src/main/java/org/amble/preview/PreviewActivity.java"),
    "utf8",
  );
  assert.doesNotMatch(android, /destinations=new LinearLayout/);
  assert.doesNotMatch(android, /"Agent panel"/);
  assert.doesNotMatch(android, /"Library panel"|setDestination\("library"\)/);
  assert.doesNotMatch(android, /"Develop"/);
  assert.doesNotMatch(android, /"Exit full screen"/);
});

test("preview header is page history with the controls menu centred, not a device title", () => {
  // iOS: Back and Forward are page history; the controls menu sits between them and
  // the device label is gone. Equal thirds keep the middle action centred.
  assert.match(source, /toolbar\.distribution = \.fillEqually/);
  assert.match(source, /backButton\.setImage\(UIImage\(systemName: "chevron\.left"\)/);
  assert.match(source, /forwardButton\.setImage\(UIImage\(systemName: "chevron\.right"\)/);
  assert.match(source, /browser\.observe\(\\\.canGoBack/);
  assert.match(source, /browser\.observe\(\\\.canGoForward/);
  assert.match(source, /func previewBack\(\)[\s\S]*?browser\.goBack\(\)/);
  assert.match(source, /func previewForward\(\)[\s\S]*?browser\.goForward\(\)/);
  assert.doesNotMatch(source, /title\.text = label/);
  // Leaving stays reachable now that the back arrow is page history.
  assert.match(source, /title: workspaceTools \? "Return to agent" : "Return to library"/);

  const android = readFileSync(
    resolve(directory, "../android/src/main/java/org/amble/preview/PreviewActivity.java"),
    "utf8",
  );
  assert.match(android, /canGoBack\(\)\)webview\.goBack\(\)/);
  assert.match(android, /canGoForward\(\)\)webview\.goForward\(\)/);
  assert.match(
    android,
    /doUpdateVisitedHistory\(WebView view,String url,boolean isReload\)\{updateNavigationButtons\(\);\}/,
  );
  // Back, Settings and Forward each take a third of the header, left to right.
  assert.match(
    android,
    /addView\(back,new LinearLayout\.LayoutParams\(0,-1,1\)\);\s*toolbar\.addView\(controls,new LinearLayout\.LayoutParams\(0,-1,1\)\);\s*toolbar\.addView\(forward,new LinearLayout\.LayoutParams\(0,-1,1\)\)/,
  );
  assert.doesNotMatch(android, /private TextView title/);
  assert.match(android, /actions\.add\("Reload preview"\)/);
  assert.doesNotMatch(android, /actions\.add\("Library panel"\)/);
  assert.match(android, /actions\.add\("Return to agent"\)/);
  assert.match(android, /actions\.add\("Workspace tools"\)/);
});

test("immersive preview can reveal page history without recreating the app", () => {
  assert.match(source, /private var navigationVisible = false/);
  assert.match(source, /chrome\.isHidden = value && !navigationVisible/);
  assert.match(
    source,
    /navigationVisible \? "Hide browser navigation" : "Show browser navigation"/,
  );
  assert.match(source, /self\.navigationVisible\.toggle\(\)\s+self\.setExpanded\(self\.expanded\)/);
  const android = readFileSync(
    resolve(directory, "../android/src/main/java/org/amble/preview/PreviewActivity.java"),
    "utf8",
  );
  assert.match(android, /expanded&&!navigationVisible\?android\.view\.View\.GONE/);
  assert.match(android, /navigationVisible\?"Hide browser navigation":"Show browser navigation"/);
  assert.match(android, /navigationVisible=!navigationVisible;applyPresentation\(\)/);
});

test("a blocked navigation stays a blocked diagnostic instead of a preview failure", () => {
  // Off-origin and popup navigations are cancelled on purpose. WebKit reports that
  // cancellation as NSURLErrorCancelled or as a frame-load interruption, so neither may be
  // promoted to a render failure that replaces the loaded app with "Preview could not load".
  assert.match(
    source,
    /private func failed\(_ error: Error\) \{\s+guard !suspended, !stopped, !isPolicyCancellation\(error\)/,
  );
  assert.match(
    source,
    /private func isPolicyCancellation\(_ error: Error\) -> Bool \{[\s\S]*?NSURLErrorCancelled[\s\S]*?"WebKitErrorDomain"[\s\S]*?\n  \}/,
  );
  assert.doesNotMatch(source, /code != NSURLErrorCancelled/);
  // A response the preview refuses on origin grounds reports the same blocked diagnostic.
  assert.match(
    source,
    /decidePolicyFor response[\s\S]*?!allows\(url\)[\s\S]*?PREVIEW_NAVIGATION_BLOCKED[\s\S]*?decisionHandler\(\.cancel\)/,
  );
});

test("the app preview shows only the page-history toolbar, not a Library/app-name/state row", () => {
  // App selection belongs to the main Library. The viewer chrome is the page-history toolbar
  // alone and the app fills the screen below it.
  assert.doesNotMatch(source, /appIdentityLabel/);
  assert.doesNotMatch(source, /headerStateLabel/);
  assert.doesNotMatch(source, /libraryDestinationButton/);
  assert.doesNotMatch(source, /setHeaderState/);
  assert.doesNotMatch(source, /identityRow/);
  assert.match(source, /chrome\.addArrangedSubview\(toolbar\)/);
  // The retired app switcher has no controls-menu entry.
  assert.doesNotMatch(source, /title: "Library panel"/);

  const android = readFileSync(
    resolve(directory, "../android/src/main/java/org/amble/preview/PreviewActivity.java"),
    "utf8",
  );
  assert.doesNotMatch(android, /identityRow/);
  assert.doesNotMatch(android, /libraryDestination/);
  assert.doesNotMatch(android, /identityState/);
  assert.doesNotMatch(android, /headerState/);
  assert.doesNotMatch(android, /"Library panel"\.equals\(action\)/);
});

test("the preview chrome keeps its fitting height so the app fills the remaining space", () => {
  // The chrome is pinned to the top safe area while the preview has no intrinsic
  // height. Without a strong vertical hug the chain is ambiguous and Auto Layout can stretch
  // the chrome instead, pushing the live preview to a sliver at the bottom of the screen.
  assert.match(source, /chrome\.setContentHuggingPriority\(\.required, for: \.vertical\)/);
});

test("a retained resume reports ready without a fabricated reload", () => {
  // An ordinary foreground resume retains the loaded page; no navigation callback follows, so
  // report ready from retention rather than reloading. Only a recovery reload reloads.
  assert.match(source, /else if retained \{ ready = true; onState\?/);
  const android = readFileSync(
    resolve(directory, "../android/src/main/java/org/amble/preview/PreviewActivity.java"),
    "utf8",
  );
  assert.match(android, /boolean reloading=reloadAfterRecovery/);
  assert.match(android, /if\(reloading\)\{reloadAfterRecovery=false;webview\.reload\(\);\}/);
});

test("the selected App dock uses the approved filled accent treatment", () => {
  // The concept marks the selected App destination; use the platform accent, not a neutral fill.
  assert.match(source, /appDestination\.backgroundColor = view\.tintColor/);
  assert.match(source, /appDestination\.setTitleColor\(\.white/);
  const android = readFileSync(
    resolve(directory, "../android/src/main/java/org/amble/preview/PreviewActivity.java"),
    "utf8",
  );
  assert.match(android, /appSelected\?android\.graphics\.Color\.rgb\(37,99,235\)/);
  assert.match(android, /appSelected\?android\.graphics\.Color\.WHITE/);
});

test("both viewers identify the private preview in the user agent", () => {
  // Generated pages have no bridge, so the token is how an app can tell it is in the
  // preview and offer a same-origin sign-in path. It is a hint, not a permission.
  assert.match(
    source,
    /configuration\.applicationNameForUserAgent = "AmblePreview\/1 AmblePreviewAuth\/1"/,
  );
  const android = readFileSync(
    resolve(directory, "../android/src/main/java/org/amble/preview/PreviewActivity.java"),
    "utf8",
  );
  assert.match(
    android,
    /setUserAgentString\(webview\.getSettings\(\)\.getUserAgentString\(\)\+" AmblePreview\/1"\)/,
  );
  assert.match(android, /if\(authentication\.supported\)[^\n]+AmblePreviewAuth\/1/);
});

test("the preview keeps activity chrome and its compatibility bridge without an app list", () => {
  assert.match(source, /func setDestination\(_ next: PreviewDestination\)/);
  assert.doesNotMatch(source, /title: "Library panel"/);
  assert.doesNotMatch(source, /onAction\?\("library"\)/);
  assert.doesNotMatch(source, /private let body|renderBody|renderLibrary|quickAccessProjects/);
  assert.doesNotMatch(source, /private func renderAgent\(\)/);
  assert.doesNotMatch(source, /onQuickAccess\?\("open-project"/);
  assert.doesNotMatch(source, /onQuickAccess\?\("send-agent"/);
  assert.match(source, /agentActivity\.setTitle\(activityLabel/);
  assert.match(source, /PREVIEW_QUICK_ACCESS_REJECTED/);
  assert.match(source, /PreviewNavigation\.beginsInEdgeBand/);
  assert.match(source, /pan === developerPan/);
  assert.match(source, /pan\.numberOfTouches == 1, velocity\.x < 0/);

  const android = readFileSync(
    resolve(directory, "../android/src/main/java/org/amble/preview/PreviewActivity.java"),
    "utf8",
  );
  assert.match(android, /private void setDestination\(String next\)/);
  assert.match(android, /PreviewNavigation\.beginsInEdgeBand\(touchX\/density,widthDp\)/);
  assert.match(
    android,
    /!developerTouchOwned&&dx< -16\*density&&Math\.abs\(dx\)>Math\.abs\(dy\)\*2/,
  );
  assert.doesNotMatch(android, /"Library panel"|setDestination\("library"\)/);
  assert.doesNotMatch(android, /returnToWorkspace\("library"\)/);
  assert.doesNotMatch(android, /bodyScroll|bodyStack|renderBody|renderLibrary|accessProjects/);
  assert.doesNotMatch(android, /private void renderAgent\(\)/);
  // The bounded payload arrives from the app; the viewer never fetches it itself.
  assert.match(android, /private void updateQuickAccess\(String json\)/);
  assert.match(android, /agentActivity\.setText\(activityLabel\)/);
  const broker = readFileSync(
    resolve(directory, "../android/src/main/java/org/amble/preview/PreviewBroker.java"),
    "utf8",
  );
  assert.match(broker, /"library"\.equals\(stream\)&&!"agent"\.equals\(stream\)/);
  assert.match(broker, /case QUICK_ACTION: \{/);
});

test("Agent leaves the viewer for the standard running agent", () => {
  // The viewer has no in-viewer Agent panel or composer: Agent routes straight out.
  assert.match(source, /@objc private func returnToWorkspace\(\) \{ onAction\?\("agent"\) \}/);
  assert.match(source, /guard next != \.agent else \{ returnToWorkspace\(\); return \}/);
  assert.match(source, /title: workspaceTools \? "Return to agent" : "Return to library"/);
  assert.doesNotMatch(source, /agentInput|agentSend|agentStop/);

  const android = readFileSync(
    resolve(directory, "../android/src/main/java/org/amble/preview/PreviewActivity.java"),
    "utf8",
  );
  assert.match(android, /"agent"\.equals\(next\)\)\{returnToWorkspace\("agent"\);return;\}/);
  assert.match(android, /"Return to agent"\.equals\(action\)/);
  assert.doesNotMatch(android, /renderAgent|agentInput|agentSend|agentStop/);

  const broker = readFileSync(
    resolve(directory, "../android/src/main/java/org/amble/preview/PreviewBroker.java"),
    "utf8",
  );
  assert.match(broker, /"open-project","refresh"/);
});

test("developer docks place App left of Agent and stay outside generated content", () => {
  assert.match(source, /for button in \[appDestination, agentDestination\]/);
  assert.match(source, /dockContainer\?\.isHidden = value \|\| !workspaceTools/);
  assert.match(source, /view\.keyboardLayoutGuide\.topAnchor/);
  const android = readFileSync(
    resolve(directory, "../android/src/main/java/org/amble/preview/PreviewActivity.java"),
    "utf8",
  );
  assert.match(android, /new Button\[\]\{appDestination,agentDestination\}/);
  assert.match(android, /workspaceTools&&!expanded\?android\.view\.View\.VISIBLE/);
  assert.match(android, /agentDestination\.setOnClickListener\(v->setDestination\("agent"\)\)/);
});

test("developer Agent and exact owned auth departure retain only an authorized ungranted document", () => {
  const coordinator = readFileSync(resolve(directory, "../ios/PreviewCoordinator.swift"), "utf8");
  assert.match(coordinator, /suspend\(preserveDocument: workspaceTools && action == "agent"\)/);
  assert.match(coordinator, /generation == resumeGeneration, suspended, awaitingResume, visible/);
  assert.match(coordinator, /gateway\?\.resume\(\); controller\?\.setSuspended\(false\)/);
  assert.match(source, /else if retained \{ ready = true; onState\?\("ready", nil\) \}/);
  assert.match(
    source,
    /allow: \(workspaceTools && preserveDocument\) \|\| owned, ready: ready, grantedAccess: holdsDeviceAccess/,
  );
  assert.match(source, /let owned = authDeparture && authenticationDeparture/);
  assert.match(source, /retainedForAuthentication && !authenticationDeparture/);
});

test("Android focus changes cancel swipes and restore presentation through one callback", () => {
  const android = readFileSync(
    resolve(directory, "../android/src/main/java/org/amble/preview/PreviewActivity.java"),
    "utf8",
  );
  assert.equal((android.match(/onWindowFocusChanged\s*\(\s*boolean\b/g) ?? []).length, 1);
  const callback = /onWindowFocusChanged\(boolean focused\)\{([\s\S]*?)\n  \}/.exec(android)?.[1];
  assert.ok(callback);
  assert.match(callback, /super\.onWindowFocusChanged\(focused\)/);
  assert.match(callback, /swipeCandidate=false/);
  assert.match(callback, /if\(focused&&!closed\.get\(\)\)applyPresentation\(\)/);
});

test("a lost-contact hold needs opt-in and device access, closes streams and expires", () => {
  const coordinator = readFileSync(resolve(directory, "../ios/PreviewCoordinator.swift"), "utf8");
  assert.match(
    coordinator,
    /hold\.begin\(generation: generation, lostAt: lostAt\)\s+gateway\?\.suspend\(\); controller\.setContactHeld\(true\)/,
  );
  assert.match(
    coordinator,
    /hold\.expired\(now: Date\(\)\) \{ close\(id: id, reason: "PREVIEW_DISCONNECTED"\) \}/,
  );
  assert.match(
    coordinator,
    /hold\.restore\(generation: generation, now: Date\(\)\) else \{ return \}\s+pendingStatus = nil; gateway\?\.resume\(\)/,
  );
  // Every ordinary suspension ends the hold before the document is discarded.
  assert.match(
    coordinator,
    /private func suspend\([\s\S]*?hold\.end\(\)[\s\S]*?setSuspended\(true/,
  );
  assert.match(
    coordinator,
    /if controller\.holdsDeviceAccess \|\| hold\.held \{ suspend\(\); requestResume\(\) \}/,
  );

  const activity = readFileSync(
    resolve(directory, "../android/src/main/java/org/amble/preview/PreviewActivity.java"),
    "utf8",
  );
  assert.match(activity, /PreviewContactHold\.eligible\(holdAllowed,deviceAccess\(\),/);
  assert.match(activity, /accessLost,departure\.pending\(\)\)/);
  assert.match(
    coordinator,
    /accessLost: controller\.accessLost, departing: controller\.ownsDeparture\)/,
  );
  assert.match(activity, /gateway\.suspend\(\);showDeviceAccess\(\);/);
  assert.match(
    activity,
    /hold\.restore\(message\.arg1,SystemClock\.elapsedRealtime\(\)\)\)\{accessLost=false;gateway\.resume\(\)/,
  );
  assert.match(activity, /end\("PREVIEW_DISCONNECTED"\)/);
  assert.match(
    activity,
    /else\{cancelDeviceRequests\(\);endDeparture\(\);if\(stopDeviceAccess\(\)\)return;\}/,
  );
  assert.match(activity, /if\(deviceAccess\(\)\)\{[^\n]*end\("PREVIEW_ACCESS_DENIED"\);\}/);
});

test("file inputs and iPhone location ask natively before the picker, WebKit or the OS", () => {
  const read = (path) => readFileSync(resolve(directory, path), "utf8");
  const uploads = read("../android/src/main/java/org/amble/preview/PreviewFileUploads.java");
  assert.match(uploads, /Give this preview a file from this phone\?/);
  assert.match(uploads, /Allow this preview to use the camera\?/);
  assert.doesNotMatch(uploads, /READ_EXTERNAL_STORAGE|READ_MEDIA_/);
  // A cancelled or failed camera capture never leaves a private copy in the cache.
  assert.match(uploads, /PreviewFilePolicy\.usableCapture\(true,/);
  assert.match(uploads, /private void cleanCapture\(\)[\s\S]*?captureFile\.delete\(\)/);
  assert.match(uploads, /if \(code == CAPTURE && reply == null\) cleanCapture\(\);/);
  const manifest = read("../android/src/main/AndroidManifest.xml");
  assert.match(manifest, /android\.permission\.ACCESS_COARSE_LOCATION/);
  assert.match(manifest, /android\.permission\.ACCESS_FINE_LOCATION/);
  assert.doesNotMatch(manifest, /ACCESS_BACKGROUND_LOCATION/);
  // The iPhone camera's temporary recording is removed after the retained copy is made.
  assert.match(
    read("../ios/PreviewFileUploads.swift"),
    /Self\.copy\(video, into: target\)[\s\S]*?removeItem\(at: video\)/,
  );
  const androidLocation = read(
    "../android/src/main/java/org/amble/preview/PreviewLocationPermissions.java",
  );
  assert.doesNotMatch(androidLocation, /invoke\([^)]*, true, true\)/);

  // iOS 27 adds the public geolocation delegate; Amble asks first and answers per viewer.
  const location = read("../ios/PreviewLocationPermissions.swift");
  assert.match(
    source,
    /@available\(iOS 27\.0, \*\)\s+func webView\(_ webView: WKWebView, requestGeolocationPermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, decisionHandler: @escaping \(WKPermissionDecision\) -> Void\)/,
  );
  assert.match(source, /!contactHeld, !accessLost, let location else/);
  assert.match(source, /location\.request\(origin: origin, frame: frame, reply: decisionHandler\)/);
  assert.match(location, /to use this device’s location\?/);
  assert.match(location, /This preview may use your location until you leave/);
  assert.match(location, /requestWhenInUseAuthorization/);
  assert.match(location, /NSLocationWhenInUseUsageDescription/);
  assert.match(location, /policy\.begin/);
  assert.match(location, /PreviewLocationPolicy\.sameOrigin\(origin, frameOrigin\)/);
  assert.doesNotMatch(location, /UserDefaults|NSUserDefaults|Keychain/);
  assert.doesNotMatch(source, /navigator\.geolocation/);
  // Location is device access for the indicator, hold, departure and discard rules.
  assert.match(
    source,
    /var holdsDeviceAccess: Bool \{ media\?\.hasGrantedMedia == true \|\| location\?\.hasGrantedLocation == true \}/,
  );
  assert.match(source, /location\?\.systemPromptPending == true/);
  assert.match(source, /if holdsDeviceAccess \{ discardBrowser\(\) \}/);
  assert.match(source, /media\?\.cancel\(\); location\?\.cancel\(\); uploads\?\.cancel\(\)/);
  // The purpose string is configured with the app's other usage descriptions.
  const config = read("../../../app.config.js");
  assert.match(config, /NSLocationWhenInUseUsageDescription: locationPurpose/);
  assert.match(config, /app previews you explicitly approve/);
});

test("native developer swipes wire end-only edge/chrome navigation through existing destination owners", () => {
  const android = readFileSync(
    resolve(directory, "../android/src/main/java/org/amble/preview/PreviewActivity.java"),
    "utf8",
  );
  assert.match(source, /chrome\.addGestureRecognizer\(headerSwipe\)/);
  assert.match(source, /browser\.addGestureRecognizer\(swipe\)/);
  assert.match(source, /guard gesture\.state == \.ended else/);
  assert.match(source, /PreviewNavigation\.swipeDestination/);
  assert.match(source, /swipeBrowser === browser/);
  assert.match(source, /cancelled: !eligible/);
  assert.match(source, /UIApplication\.shared\.applicationState == \.active/);
  assert.match(android, /ACTION_UP[\s\S]*?PreviewNavigation\.swipeDestination/);
  assert.match(android, /swipeResumeGeneration==resumeGeneration/);
  assert.match(android, /ACTION_POINTER_DOWN[\s\S]*?swipeCandidate=false/);
  assert.match(android, /setAction\(android\.view\.MotionEvent\.ACTION_CANCEL\)/);
  assert.match(android, /setDestination\(next\)/);
});
