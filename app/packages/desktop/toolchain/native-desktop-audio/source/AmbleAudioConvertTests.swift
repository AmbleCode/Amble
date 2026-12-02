import AudioToolbox
import Foundation

// Synthetic conversion tests for AmbleAudioConvert.swift.
//
// These build AudioStreamBasicDescription values and raw buffers in memory and
// assert the interleaved stereo result. No PCM is written to stdout, stderr, or
// disk: assertions report pass/fail and channel identity only, never sample
// values. Run via `amble-audio-convert-tests`.

/// Mutable counters shared by the test functions.
final class TestReport {
    var checks = 0
    var failures = 0

    func check(_ name: String, _ condition: Bool) {
        checks += 1
        if condition {
            print("ok   \(name)")
        } else {
            failures += 1
            print("FAIL \(name)")
        }
    }
}

func makeASBD(
    channels: UInt32,
    isFloat: Bool = true,
    isBigEndian: Bool = false,
    bitsPerChannel: UInt32 = 32
) -> AudioStreamBasicDescription {
    var asbd = AudioStreamBasicDescription()
    asbd.mSampleRate = 48_000
    asbd.mFormatID = kAudioFormatLinearPCM
    var flags: AudioFormatFlags = kAudioFormatFlagIsPacked
    if isFloat { flags |= kAudioFormatFlagIsFloat }
    if isBigEndian { flags |= kAudioFormatFlagIsBigEndian }
    asbd.mFormatFlags = flags
    asbd.mChannelsPerFrame = channels
    asbd.mBitsPerChannel = bitsPerChannel
    asbd.mFramesPerPacket = 1
    asbd.mBytesPerFrame = channels * (bitsPerChannel / 8)
    asbd.mBytesPerPacket = asbd.mBytesPerFrame
    return asbd
}

func makeBuffer(_ values: [Float]) -> UnsafeMutablePointer<Float> {
    let pointer = UnsafeMutablePointer<Float>.allocate(capacity: values.count)
    for (i, value) in values.enumerated() { pointer[i] = value }
    return pointer
}

/// Two planar buffers with distinct L and R must stay distinct.
func testPlanarDistinctChannels(_ report: TestReport) {
    let frames = 4
    // Distinct at every frame, including frame 0: no element equals its
    // counterpart across channels, so a mono-duplication bug cannot hide behind
    // a shared zero.
    let left = (0..<frames).map { Float($0 + 1) * -1.0 }    // -1, -2, -3, -4
    let right = (0..<frames).map { Float($0 + 1) * 100.0 }  // 100, 200, 300, 400
    let lp = makeBuffer(left)
    let rp = makeBuffer(right)
    defer { lp.deallocate(); rp.deallocate() }

    let asbd = makeASBD(channels: 2)
    let layoutResult = AudioConverter.inspect(
        asbd: asbd, bufferCount: 2, channelsPerBuffer: [1, 1])
    guard case let .success(.planar(channels)) = layoutResult, channels == 2 else {
        report.check("planar layout detected", false)
        return
    }
    report.check("planar layout detected", true)

    guard let out = AudioConverter.toInterleavedStereo(planar: [lp, rp], frames: frames) else {
        report.check("planar conversion returns samples", false)
        return
    }
    report.check("planar conversion returns samples", true)
    report.check("planar preserves frame count", out.count == frames * 2)

    var leftMatches = true
    var rightMatches = true
    var distinct = true
    for i in 0..<frames {
        if out[i * 2] != left[i] { leftMatches = false }
        if out[i * 2 + 1] != right[i] { rightMatches = false }
        if out[i * 2] == out[i * 2 + 1] { distinct = false }
    }
    report.check("planar left channel preserved", leftMatches)
    report.check("planar right channel preserved", rightMatches)
    report.check("planar channels stay distinct (no mono duplication)", distinct)
}

/// One interleaved buffer with distinct L/R must deinterleave correctly.
func testInterleavedDistinctChannels(_ report: TestReport) {
    let frames = 4
    let left = (0..<frames).map { Float($0 + 1) * -1.0 }
    let right = (0..<frames).map { Float($0 + 1) * 100.0 }
    let interleavedInput = zip(left, right).flatMap { [$0, $1] }  // L0 R0 L1 R1 ...
    let ip = makeBuffer(interleavedInput)
    defer { ip.deallocate() }

    let asbd = makeASBD(channels: 2)
    let layoutResult = AudioConverter.inspect(
        asbd: asbd, bufferCount: 1, channelsPerBuffer: [2])
    guard case let .success(.interleaved(channels)) = layoutResult, channels == 2 else {
        report.check("interleaved layout detected", false)
        return
    }
    report.check("interleaved layout detected", true)

    guard let out = AudioConverter.toInterleavedStereo(
        source: ip, layout: .interleaved(channels: 2), frames: frames) else {
        report.check("interleaved conversion returns samples", false)
        return
    }
    report.check("interleaved conversion returns samples", true)

    var ok = true
    for i in 0..<frames {
        if out[i * 2] != left[i] { ok = false }
        if out[i * 2 + 1] != right[i] { ok = false }
    }
    report.check("interleaved deinterleave keeps L and R distinct", ok)
}

