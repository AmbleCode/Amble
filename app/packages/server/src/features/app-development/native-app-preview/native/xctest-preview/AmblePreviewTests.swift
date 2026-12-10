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
    private var screenSizes: [Int: CGSize] = [:]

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

    // A folding device has two screens, and the main one is dark while it is open. Take the one
    // whose size matches the app's window.
    private func appScreen() -> XCUIScreen {
        let screens = XCUIScreen.screens
        guard screens.count > 1 else { return XCUIScreen.main }
        let window = app.windows.firstMatch.frame.size
        for (index, screen) in screens.enumerated() {
            let size = screenSizes[index] ?? screen.screenshot().image.size
            screenSizes[index] = size
            if abs(max(size.width, size.height) - max(window.width, window.height)) < 2,
               abs(min(size.width, size.height) - min(window.width, window.height)) < 2 { return screen }
        }
        return XCUIScreen.main
    }

    // A rotated device reports portrait pixels plus an orientation; viewers expect upright pixels.
    private func uprightPNG(_ shot: XCUIScreenshot) -> Data {
        let image = shot.image
        if image.imageOrientation == .up { return shot.pngRepresentation }
        let format = UIGraphicsImageRendererFormat()
        format.scale = image.scale
        format.opaque = true
        format.preferredRange = .standard
        return UIGraphicsImageRenderer(size: image.size, format: format).pngData { _ in image.draw(at: .zero) }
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
        guard app.state == .runningForeground,
              constantTimeEqual(request["token"] as? String ?? "", token),
              let next = request["sequence"] as? NSNumber, CFGetTypeID(next) == CFNumberGetTypeID(),
              next.doubleValue.rounded() == next.doubleValue, next.doubleValue <= 9_007_199_254_740_991,
              next.int64Value > sequence,
              let input = request["input"] as? [String: Any],
              let kind = input["kind"] as? String else {
            return ["token": token, "sequence": sequence, "ok": false, "code": "NATIVE_INPUT_INVALID"]
        }
        sequence = next.int64Value
        do {
            switch kind {
            case "tap": try tap(input)
            case "swipe": try swipe(input)
            case "text": try text(input)
            case "orientation": try orientation(input)
            case "stop": return ["token": token, "sequence": sequence, "ok": true, "stopped": true]
            default: throw NSError(domain: "AmblePreview", code: 3)
            }
            return ["token": token, "sequence": sequence, "ok": true, "width": app.frame.width, "height": app.frame.height]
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
        let surface: XCUIElement = XCUIScreen.screens.count > 1 ? app.windows.firstMatch : app
        return surface.coordinate(withNormalizedOffset: CGVector(dx: px.doubleValue / width.doubleValue, dy: py.doubleValue / height.doubleValue))
    }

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
    private func text(_ input: [String: Any]) throws {
        guard let value = input["text"] as? String, value.count <= 4096 else { throw NSError(domain: "AmblePreview", code: 5) }
        app.typeText(value)
    }
    private func orientation(_ input: [String: Any]) throws {
        guard let value = input["value"] as? String else { throw NSError(domain: "AmblePreview", code: 6) }
        if value == "landscape" { XCUIDevice.shared.orientation = .landscapeLeft }
        else if value == "portrait" { XCUIDevice.shared.orientation = .portrait }
        else { throw NSError(domain: "AmblePreview", code: 7) }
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
