import AudioToolbox
import CoreGraphics
import CoreMedia
import Foundation
import ScreenCaptureKit

// Amble macOS system-audio capture helper.
//
// Contract (consumed by the Electron main bridge):
//   argv[1]  decimal CGDirectDisplayID of the single selected display
//   stdout   repeated frames: uint32 LE byte length, then interleaved stereo
//            Float32 LE samples @ 48 kHz (little-endian)
//   stderr   fixed single-token status lines only; never raw errors or audio data
//
// Exits cleanly on stdin EOF, SIGINT/SIGTERM/SIGHUP, capture error, or write
// failure. Never persists PCM.
//
// Consent: when screen-capture preflight is false, the helper asks for the
// genuine system consent sheet once (CGRequestScreenCaptureAccess) and then
// exits `not-authorized`; the host reconnects or the user restarts. macOS owns
// recording consent. Screen preflight is not proof of audio authorization:
// startCapture can still deny or stop, and the host fails closed in that case.

let sampleRate = 48_000
let channelCount = 2

enum Status {
    static func emit(_ token: String) {
        FileHandle.standardError.write(Data((token + "\n").utf8))
    }
    static func fail(_ token: String) -> Never {
        emit(token)
        exit(2)
    }
    static let ready = "ready"
    static let captureError = "capture-error"
    static let writeFailed = "stdout-write-failed"
    static let disposed = "disposed"
}

func parseDisplayID(_ raw: String) -> CGDirectDisplayID? {
    guard !raw.isEmpty, raw.allSatisfy({ $0.isASCII && $0.isNumber }) else { return nil }
    guard let value = UInt32(raw), value > 0 else { return nil }
    return CGDirectDisplayID(value)
}

/// Blocking bounded write. Drains the pipe instead of busy-looping. The
/// sample-handler queue is serial, so a slow reader backpressures the producer
/// and the OS drops samples rather than this process buffering without bound.
func writeAll(_ bytes: UnsafeRawBufferPointer) -> Bool {
    var offset = 0
    while offset < bytes.count {
        let n = Darwin.write(1, bytes.baseAddress! + offset, bytes.count - offset)
        if n <= 0 {
            if errno == EINTR { continue }
            return false
        }
        offset += n
    }
    return true
}

final class AudioWriter: NSObject, SCStreamOutput, SCStreamDelegate {
    private let lock = NSLock()
    private var stopRequestedFlag = false
    /// Shared with the main task so a stream error unblocks `stopGate.wait()`.
    private let stopGate: StopGate

    init(stopGate: StopGate) {
        self.stopGate = stopGate
        super.init()
    }

    func requestStop() {
        lock.lock(); stopRequestedFlag = true; lock.unlock()
    }

    private var isStopRequested: Bool {
        lock.lock(); defer { lock.unlock() }; return stopRequestedFlag
    }

