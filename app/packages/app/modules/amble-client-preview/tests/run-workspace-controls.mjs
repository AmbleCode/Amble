import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const directory = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(resolve(directory, "../ios/PreviewViewController.swift"), "utf8");
function method(start, end) {
  const first = source.indexOf(start);
  const last = source.indexOf(end, first);
  if (first < 0 || last < 0) throw new Error(`Native method unavailable: ${start}`);
  return source.slice(first, last);
}

// Compile the production methods unchanged with controlled platform callbacks.
// This proves ordering and one-shot delivery, not UIKit/WebKit device rendering.
const capture = method("  func captureViewport(", "  private static func boundedJpegDataUrl(");
const controls = method(
  "  private func performControlsAction(",
  "  @objc private func showControls(",
);
const fixture = `import Foundation
import CoreGraphics
struct TestDeadline {
  let seconds: Double
  static func now() -> TestDeadline { TestDeadline(seconds: 0) }
  static func + (left: TestDeadline, right: Double) -> TestDeadline {
    TestDeadline(seconds: left.seconds + right)
  }
}
final class DispatchWorkItem {
  var cancelled = false
  let block: () -> Void
  init(block: @escaping () -> Void) { self.block = block }
  func cancel() { cancelled = true }
}
final class DispatchQueue {
  static let main = DispatchQueue()
  var scheduled: [(TestDeadline, DispatchWorkItem)] = []
  func asyncAfter(deadline: TestDeadline, execute: DispatchWorkItem) {
    scheduled.append((deadline, execute))
  }
  func expire() {
    let pending = scheduled; scheduled = []
    for (_, item) in pending where !item.cancelled { item.block() }
  }
}
enum TestApplicationState { case active, inactive, background }
final class UIApplication {
  static let shared = UIApplication()
  var applicationState = TestApplicationState.active
}
final class WKSnapshotConfiguration {
  var rect = CGRect.null
  var snapshotWidth: NSNumber?
  var afterScreenUpdates = true
}
struct TestTraits { var displayScale = 3.0 }
final class WKWebView {
  var bounds = CGRect(x: 0, y: 0, width: 390, height: 844)
  var window: Bool? = true
  var traitCollection = TestTraits()
  var layoutBounds: CGRect?
  var configuration: WKSnapshotConfiguration?
  var displayedFrame: String?
  var reply: ((String?, Error?) -> Void)?
  func layoutIfNeeded() { if let layoutBounds { bounds = layoutBounds } }
  func takeSnapshot(with configuration: WKSnapshotConfiguration,
                    completionHandler: @escaping (String?, Error?) -> Void) {
    self.configuration = configuration
    reply = completionHandler
    if !configuration.afterScreenUpdates, let displayedFrame {
      completionHandler(displayedFrame, nil)
    }
  }
}
final class UIAlertController {
  var dismissed = false
  var completion: (() -> Void)?
  func dismiss(animated: Bool, completion: @escaping () -> Void) {
    precondition(animated); dismissed = true; self.completion = completion
  }
}
final class PreviewViewController {
  var workspaceTools = true
  var stopped = false
  var suspended = false
  var captureGeneration = 0
  var browser: WKWebView? = WKWebView()
  var onAction: ((String) -> Void)?
  static func boundedJpegDataUrl(_ image: String?) -> String? {
    image == "unencodable" ? nil : image
  }
${capture}
${controls}
  func choose(_ action: String, sheet: UIAlertController) {
    performControlsAction(action, from: sheet)
  }
}

var passed = 0
for action in ["tools", "screenshot", "agent", "close"] {
  let owner = PreviewViewController(), sheet = UIAlertController()
  var received: [String] = []
  owner.onAction = { received.append($0) }
  owner.choose(action, sheet: sheet)
  precondition(sheet.dismissed && received.isEmpty, "departure waits for menu dismissal")
  sheet.completion?()
  precondition(received == [action], "menu completion routes the original action")
  passed += 1
}
do {
  let owner = PreviewViewController()
  owner.browser?.displayedFrame = "displayed viewport"
  var received: [String?] = []
  owner.captureViewport { received.append($0) }
  precondition(received.count == 1 && received[0] == "displayed viewport",
    "a static page captures without waiting for another screen update")
  DispatchQueue.main.expire()
  precondition(received.count == 1, "immediate capture completes only once")
  passed += 1
}
for (width, height, scale) in [(390.0, 844.0, 3.0), (932.0, 430.0, 3.0), (320.0, 480.0, 1.0)] {
  let owner = PreviewViewController()
  let browser = owner.browser!
  browser.layoutBounds = CGRect(x: 0, y: 0, width: width, height: height)
  browser.traitCollection.displayScale = scale
  owner.captureViewport { _ in }
  let configuration = browser.configuration!
  precondition(configuration.rect == browser.bounds, "snapshot uses the settled viewport only")
  precondition(!configuration.afterScreenUpdates, "snapshot consumes the already displayed frame")
  let outputWidth = configuration.snapshotWidth!.doubleValue * scale
  let outputHeight = outputWidth * height / width
  precondition(max(outputWidth, outputHeight) <= 2048.000001, "allocation is bounded before WebKit captures")
  precondition(outputWidth <= width * scale, "small captures are not upscaled")
  browser.reply?("viewport", nil)
  DispatchQueue.main.expire()
  passed += 1
}
do {
  let owner = PreviewViewController()
  var received: [String?] = []
  owner.captureViewport { received.append($0) }
  precondition(received.isEmpty, "capture awaits WebKit")
  owner.browser?.reply?("viewport", nil)
  DispatchQueue.main.expire()
  precondition(received.count == 1 && received[0] == "viewport", "successful snapshot survives timeout")
  passed += 1
}
do {
  let owner = PreviewViewController()
  var received: [String?] = []
  owner.captureViewport { received.append($0) }
  precondition(DispatchQueue.main.scheduled.last?.0.seconds == 2, "snapshot has a bounded deadline")
  DispatchQueue.main.expire()
  precondition(received.count == 1 && received[0] == nil, "stalled optional snapshot releases tools")
  owner.browser?.reply?("late viewport", nil)
  precondition(received.count == 1, "late snapshot cannot route a second departure")
  passed += 1
}
do {
  let owner = PreviewViewController()
  let original = owner.browser
  var received: [String?] = []
  owner.captureViewport { received.append($0) }
  owner.browser = WKWebView()
  original?.reply?("stale viewport", nil)
  DispatchQueue.main.expire()
  precondition(received.count == 1 && received[0] == nil, "replaced document cannot supply a capture")
  passed += 1
}
for failure in ["nil image", "WebKit error", "encoding"] {
  let owner = PreviewViewController()
  var received: [String?] = []
  owner.captureViewport { received.append($0) }
  owner.browser?.reply?(failure == "nil image" ? nil : (failure == "encoding" ? "unencodable" : "viewport"),
    failure == "WebKit error" ? NSError(domain: "Test", code: 1) : nil)
  DispatchQueue.main.expire()
  precondition(received.count == 1 && received[0] == nil, "snapshot failure releases tools once")
  passed += 1
}
for stale in ["suspended", "stopped", "background", "offscreen", "resized", "navigation", "suspend and resume"] {
  let owner = PreviewViewController()
  var received: [String?] = []
  owner.captureViewport { received.append($0) }
  if stale == "suspended" { owner.suspended = true }
  if stale == "stopped" { owner.stopped = true }
  if stale == "background" { UIApplication.shared.applicationState = .background }
  if stale == "offscreen" { owner.browser?.window = nil }
  if stale == "resized" { owner.browser?.bounds.size.width = 844 }
  if stale == "navigation" || stale == "suspend and resume" { owner.captureGeneration += 1 }
  owner.browser?.reply?("stale viewport", nil)
  DispatchQueue.main.expire()
  precondition(received.count == 1 && received[0] == nil, "stale capture rejected: " + stale)
  UIApplication.shared.applicationState = .active
  passed += 1
}
for unavailable in ["no grant", "stopped", "suspended", "inactive", "background", "offscreen", "missing",
  "zero width", "zero height", "nonfinite width", "nonfinite height", "zero scale", "nonfinite scale"] {
  let owner = PreviewViewController()
  if unavailable == "no grant" { owner.workspaceTools = false }
  if unavailable == "stopped" { owner.stopped = true }
  if unavailable == "suspended" { owner.suspended = true }
  if unavailable == "inactive" { UIApplication.shared.applicationState = .inactive }
  if unavailable == "background" { UIApplication.shared.applicationState = .background }
  if unavailable == "offscreen" { owner.browser?.window = nil }
  if unavailable == "missing" { owner.browser = nil }
  if unavailable == "zero width" { owner.browser?.bounds.size.width = 0 }
  if unavailable == "zero height" { owner.browser?.bounds.size.height = 0 }
  if unavailable == "nonfinite width" { owner.browser?.bounds.size.width = .infinity }
  if unavailable == "nonfinite height" { owner.browser?.bounds.size.height = .infinity }
  if unavailable == "zero scale" { owner.browser?.traitCollection.displayScale = 0 }
  if unavailable == "nonfinite scale" { owner.browser?.traitCollection.displayScale = .nan }
  var received: [String?] = []
  owner.captureViewport { received.append($0) }
  precondition(received.count == 1 && received[0] == nil, "unavailable capture: " + unavailable)
  precondition(owner.browser?.reply == nil, "unavailable capture never asks WebKit")
  precondition(DispatchQueue.main.scheduled.isEmpty, "unavailable capture creates no timer")
  UIApplication.shared.applicationState = .active
  passed += 1
}
do {
  var owner: PreviewViewController? = PreviewViewController()
  let sheet = UIAlertController()
  var received: [String] = []
  owner?.onAction = { received.append($0) }
  owner?.choose("tools", sheet: sheet)
  owner = nil
  sheet.completion?()
  precondition(received.isEmpty, "disposed viewer cannot route a delayed menu action")
  passed += 1
}
do {
  var owner: PreviewViewController? = PreviewViewController()
  let browser = owner?.browser
  var received: [String?] = []
  owner?.captureViewport { received.append($0) }
  owner = nil
  browser?.reply?("disposed viewport", nil)
  DispatchQueue.main.expire()
  precondition(received.count == 1 && received[0] == nil, "disposed viewer cannot supply a capture")
  passed += 1
}
print("PASS: \\(passed) modeled native controls/capture cases")
`;
const tempRoot = resolve(tmpdir());
const output = mkdtempSync(join(tempRoot, "amble-preview-controls-"));
function removeOwnedOutput() {
  if (dirname(output) !== tempRoot || !basename(output).startsWith("amble-preview-controls-"))
    throw new Error("Refusing cleanup outside the owned native-test directory");
  rmSync(output, { recursive: true, force: true });
}
try {
  const main = join(output, "main.swift");
  const executable = join(
    output,
    process.platform === "win32" ? "controls-tests.exe" : "controls-tests",
  );
  writeFileSync(main, fixture);
  const compiler = process.platform === "darwin" ? "xcrun" : "swiftc";
  const args = [...(process.platform === "darwin" ? ["swiftc"] : []), main, "-o", executable];
  execFileSync(compiler, args, { stdio: "inherit" });
  execFileSync(executable, { stdio: "inherit" });
} finally {
  removeOwnedOutput();
}
