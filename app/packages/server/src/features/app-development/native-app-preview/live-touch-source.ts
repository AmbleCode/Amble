/**
 * Swift source of the live-touch helper: a tiny command-line program that sends one finger's
 * press, move and release to a booted iOS Simulator as it happens, so an in-app drag follows the
 * pointer instead of being replayed when the pointer is released.
 *
 * Adapted from `HIDInjector.swift` in EvanBacon/serve-sim (Apache-2.0): the touch message and
 * HID client calls. It reaches Apple's private CoreSimulator and SimulatorKit frameworks through
 * the Objective-C runtime, which public XCTest cannot do. The host compiles it with the user's
 * own Xcode on first use and falls back to XCTest taps and drags when it cannot.
 *
 * Protocol: the simulator UDID is the only argument. After "ready" is printed, each stdin line is
 * `d|m|u x y` (down, move, up) with x and y as 0...1 fractions of the portrait screen. A line the
 * helper cannot send prints "error" and the host stops using it.
 */
export const LIVE_TOUCH_SWIFT = String.raw`import Foundation

setvbuf(stdout, nil, _IOLBF, 0)
func fail(_ message: String) -> Never { print("fatal \(message)"); exit(2) }

guard CommandLine.arguments.count == 2, UUID(uuidString: CommandLine.arguments[1]) != nil else { fail("udid") }
let udid = CommandLine.arguments[1].uppercased()

func developerDir() -> String {
    let process = Process(), pipe = Pipe()
    process.executableURL = URL(fileURLWithPath: "/usr/bin/xcode-select")
    process.arguments = ["-p"]
    process.standardOutput = pipe
    do { try process.run() } catch { return "/Applications/Xcode.app/Contents/Developer" }
    process.waitUntilExit()
    return String(data: pipe.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8)?
        .trimmingCharacters(in: .whitespacesAndNewlines) ?? "/Applications/Xcode.app/Contents/Developer"
}

let dev = developerDir()
for path in [
    "/Library/Developer/PrivateFrameworks/CoreSimulator.framework/CoreSimulator",
    "\(dev)/Library/PrivateFrameworks/CoreSimulator.framework/CoreSimulator",
    "\(dev)/../SharedFrameworks/SimulatorKit.framework/SimulatorKit",
    "\(dev)/Library/PrivateFrameworks/SimulatorKit.framework/SimulatorKit",
] { _ = dlopen(path, RTLD_NOW) }

guard let contextClass = NSClassFromString("SimServiceContext") as? NSObject.Type else { fail("context") }
guard let context = contextClass.perform(NSSelectorFromString("sharedServiceContextForDeveloperDir:error:"), with: dev, with: nil)?
        .takeUnretainedValue() as? NSObject else { fail("context") }
guard let deviceSet = context.perform(NSSelectorFromString("defaultDeviceSetWithError:"), with: nil)?
        .takeUnretainedValue() as? NSObject else { fail("deviceset") }
guard let devices = deviceSet.value(forKey: "devices") as? [NSObject],
      let device = devices.first(where: { ($0.value(forKey: "UDID") as? NSUUID)?.uuidString == udid }) else { fail("device") }
guard (device.value(forKey: "state") as? NSNumber)?.intValue == 3 else { fail("not-booted") }

// The simulator only acts on touches while something is attached to its display, so register empty
// screen callbacks the way a viewer would. Nothing is read from the framebuffer.
@objc protocol FramebufferDescriptor {
    @objc(registerScreenCallbacksWithUUID:callbackQueue:frameCallback:surfacesChangedCallback:propertiesChangedCallback:)
    func registerScreenCallbacks(uuid: UUID, callbackQueue: DispatchQueue,
                                 frameCallback: @convention(block) @escaping () -> Void,
                                 surfacesChangedCallback: @convention(block) @escaping () -> Void,
                                 propertiesChangedCallback: @convention(block) @escaping () -> Void)
}
let displayQueue = DispatchQueue(label: "display")
var attachedDisplays: [NSObject] = []
if let io = device.perform(NSSelectorFromString("io"))?.takeUnretainedValue() as? NSObject {
    io.perform(NSSelectorFromString("updateIOPorts"))
    let portIdentifier = NSSelectorFromString("portIdentifier"), descriptorSelector = NSSelectorFromString("descriptor")
    for port in (io.value(forKey: "deviceIOPorts") as? [NSObject]) ?? [] {
        guard port.responds(to: portIdentifier), let id = port.perform(portIdentifier)?.takeUnretainedValue(),
              "\(id)" == "com.apple.framebuffer.display", port.responds(to: descriptorSelector),
              let descriptor = port.perform(descriptorSelector)?.takeUnretainedValue() as? NSObject,
              descriptor.responds(to: NSSelectorFromString("framebufferSurface")) else { continue }
        let nothing: @convention(block) () -> Void = {}
        (descriptor as AnyObject).registerScreenCallbacks(uuid: UUID(), callbackQueue: displayQueue,
            frameCallback: nothing, surfacesChangedCallback: nothing, propertiesChangedCallback: nothing)
        attachedDisplays.append(descriptor)
    }
}

typealias MouseFunc = @convention(c) (UnsafePointer<CGPoint>, UnsafePointer<CGPoint>?, UInt32, Int32, CGFloat, CGFloat, UInt32) -> UnsafeMutableRawPointer?
guard let mousePointer = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "IndigoHIDMessageForMouseNSEvent") else { fail("symbol") }
let mouse = unsafeBitCast(mousePointer, to: MouseFunc.self)

guard let hidClass = NSClassFromString("_TtC12SimulatorKit24SimDeviceLegacyHIDClient") else { fail("hid-class") }
typealias HIDInit = @convention(c) (AnyObject, Selector, AnyObject, AutoreleasingUnsafeMutablePointer<NSError?>) -> AnyObject?
let initSelector = NSSelectorFromString("initWithDevice:error:")
guard let initImplementation = class_getMethodImplementation(hidClass, initSelector) else { fail("hid-init") }
var initError: NSError?
guard let client = unsafeBitCast(initImplementation, to: HIDInit.self)(hidClass.alloc(), initSelector, device, &initError) as? NSObject else { fail("hid-client") }

let queue = DispatchQueue(label: "touch", qos: .userInteractive)
let sendSelector = NSSelectorFromString("sendWithMessage:freeWhenDone:completionQueue:completion:")
typealias SendFunc = @convention(c) (AnyObject, Selector, UnsafeMutableRawPointer, ObjCBool, AnyObject?, AnyObject?) -> Void
guard let sendImplementation = class_getMethodImplementation(object_getClass(client)!, sendSelector) else { fail("hid-send") }
let send = unsafeBitCast(sendImplementation, to: SendFunc.self)
let completion: @convention(block) (NSError?) -> Void = { error in if error != nil { print("error"); exit(3) } }

func touch(_ kind: Character, _ x: Double, _ y: Double) -> Bool {
    // 1 is a press and a drag in progress (the C function rejects "dragged"), 2 is a release.
    var point = CGPoint(x: min(max(x, 0), 1), y: min(max(y, 0), 1))
    guard let message = mouse(&point, nil, 0x32, kind == "u" ? 2 : 1, 1.0, 1.0, 0) else { return false }
    send(client, sendSelector, message, ObjCBool(true), queue, completion as AnyObject)
    return true
}

print("ready")
while let line = readLine() {
    let parts = line.split(separator: " ")
    guard parts.count == 3, let kind = parts[0].first, "dmu".contains(kind),
          let x = Double(parts[1]), let y = Double(parts[2]), touch(kind, x, y) else { print("error"); exit(3) }
}
`;