    func stream(_ stream: SCStream, didOutputSampleBuffer sampleBuffer: CMSampleBuffer, of type: SCStreamOutputType) {
        // Only the .audio output is registered; never handle screen or microphone.
        guard type == .audio, !isStopRequested else { return }
        guard CMSampleBufferIsValid(sampleBuffer),
              let format = CMSampleBufferGetFormatDescription(sampleBuffer) else { return }
        guard let asbdPointer = CMAudioFormatDescriptionGetStreamBasicDescription(format) else { return }
        let asbd = asbdPointer.pointee

        // Two-pass: ask for the required list size (bufferListOut may be NULL),
        // then allocate and fill it.
        var needed = 0
        let probeStatus = CMSampleBufferGetAudioBufferListWithRetainedBlockBuffer(
            sampleBuffer,
            bufferListSizeNeededOut: &needed,
            bufferListOut: nil,
            bufferListSize: 0,
            blockBufferAllocator: nil,
            blockBufferMemoryAllocator: nil,
            flags: 0,
            blockBufferOut: nil)
        guard probeStatus == noErr, needed > 0, needed <= 4096 else { return }
        let listSize = Int(needed)

        let listStorage = UnsafeMutableRawPointer.allocate(
            byteCount: listSize, alignment: MemoryLayout<AudioBufferList>.alignment)
        defer { listStorage.deallocate() }
        var blockBuffer: CMBlockBuffer?
        let fillStatus = CMSampleBufferGetAudioBufferListWithRetainedBlockBuffer(
            sampleBuffer,
            bufferListSizeNeededOut: &needed,
            bufferListOut: listStorage.assumingMemoryBound(to: AudioBufferList.self),
            bufferListSize: listSize,
            blockBufferAllocator: nil,
            blockBufferMemoryAllocator: nil,
            flags: kCMSampleBufferFlag_AudioBufferList_Assure16ByteAlignment,
            blockBufferOut: &blockBuffer)
        guard fillStatus == noErr else { return }

        let list = UnsafeMutableAudioBufferListPointer(
            listStorage.assumingMemoryBound(to: AudioBufferList.self))
        guard list.count >= 1, list.count <= 32, asbd.mSampleRate == Double(sampleRate) else { return }

        // The buffer list is the authority on layout, not mChannelsPerFrame.
        let channelsPerBuffer = (0..<list.count).map { Int(list[$0].mNumberChannels) }
        guard case let .success(layout) = AudioConverter.inspect(
            asbd: asbd, bufferCount: list.count, channelsPerBuffer: channelsPerBuffer) else { return }

        let sampleBytes = MemoryLayout<Float>.size
        var interleaved: [Float]?

        switch layout {
        case .mono:
            guard let data = list[0].mData else { return }
            let bytesPerFrame = sampleBytes
            let frames = min(
                CMSampleBufferGetNumSamples(sampleBuffer),
                4800,
                AudioConverter.availableFrames(
                    mDataByteSize: Int(list[0].mDataByteSize), bytesPerFrame: bytesPerFrame))
            guard frames > 0 else { return }
            interleaved = AudioConverter.toInterleavedStereo(
                source: UnsafeRawPointer(data).assumingMemoryBound(to: Float.self),
                layout: layout, frames: frames)

        case let .interleaved(channels):
            guard let data = list[0].mData else { return }
            let bytesPerFrame = channels * sampleBytes
            let frames = min(
                CMSampleBufferGetNumSamples(sampleBuffer),
                4800,
                AudioConverter.availableFrames(
                    mDataByteSize: Int(list[0].mDataByteSize), bytesPerFrame: bytesPerFrame))
            guard frames > 0 else { return }
            interleaved = AudioConverter.toInterleavedStereo(
                source: UnsafeRawPointer(data).assumingMemoryBound(to: Float.self),
                layout: layout, frames: frames)

        case let .planar(channels):
            // Each planar buffer is a separate channel; read them independently
            // rather than assuming one contiguous block.
            var bases: [UnsafePointer<Float>] = []
            var usable = min(CMSampleBufferGetNumSamples(sampleBuffer), 4800)
            for index in 0..<min(channels, list.count) {
                guard let data = list[index].mData else { return }
                let frames = AudioConverter.availableFrames(
                    mDataByteSize: Int(list[index].mDataByteSize), bytesPerFrame: sampleBytes)
                usable = min(usable, frames)
                bases.append(UnsafeRawPointer(data).assumingMemoryBound(to: Float.self))
            }
            guard usable > 0 else { return }
            interleaved = AudioConverter.toInterleavedStereo(planar: bases, frames: usable)
        }

        guard let interleaved, !interleaved.isEmpty else { return }

        // Emit as one or more length-prefixed packets, each bounded so a slow
        // reader backpressures rather than growing an unbounded buffer.
        for packet in AudioConverter.packetize(interleaved: interleaved) {
            let payload = packet.withUnsafeBufferPointer { buf -> [UInt8] in
                let byteCount = buf.count * sampleBytes
                var out = [UInt8]()
                out.reserveCapacity(4 + byteCount)
                withUnsafeBytes(of: UInt32(byteCount).littleEndian) { out.append(contentsOf: $0) }
                for sample in buf {
                    withUnsafeBytes(of: sample.bitPattern.littleEndian) { out.append(contentsOf: $0) }
                }
                return out
            }
            if !payload.withUnsafeBytes({ writeAll($0) }) {
                Status.emit(Status.writeFailed)
                exit(3)
            }
        }
    }

    func stream(_ stream: SCStream, didStopWithError error: Error) {
        let ns = error as NSError
        Status.emit(ns.code == -3801 ? "stopped" : Status.captureError)
        // Release the main task. Without this the helper would sit in
        // stopGate.wait() forever after an unexpected stream failure, holding the
        // process open with no frames and no further status.
        stopGate.signal()
    }
}

/// Event-driven stop gate. `signal()` resumes the single waiter, so the main
/// task never blocks a cooperative thread on a semaphore (which is an error in
/// the Swift 6 language mode).
final class StopGate: @unchecked Sendable {
    private let lock = NSLock()
    private var signalled = false
    private var waiter: CheckedContinuation<Void, Never>?