/// Mono must duplicate to both channels.
func testMonoDuplication(_ report: TestReport) {
    let frames = 3
    let values: [Float] = [0.25, -0.5, 0.75]
    let mp = makeBuffer(values)
    defer { mp.deallocate() }

    let asbd = makeASBD(channels: 1)
    let layoutResult = AudioConverter.inspect(
        asbd: asbd, bufferCount: 1, channelsPerBuffer: [1])
    guard case .success(.mono) = layoutResult else {
        report.check("mono layout detected", false)
        return
    }
    report.check("mono layout detected", true)
    guard let out = AudioConverter.toInterleavedStereo(
        source: mp, layout: .mono, frames: frames) else {
        report.check("mono conversion returns samples", false)
        return
    }
    var ok = true
    for i in 0..<frames {
        if out[i * 2] != values[i] || out[i * 2 + 1] != values[i] { ok = false }
    }
    report.check("mono duplicates to both channels", ok)
}

/// Unsupported formats must be rejected rather than silently mangled.
func testUnsupportedFormats(_ report: TestReport) {
    let notFloat = makeASBD(channels: 2, isFloat: false)
    report.check("non-float rejected", {
        if case .failure(.unsupportedFormat) = AudioConverter.inspect(
            asbd: notFloat, bufferCount: 1, channelsPerBuffer: [2]) { return true }
        return false
    }())

    let bigEndian = makeASBD(channels: 2, isBigEndian: true)
    report.check("big-endian rejected", {
        if case .failure(.unsupportedEndianness) = AudioConverter.inspect(
            asbd: bigEndian, bufferCount: 1, channelsPerBuffer: [2]) { return true }
        return false
    }())

    let wrongBits = makeASBD(channels: 2, bitsPerChannel: 16)
    report.check("non-32-bit rejected", {
        if case .failure(.unsupportedFormat) = AudioConverter.inspect(
            asbd: wrongBits, bufferCount: 1, channelsPerBuffer: [2]) { return true }
        return false
    }())

    var nonPCM = AudioStreamBasicDescription()
    nonPCM.mFormatID = kAudioFormatMPEG4AAC
    nonPCM.mChannelsPerFrame = 2
    nonPCM.mBitsPerChannel = 32
    nonPCM.mFormatFlags = kAudioFormatFlagIsFloat
    report.check("non-PCM codec rejected", {
        if case .failure(.unsupportedFormat) = AudioConverter.inspect(
            asbd: nonPCM, bufferCount: 1, channelsPerBuffer: [2]) { return true }
        return false
    }())

    let asbd2 = makeASBD(channels: 2)
    report.check("planar/list count mismatch rejected", {
        if case .failure(.unsupportedLayout) = AudioConverter.inspect(
            asbd: asbd2, bufferCount: 3, channelsPerBuffer: [1, 1, 1]) { return true }
        return false
    }())
    report.check("zero buffers rejected", {
        if case .failure(.unsupportedLayout) = AudioConverter.inspect(
            asbd: asbd2, bufferCount: 0, channelsPerBuffer: []) { return true }
        return false
    }())
    report.check("buffer count not matching channelsPerBuffer rejected", {
        if case .failure(.unsupportedLayout) = AudioConverter.inspect(
            asbd: asbd2, bufferCount: 1, channelsPerBuffer: [1, 1]) { return true }
        return false
    }())
}

/// Every emitted packet is bounded and no sample is lost or duplicated.
func testPacketBound(_ report: TestReport) {
    let bytesPerFrame = 2 * MemoryLayout<Float>.size
    let framesPerPacket = AudioConverter.maxPacketBytes / bytesPerFrame
    report.check("frames per packet is 4800 (100ms @ 48k)", framesPerPacket == 4800)

    let totalFrames = 12_000  // spans three packets
    let interleaved = (0..<(totalFrames * 2)).map { Float($0 % 97) }
    let packets = AudioConverter.packetize(interleaved: interleaved)
    report.check("packet count is 3", packets.count == 3)

    var bounded = true
    var wholeFrames = true
    for packet in packets {
        if packet.count * MemoryLayout<Float>.size > AudioConverter.maxPacketBytes { bounded = false }
        if packet.count % 2 != 0 { wholeFrames = false }
    }
    report.check("every packet within 38400-byte bound", bounded)
    report.check("no packet splits a stereo frame", wholeFrames)

    var preserved = true
    var consumed = 0
    for (i, packet) in packets.enumerated() {
        for (j, sample) in packet.enumerated() {
            if sample != interleaved[i * framesPerPacket * 2 + j] { preserved = false }
            consumed += 1
        }
    }
    report.check("no sample dropped or duplicated", preserved)
    report.check("total samples preserved", consumed == totalFrames * 2)

    let exact = [Float](repeating: 0, count: framesPerPacket * 2)
    let exactPackets = AudioConverter.packetize(interleaved: exact)
    report.check("exact-boundary input is one packet", exactPackets.count == 1)
    report.check("exact-boundary payload is exactly 38400 bytes",
                 exactPackets[0].count * MemoryLayout<Float>.size == AudioConverter.maxPacketBytes)

    report.check("empty input yields no packets", AudioConverter.packetize(interleaved: []).isEmpty)
}

@main
struct AmbleAudioConvertTests {
    static func main() {
        let report = TestReport()
        testPlanarDistinctChannels(report)
        testInterleavedDistinctChannels(report)
        testMonoDuplication(report)
        testUnsupportedFormats(report)
        testPacketBound(report)
        print("---")
        print("checks=\(report.checks) failures=\(report.failures)")
        exit(report.failures == 0 ? 0 : 1)
    }
}
