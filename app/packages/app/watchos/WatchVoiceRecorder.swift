import AVFoundation

/// Records 16 kHz mono PCM16 and hands out 0.2 s chunks (6,400 bytes) in order.
/// Foreground only and never written to disk: audio exists in memory for one chunk at a time.
final class WatchVoiceRecorder {
  static let chunkBytes = 6_400
  /// 30 s. The phone accepts 160 chunks.
  static let maxChunks = 150

  private let engine = AVAudioEngine()
  private let queue = DispatchQueue(label: "amble.watch.voice")
  private var pending = Data()
  private var emitted = 0
  private var running = false
  private var tapped = false

  enum Failure: Error { case format, engine }

  /// `onChunk` and `onLimit` are called on a background queue; the caller hops to main.
  func start(onChunk: @escaping (Data) -> Void, onLimit: @escaping () -> Void) throws {
    guard !running else { return }
    let session = AVAudioSession.sharedInstance()
    try session.setWatchVoiceCategory(fallback: .record)
    try session.setActive(true)
    let input = engine.inputNode
    let inFormat = input.outputFormat(forBus: 0)
    guard inFormat.sampleRate > 0,
          let outFormat = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16_000, channels: 1, interleaved: true),
          let converter = AVAudioConverter(from: inFormat, to: outFormat) else { throw Failure.format }
    pending = Data()
    emitted = 0
    input.installTap(onBus: 0, bufferSize: 4096, format: inFormat) { [weak self] buffer, _ in
      guard let self else { return }
      let scaled = Double(buffer.frameLength) * 16_000 / inFormat.sampleRate
      // Converting a non-finite or oversized value to an integer traps.
      let capacity = AVAudioFrameCount(scaled.isFinite ? min(max(scaled, 0), 1_000_000) : 0) + 16
      guard let out = AVAudioPCMBuffer(pcmFormat: outFormat, frameCapacity: capacity) else { return }
      var supplied = false
      var error: NSError?
      converter.convert(to: out, error: &error) { _, status in
        if supplied { status.pointee = .noDataNow; return nil }
        supplied = true
        status.pointee = .haveData
        return buffer
      }
      guard error == nil, out.frameLength > 0, let samples = out.int16ChannelData?[0] else { return }
      let bytes = Data(bytes: samples, count: Int(out.frameLength) * 2)
      self.queue.async {
        guard self.running else { return }
        self.pending.append(bytes)
        while self.pending.count >= Self.chunkBytes, self.emitted < Self.maxChunks {
          onChunk(Data(self.pending.prefix(Self.chunkBytes)))
          self.pending.removeFirst(Self.chunkBytes)
          self.emitted += 1
          if self.emitted == Self.maxChunks { self.running = false; onLimit() }
        }
      }
    }
    running = true
    tapped = true
    engine.prepare()
    do { try engine.start() } catch {
      input.removeTap(onBus: 0)
      tapped = false
      running = false
      throw Failure.engine
    }
  }

  /// Stops recording and returns the last partial chunk, if any (even-length, never empty).
  func stop() -> Data? {
    // Asking an engine that never recorded for its input opens the microphone, which traps when
    // access was refused.
    guard tapped else { return nil }
    tapped = false
    engine.inputNode.removeTap(onBus: 0)
    if engine.isRunning { engine.stop() }
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    return queue.sync {
      running = false
      defer { pending = Data() }
      let room = Self.maxChunks - emitted
      guard room > 0, pending.count >= 2 else { return nil }
      return pending.prefix(Self.chunkBytes).dropLast(pending.prefix(Self.chunkBytes).count % 2)
    }
  }
}
