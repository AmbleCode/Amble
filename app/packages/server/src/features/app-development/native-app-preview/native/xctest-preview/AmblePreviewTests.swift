import XCTest
import UIKit
import CoreFoundation
import Darwin

final class AmblePreviewTests: XCTestCase {
    private let maxRequestBytes = 16_384
    private var app: XCUIApplication!
    private var token = ""
    private var ipcURL: URL!
    private var sequence: Int64 = -1
    private var captureSequence: Int64 = -1
    private var elementsSequence: Int64 = -1
    private var screenSizes: [Int: CGSize] = [:]
    private var lastScreen = 0
    #if !os(watchOS)
    private let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    #endif

    // After the Home button the previewed app is behind the home screen, which then takes touches.
    private var front: XCUIApplication {
        #if os(watchOS)
        return app
        #else
        return app.state == .runningForeground ? app : home
        #endif
    }

    override func setUpWithError() throws {
        continueAfterFailure = false
        guard let bundle = ProcessInfo.processInfo.environment["LYRE_PREVIEW_BUNDLE"], bundle.count <= 200, bundle.range(of: "^[A-Za-z0-9.-]+(\\.[A-Za-z0-9-]+)+$", options: .regularExpression) != nil,
              let ipc = ProcessInfo.processInfo.environment["LYRE_PREVIEW_IPC"], !ipc.isEmpty,
              let suppliedToken = ProcessInfo.processInfo.environment["LYRE_PREVIEW_TOKEN"], suppliedToken.count == 64, suppliedToken.range(of: "^[0-9a-fA-F]{64}$", options: .regularExpression) != nil else {
            throw NSError(domain: "AmblePreview", code: 1)
        }
        token = suppliedToken
        guard ipc.hasPrefix("/"), FileManager.default.fileExists(atPath: ipc) else { throw NSError(domain: "AmblePreview", code: 7) }
        var isDirectory = ObjCBool(false)
        guard FileManager.default.fileExists(atPath: ipc, isDirectory: &isDirectory), isDirectory.boolValue else { throw NSError(domain: "AmblePreview", code: 8) }
        ipcURL = URL(fileURLWithPath: ipc, isDirectory: true).resolvingSymlinksInPath()
        app = XCUIApplication(bundleIdentifier: bundle)
        if app.state == .notRunning { app.launch() } else { app.activate() }
    }

    func testPreviewInput() throws {
        // Publish readiness only once the input loop is executing, after XCTest setup.
        try writeJSON(["token": token, "ready": true, "width": app.frame.width, "height": app.frame.height], name: "ready.json")
        let deadline = Date().addingTimeInterval(2 * 60 * 60)
        var lastRequest = Date()
        while Date() < deadline {
            if let request = try readRequest("request.json") {
                let response = handle(request)
                try writeJSON(response, name: "response.json")
                if response["stopped"] as? Bool == true { return }
                lastRequest = Date()
            }
            if let request = try readRequest("capture-request.json") {
                try writeJSON(capture(request), name: "capture-response.json")
                lastRequest = Date()
            }
            if let request = try readRequest("elements-request.json") {
                try writeJSON(elements(request), name: "elements-response.json")
                lastRequest = Date()
            }
            // Answer quickly while someone is watching or typing; rest when nobody is.
            let resting = Date().timeIntervalSince(lastRequest) > 2
            RunLoop.current.run(until: Date().addingTimeInterval(resting ? 0.05 : 0.005))
        }
        throw NSError(domain: "AmblePreview", code: 2)
    }

    private func capture(_ request: [String: Any]) -> [String: Any] {
        guard constantTimeEqual(request["token"] as? String ?? "", token),
              let next = request["sequence"] as? NSNumber, CFGetTypeID(next) == CFNumberGetTypeID(),
              next.doubleValue.rounded() == next.doubleValue, next.doubleValue <= 9_007_199_254_740_991,
              next.int64Value > captureSequence else {
            return ["token": token, "sequence": captureSequence, "ok": false]
        }
        captureSequence = next.int64Value
        do {
            try autoreleasepool { try write(uprightPNG(appScreen().screenshot()), name: "frame.png") }
            return ["token": token, "sequence": captureSequence, "ok": true]
        } catch {
            return ["token": token, "sequence": captureSequence, "ok": false]
        }
    }

