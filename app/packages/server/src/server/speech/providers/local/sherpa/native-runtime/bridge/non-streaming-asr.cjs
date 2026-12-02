// Adapted by Amble from sherpa-onnx-node 2.0.3: inject the qualified raw addon; no import-time native loading.
/** @typedef {import('./types').OfflineStreamObject} OfflineStreamObject */
/** @typedef {import('./types').Waveform} Waveform */
/**
 * @typedef {import('./types').OfflineRecognizerConfig} OfflineRecognizerConfig
 */
/**
 * @typedef {import('./types').OfflineRecognizerResult} OfflineRecognizerResult
 */

function createOfflineBridge(addon) {
  /**
   * Internal symbol to mark async-created recognizers.
   * Not accessible unless someone has a reference to this Symbol.
   */
  const kFromAsyncFactory = Symbol("OfflineRecognizer.fromAsync");

  /**
   * OfflineStream represents a synchronous offline audio stream.
   */
  class OfflineStream {
    /**
     * @param {OfflineStreamObject|Object} handle
     */
    constructor(handle) {
      this.handle = handle;
    }

    /**
     * Accept a chunk of waveform samples.
     * @param {Waveform} obj - { samples: Float32Array, sampleRate: number }
     */
    acceptWaveform(obj) {
      addon.acceptWaveformOffline(this.handle, obj);
    }

    /** Set a string option on this stream (sherpa-onnx 2.x). */
    setOption(key, value) {
      addon.offlineStreamSetOption(this.handle, key, value);
    }

    /** Get a string option; empty when unset (use hasOption to tell apart). */
    getOption(key) {
      return addon.offlineStreamGetOption(this.handle, key);
    }

    /** Check whether an option has been set on this stream. */
    hasOption(key) {
      return addon.offlineStreamHasOption(this.handle, key);
    }
  }

  /**
   * OfflineRecognizer wraps the native offline recognizer.
   */
  class OfflineRecognizer {
    /**
     * Constructor (SYNC path).
     *
     * Users call:
     *   new OfflineRecognizer(config)
     *
     * Async factory calls this with an internal descriptor.
     *
     * @param {OfflineRecognizerConfig | Object} configOrInternal
     */
    constructor(configOrInternal) {
      // ----- async factory path -----
      if (
        configOrInternal &&
        typeof configOrInternal === "object" &&
        configOrInternal[kFromAsyncFactory]
      ) {
        this.handle = configOrInternal.handle;
        this.config = configOrInternal.config;
        return;
      }

      // ----- sync constructor path -----
      this.config = configOrInternal;
      this.handle = addon.createOfflineRecognizer(this.config);
    }

    /**
     * Create an OfflineRecognizer asynchronously (non-blocking).
     *
     * @param {OfflineRecognizerConfig} config
     * @returns {Promise<OfflineRecognizer>}
     */
    static async createAsync(config) {
      const handle = await addon.createOfflineRecognizerAsync(config);

      return new OfflineRecognizer({
        [kFromAsyncFactory]: true,
        handle,
        config,
      });
    }

    /**
     * Create a new OfflineStream bound to this recognizer.
     * @returns {OfflineStream}
     */
    createStream(hotwords) {
      const handle =
        hotwords === undefined
          ? addon.createOfflineStream(this.handle)
          : addon.createOfflineStream(this.handle, hotwords);
      return new OfflineStream(handle);
    }

    /**
     * Replace the recognizer config at runtime.
     * @param {OfflineRecognizerConfig} config
     */
    setConfig(config) {
      this.config = config;
      addon.offlineRecognizerSetConfig(this.handle, config);
    }

    /**
     * Decode an offline stream (synchronous).
     * @param {OfflineStream} stream
     */
    decode(stream) {
      addon.decodeOfflineStream(this.handle, stream.handle);
    }

    /**
     * Decode an offline stream asynchronously (non-blocking).
     * @param {OfflineStream} stream
     * @returns {Promise<OfflineRecognizerResult>}
     */
    async decodeAsync(stream) {
      const jsonStr = await addon.decodeOfflineStreamAsync(this.handle, stream.handle);
      return JSON.parse(jsonStr);
    }

    /**
     * Get recognition result for a stream.
     * @param {OfflineStream} stream
     * @returns {OfflineRecognizerResult}
     */
    getResult(stream) {
      const jsonStr = addon.getOfflineStreamResultAsJson(stream.handle);
      return JSON.parse(jsonStr);
    }
  }

  return {
    OfflineRecognizer,
    OfflineStream,
  };
}
module.exports = { createOfflineBridge };