    func signal() {
        lock.lock()
        if signalled {
            lock.unlock()
            return
        }
        signalled = true
        let pending = waiter
        waiter = nil
        lock.unlock()
        pending?.resume()
    }

    func wait() async {
        await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in
            installWaiter(c)
        }
    }

    /// Non-async so the lock is taken outside any asynchronous context.
    private func installWaiter(_ c: CheckedContinuation<Void, Never>) {
        lock.lock()
        if signalled {
            lock.unlock()
            c.resume()
            return
        }
        // The lock covers the window where a concurrent signal() would
        // otherwise be missed between the check and the store.
        waiter = c
        lock.unlock()
    }
}

@main
struct AmbleAudio {
    static func main() async {
        let arguments = CommandLine.arguments
        guard arguments.count == 2 else { Status.fail("usage") }
        guard let requestedDisplayID = parseDisplayID(arguments[1]) else {
            Status.fail("bad-display-id")
        }
        guard CGDisplayIsActive(requestedDisplayID) != 0 else { Status.fail("no-display-match") }
        // Never infer or fabricate approval. A fresh install has no TCC record
        // for this helper, so failing closed without ever asking would leave the
        // user with no path to grant it. CGRequestScreenCaptureAccess() shows the
        // genuine system consent sheet; it cannot and does not auto-approve.
        //
        // macOS records consent for the requesting process but may still require
        // a relaunch before capture succeeds, so we always exit afterwards and
        // let the host reconnect rather than assuming the grant took effect.
        //
        // This is reached only on an explicit, already-authorized Remote Desktop
        // session start (the host spawns the helper with a resolved display id).
        guard CGPreflightScreenCaptureAccess() else {
            _ = CGRequestScreenCaptureAccess()
            Status.fail("not-authorized")
        }

        let stopGate = StopGate()

        DispatchQueue.global().async {
            var buf = [UInt8](repeating: 0, count: 512)
            while Darwin.read(0, &buf, buf.count) > 0 { }
            stopGate.signal()
        }

        // Sources must outlive this scope; a released source is cancelled and
        // stops delivering signals. The defer both keeps `signalSources` alive
        // for the capture window and tears the sources down on exit.
        var signalSources: [DispatchSourceSignal] = []
        for number in [SIGINT, SIGTERM, SIGHUP] {
            signal(number, SIG_IGN)
            let source = DispatchSource.makeSignalSource(signal: number, queue: .global())
            source.setEventHandler { stopGate.signal() }
            source.resume()
            signalSources.append(source)
        }
        defer { for source in signalSources { source.cancel() } }

        do {
            let content = try await SCShareableContent.excludingDesktopWindows(
                false, onScreenWindowsOnly: false)
            // Fail closed unless exactly one display matches the requested id.
            let matches = content.displays.filter { $0.displayID == requestedDisplayID }
            guard matches.count == 1 else { Status.fail("no-display-match") }
            let display = matches[0]

            let filter = SCContentFilter(display: display, excludingWindows: [])
            let config = SCStreamConfiguration()
            // Audio only: no screen output is registered, so no screen samples.
            config.width = 2
            config.height = 2
            config.minimumFrameInterval = CMTime(value: 1, timescale: 1)
            config.showsCursor = false
            config.capturesAudio = true
            // Exclude this helper's output. Other host apps, including Electron
            // playback, remain in the system-audio scope; this is not an echo canceller.
            config.excludesCurrentProcessAudio = true
            config.sampleRate = sampleRate
            config.channelCount = channelCount
            if #available(macOS 15.0, *) {
                config.captureMicrophone = false
            }

            let writer = AudioWriter(stopGate: stopGate)
            let stream = SCStream(filter: filter, configuration: config, delegate: writer)
            try stream.addStreamOutput(writer, type: .audio,
                                      sampleHandlerQueue: DispatchQueue(label: "amble.audio.out"))
            try await withCheckedThrowingContinuation { (c: CheckedContinuation<Void, Error>) in
                stream.startCapture { err in
                    if let err { c.resume(throwing: err) } else { c.resume() }
                }
            }

            Status.emit(Status.ready)
            await stopGate.wait()
            writer.requestStop()
            try? await withCheckedThrowingContinuation { (c: CheckedContinuation<Void, Error>) in
                stream.stopCapture { _ in c.resume() }
            }
            Status.emit(Status.disposed)
            exit(0)
        } catch {
            // Map to a fixed token; never print NSError description.
            Status.emit(Status.captureError)
            exit(4)
        }
    }
}