    // The front app's accessibility tree, flattened: named or actionable elements with their frames
    // in points relative to the app. One snapshot call reads the whole tree at once.
    private func elements(_ request: [String: Any]) -> [String: Any] {
        guard constantTimeEqual(request["token"] as? String ?? "", token),
              let next = request["sequence"] as? NSNumber, CFGetTypeID(next) == CFNumberGetTypeID(),
              next.doubleValue.rounded() == next.doubleValue, next.doubleValue <= 9_007_199_254_740_991,
              next.int64Value > elementsSequence else {
            return ["token": token, "sequence": elementsSequence, "ok": false]
        }
        elementsSequence = next.int64Value
        do {
            let root = try front.snapshot()
            let origin = root.frame.origin
            let limit = 250
            var found: [[String: Any]] = []
            var truncated = false
            let actionable: Set<XCUIElement.ElementType> = [
                .button, .link, .textField, .secureTextField, .textView, .searchField, .switch,
                .toggle, .slider, .cell, .tab, .segmentedControl, .checkBox, .picker, .stepper, .menuItem,
            ]
            func walk(_ node: XCUIElementSnapshot) {
                if truncated { return }
                let frame = node.frame
                let name = node.label.isEmpty ? (node.title.isEmpty ? "" : node.title) : node.label
                let value = (node.value as? String) ?? ""
                let interactive = actionable.contains(node.elementType)
                if frame.width > 0, frame.height > 0, node.elementType != .application, node.elementType != .window,
                   !name.isEmpty || !node.identifier.isEmpty || !value.isEmpty || interactive {
                    if found.count >= limit { truncated = true; return }
                    var item: [String: Any] = [
                        "type": node.elementType.rawValue,
                        "x": frame.minX - origin.x, "y": frame.minY - origin.y, "w": frame.width, "h": frame.height,
                        "enabled": node.isEnabled, "interactive": interactive,
                    ]
                    if !name.isEmpty { item["label"] = String(name.prefix(200)) }
                    if !node.identifier.isEmpty { item["id"] = String(node.identifier.prefix(200)) }
                    if !value.isEmpty { item["value"] = String(value.prefix(200)) }
                    if node.hasFocus { item["focused"] = true }
                    found.append(item)
                }
                for child in node.children { walk(child) }
            }
            walk(root)
            return ["token": token, "sequence": elementsSequence, "ok": true,
                    "width": root.frame.width, "height": root.frame.height,
                    "truncated": truncated, "elements": found]
        } catch {
            return ["token": token, "sequence": elementsSequence, "ok": false]
        }
    }

    // A folding device has two screens, and the main one is dark while it is open. Take the one
    // whose size matches the app's window.
    private func appScreen() -> XCUIScreen {
        #if os(watchOS)
        return XCUIScreen.main
        #else
        let screens = XCUIScreen.screens
        guard screens.count > 1 else { return XCUIScreen.main }
        // Behind the home screen the app has no window to measure; keep the last screen used.
        guard app.state == .runningForeground else { return screens[lastScreen] }
        let window = app.windows.firstMatch.frame.size
        for (index, screen) in screens.enumerated() {
            let size = screenSizes[index] ?? screen.screenshot().image.size
            screenSizes[index] = size
            if abs(max(size.width, size.height) - max(window.width, window.height)) < 2,
               abs(min(size.width, size.height) - min(window.width, window.height)) < 2 {
                lastScreen = index
                return screen
            }
        }
        return XCUIScreen.main
        #endif
    }

    // A rotated device reports portrait pixels plus an orientation; viewers expect upright pixels.
    private func uprightPNG(_ shot: XCUIScreenshot) -> Data {
        #if os(watchOS)
        return shot.pngRepresentation
        #else
        let image = shot.image
        if image.imageOrientation == .up { return shot.pngRepresentation }
        let format = UIGraphicsImageRendererFormat()
        format.scale = image.scale
        format.opaque = true
        format.preferredRange = .standard
        return UIGraphicsImageRenderer(size: image.size, format: format).pngData { _ in image.draw(at: .zero) }
        #endif
    }

    private func readRequest(_ name: String) throws -> [String: Any]? {
        let url = ipcURL.appendingPathComponent(name)
        guard FileManager.default.fileExists(atPath: url.path) else { return nil }
        let descriptor = open(url.path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK)
        guard descriptor >= 0 else { throw NSError(domain: "AmblePreview", code: 9) }
        let handle = FileHandle(fileDescriptor: descriptor, closeOnDealloc: true)
        defer { try? handle.close() }
        var metadata = stat()
        guard fstat(descriptor, &metadata) == 0, metadata.st_mode & S_IFMT == S_IFREG,
              metadata.st_size <= maxRequestBytes else { throw NSError(domain: "AmblePreview", code: 9) }
        let data = try handle.read(upToCount: maxRequestBytes + 1) ?? Data()
        guard data.count <= maxRequestBytes else { return nil }
        try? FileManager.default.removeItem(at: url)
        let value = try JSONSerialization.jsonObject(with: data)
        return value as? [String: Any]
    }

