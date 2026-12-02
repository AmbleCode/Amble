import AudioToolbox
import Foundation

// Pure, side-effect-free conversion of a CoreMedia audio buffer list into the
// interleaved stereo Float32 layout the Amble bridge consumes.
//
// This file deliberately contains no capture, no I/O and no logging so the same
// code paths can be exercised by synthetic tests. PCM never leaves this process:
// callers receive values in memory and choose whether to emit them.

enum AudioLayout {
    /// One buffer per channel; buffer[i] holds channel i.
    case planar(channels: Int)
    /// A single buffer holding `channels` consecutive samples per frame.
    case interleaved(channels: Int)
    /// A single mono buffer, duplicated to both output channels.
    case mono
}

enum AudioConversionError: Error, Equatable {
    /// Not 32-bit linear PCM float.
    case unsupportedFormat
    /// Big-endian float cannot satisfy the little-endian wire contract.
    case unsupportedEndianness
    /// Neither planar nor interleaved layout matched the buffer list.
    case unsupportedLayout
    /// Fewer frames were available than the sample buffer claims.
    case insufficientData
}

enum AudioConverter {
    /// Hard ceiling on one emitted packet's payload. Keeps a single stdout write
    /// bounded so a stalled reader cannot force an unbounded allocation.
    static let maxPacketBytes = 38_400

    /// Validates the format description and reports the physical layout implied
    /// by the actual `AudioBufferList`, rather than trusting a single buffer.
    ///
    /// ScreenCaptureKit may deliver interleaved or non-interleaved (planar)
    /// buffers, and the channel count is only a hint; the buffer list is the
    /// authority.
    static func inspect(
        asbd: AudioStreamBasicDescription,
        bufferCount: Int,
        channelsPerBuffer: [Int]
    ) -> Result<AudioLayout, AudioConversionError> {
        guard asbd.mFormatID == kAudioFormatLinearPCM,
              asbd.mFormatFlags & kAudioFormatFlagIsFloat != 0,
              asbd.mBitsPerChannel == 32 else {
            return .failure(.unsupportedFormat)
        }
        guard asbd.mFormatFlags & kAudioFormatFlagIsBigEndian == 0 else {
            return .failure(.unsupportedEndianness)
        }
        guard bufferCount > 0, channelsPerBuffer.count == bufferCount else {
            return .failure(.unsupportedLayout)
        }

        // Planar: one or more buffers that each carry a single channel.
        if channelsPerBuffer.allSatisfy({ $0 == 1 }) {
            if bufferCount == 1 { return .success(.mono) }
            // More planar channels than the format declares means the list and
            // the description disagree; treat as unsupported rather than guessing.
            if bufferCount != Int(asbd.mChannelsPerFrame) {
                return .failure(.unsupportedLayout)
            }
            return .success(.planar(channels: bufferCount))
        }

        // Interleaved: a single buffer whose mNumberChannels carries the width.
        if bufferCount == 1, let channels = channelsPerBuffer.first, channels > 1 {
            return .success(.interleaved(channels: channels))
        }

        return .failure(.unsupportedLayout)
    }

    /// Converts `source` into interleaved stereo Float32.
    ///
    /// `stride` is the number of Float samples per frame in the source buffer,
    /// which is 1 for planar/mono and `channels` for interleaved.
    /// Returns the interleaved stereo samples, or nil when data is short.
    static func toInterleavedStereo(
        source: UnsafePointer<Float>,
        layout: AudioLayout,
        frames: Int
    ) -> [Float]? {
        guard frames > 0 else { return [] }
        var out = [Float](repeating: 0, count: frames * 2)

        switch layout {
        case .mono:
            for i in 0..<frames {
                let value = source[i]
                out[i * 2] = value
                out[i * 2 + 1] = value
            }
            return out

        case let .interleaved(channels):
            guard channels >= 2 else { return nil }
            for i in 0..<frames {
                out[i * 2] = source[i * channels]
                // A buffer may declare more channels than stereo; take the first
                // two and ignore any surround channels rather than misreading.
                out[i * 2 + 1] = source[i * channels + 1]
            }
            return out

        case let .planar(channels):
            // Only the first two planar channels are meaningful for stereo; the
            // caller must supply them as separate base pointers via
            // `toInterleavedStereo(planar:)`.
            guard channels >= 2 else { return nil }
            return nil
        }
    }

    /// Planar conversion from per-channel base pointers.
    static func toInterleavedStereo(
        planar: [UnsafePointer<Float>],
        frames: Int
    ) -> [Float]? {
        guard frames > 0 else { return [] }
        guard planar.count >= 2 else { return nil }
        var out = [Float](repeating: 0, count: frames * 2)
        for i in 0..<frames {
            out[i * 2] = planar[0][i]
            out[i * 2 + 1] = planar[1][i]
        }
        return out
    }

    /// Splits interleaved stereo samples into packets whose payload is at most
    /// `maxPacketBytes`. Never drops or duplicates samples: the total sample
    /// count is preserved exactly across the returned packets.
    static func packetize(
        interleaved: [Float],
        maxPacketBytes: Int = AudioConverter.maxPacketBytes
    ) -> [[Float]] {
        let bytesPerFrame = 2 * MemoryLayout<Float>.size
        let framesPerPacket = max(1, maxPacketBytes / bytesPerFrame)
        let samplesPerPacket = framesPerPacket * 2
        guard !interleaved.isEmpty else { return [] }

        var packets: [[Float]] = []
        var offset = 0
        while offset < interleaved.count {
            let end = min(offset + samplesPerPacket, interleaved.count)
            packets.append(Array(interleaved[offset..<end]))
            offset = end
        }
        return packets
    }

    /// Number of frames the buffer can safely supply, given its byte size.
    static func availableFrames(mDataByteSize: Int, bytesPerFrame: Int) -> Int {
        guard bytesPerFrame > 0 else { return 0 }
        return mDataByteSize / bytesPerFrame
    }
}