    private func handle(_ request: [String: Any]) -> [String: Any] {
        guard constantTimeEqual(request["token"] as? String ?? "", token),
              let next = request["sequence"] as? NSNumber, CFGetTypeID(next) == CFNumberGetTypeID(),
              next.doubleValue.rounded() == next.doubleValue, next.doubleValue <= 9_007_199_254_740_991,
              next.int64Value > sequence,
              let input = request["input"] as? [String: Any],
              let kind = input["kind"] as? String else {
            return ["token": token, "sequence": sequence, "ok": false, "code": "NATIVE_INPUT_INVALID"]
        }
        sequence = next.int64Value
        var noField = false
        do {
            switch kind {
            case "tap": try tap(input)
            case "swipe": try swipe(input)
            case "text": noField = !(try text(input))
            case "orientation": try orientation(input)
            case "button": try button(input)
            case "crown": try crown(input)
            case "stop": return ["token": token, "sequence": sequence, "ok": true, "stopped": true]
            default: throw NSError(domain: "AmblePreview", code: 3)
            }
            var response: [String: Any] = ["token": token, "sequence": sequence, "ok": true, "width": front.frame.width, "height": front.frame.height]
            if noField { response["noField"] = true }
            return response
        } catch {
            return ["token": token, "sequence": sequence, "ok": false, "code": "NATIVE_INPUT_FAILED"]
        }
    }

    private func constantTimeEqual(_ left: String, _ right: String) -> Bool {
        let a = Array(left.utf8), b = Array(right.utf8)
        var result = a.count ^ b.count
        for index in 0..<max(a.count, b.count) { result |= Int(index < a.count ? a[index] : 0) ^ Int(index < b.count ? b[index] : 0) }
        return result == 0
    }

    private func point(_ input: [String: Any], x: String, y: String) throws -> XCUICoordinate {
        guard let px = input[x] as? NSNumber, let py = input[y] as? NSNumber,
              let width = input["width"] as? NSNumber, let height = input["height"] as? NSNumber,
              [px, py, width, height].allSatisfy({ CFGetTypeID($0) == CFNumberGetTypeID() && $0.doubleValue.isFinite && $0.doubleValue.rounded() == $0.doubleValue }),
              width.doubleValue > 0, height.doubleValue > 0, width.doubleValue <= 7680, height.doubleValue <= 7680,
              px.doubleValue >= 0, py.doubleValue >= 0,
              px.doubleValue < width.doubleValue, py.doubleValue < height.doubleValue else { throw NSError(domain: "AmblePreview", code: 4) }
        // With two screens the app object keeps the closed screen's shape; its window does not.
        #if os(watchOS)
        let surface: XCUIElement = app
        #else
        if let coordinate = windowedPoint(px.doubleValue / width.doubleValue, py.doubleValue / height.doubleValue,
                                       landscape: width.doubleValue > height.doubleValue) {
            return coordinate
        }
        let surface: XCUIElement = XCUIScreen.screens.count > 1 ? front.windows.firstMatch : front
        #endif
        return surface.coordinate(withNormalizedOffset: CGVector(dx: px.doubleValue / width.doubleValue, dy: py.doubleValue / height.doubleValue))
    }

    #if !os(watchOS)
    // On an iPad an app can fill only part of the screen (windowed, or an iPhone app). Its app
    // element then reports the window's size at the screen's corner, so offsets from it miss.
    // The picture is the whole screen: aim from the window's real position instead.
    private func windowedPoint(_ fx: Double, _ fy: Double, landscape: Bool) -> XCUICoordinate? {
        guard UIDevice.current.userInterfaceIdiom == .pad, XCUIScreen.screens.count == 1 else { return nil }
        let window = front.windows.firstMatch
        guard window.exists else { return nil }
        let frame = window.frame
        let size = screenSizes[0] ?? XCUIScreen.main.screenshot().image.size
        screenSizes[0] = size
        let long = max(size.width, size.height), short = min(size.width, size.height)
        let screen = CGSize(width: landscape ? long : short, height: landscape ? short : long)
        guard frame.width < screen.width - 1 || frame.height < screen.height - 1 else { return nil }
        return window.coordinate(withNormalizedOffset: .zero)
            .withOffset(CGVector(dx: fx * screen.width - frame.minX, dy: fy * screen.height - frame.minY))
    }
    #endif

    private func tap(_ input: [String: Any]) throws { try point(input, x: "x", y: "y").tap() }
    private func swipe(_ input: [String: Any]) throws {
        let from = try point(input, x: "x1", y: "y1")
        let to = try point(input, x: "x2", y: "y2")
        // A swipe that ends where it started is a press and hold for its duration.
        if let x1 = input["x1"] as? NSNumber, let y1 = input["y1"] as? NSNumber,
           x1 == input["x2"] as? NSNumber, y1 == input["y2"] as? NSNumber,
           let duration = input["durationMs"] as? NSNumber {
            from.press(forDuration: min(max(duration.doubleValue, 1), 30_000) / 1000)
            return
        }
        from.press(forDuration: 0.05, thenDragTo: to)
    }
    // False means nothing was typed, so the viewer can say so.
    private func text(_ input: [String: Any]) throws -> Bool {
        // The Node bridge caps the whole request at 16 KiB; retain the same
        // 12 KiB UTF-8 text ceiling so CJK and emoji never overflow the helper.
        guard let value = input["text"] as? String, value.count <= 4096,
              value.utf8.count <= 12 * 1024 else { throw NSError(domain: "AmblePreview", code: 5) }
        // Typing with no focused field (or behind the home screen, or on a watch) fails the whole
        // test run, which would end the preview. XCTest makes this same focus check before failing.
        #if !os(watchOS)
        guard app.state == .runningForeground else { return false }
        let focused = app.descendants(matching: .any).matching(NSPredicate(format: "hasKeyboardFocus == true"))
        guard focused.count > 0 else { return false }
        type(value)
        return true
        #else
        return false
        #endif
    }
    // `typeText` puts an arrow into the field as an unknown character, so arrows are pressed as keys.
    #if !os(watchOS)
    private func type(_ value: String) {
        #if os(iOS)
        let arrows: [Character: XCUIKeyboardKey] = [
            "\u{F700}": .upArrow, "\u{F701}": .downArrow, "\u{F702}": .leftArrow, "\u{F703}": .rightArrow,
        ]
        var plain = ""
        for character in value {
            guard let arrow = arrows[character] else { plain.append(character); continue }
            if !plain.isEmpty { app.typeText(plain); plain = "" }
            app.typeKey(arrow, modifierFlags: [])
        }
        if !plain.isEmpty { app.typeText(plain) }
        #else
        app.typeText(value)
        #endif
    }
    #endif
    // Only the buttons Apple's public testing API can press. A device without one ignores it.
    private func button(_ input: [String: Any]) throws {
        let name = input["value"] as? String
        if name == "home" {
            #if !os(watchOS)
            XCUIDevice.shared.press(.home)
            #endif
        } else if name == "action" {
            if XCUIDevice.shared.hasHardwareButton(.action) { XCUIDevice.shared.press(.action) }
        } else {
            throw NSError(domain: "AmblePreview", code: 11)
        }
    }
    private func crown(_ input: [String: Any]) throws {
        #if os(watchOS)
        guard let delta = input["delta"] as? NSNumber, CFGetTypeID(delta) == CFNumberGetTypeID(),
              delta.doubleValue.isFinite, abs(delta.doubleValue) <= 10 else { throw NSError(domain: "AmblePreview", code: 12) }
        XCUIDevice.shared.rotateDigitalCrown(delta: CGFloat(delta.doubleValue))
        #endif
    }
    private func orientation(_ input: [String: Any]) throws {
        #if !os(watchOS)
        guard let value = input["value"] as? String else { throw NSError(domain: "AmblePreview", code: 6) }
        if value == "landscape" { XCUIDevice.shared.orientation = .landscapeLeft }
        else if value == "portrait" { XCUIDevice.shared.orientation = .portrait }
        else { throw NSError(domain: "AmblePreview", code: 7) }
        #endif
    }
    private func writeJSON(_ value: [String: Any], name: String) throws {
        try write(JSONSerialization.data(withJSONObject: value, options: [.sortedKeys]), name: name)
    }
    private func write(_ data: Data, name: String) throws {
        let target = ipcURL.appendingPathComponent(name)
        try data.write(to: target, options: .atomic)
        try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: target.path)
    }
}
