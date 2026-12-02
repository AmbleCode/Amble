const { createOfflineBridge } = require("./non-streaming-asr.cjs");
const { createVadBridge } = require("./vad.cjs");

function createSherpaBridge(addon) {
  for (const name of [
    "createOfflineRecognizer",
    "createVoiceActivityDetector",
    "createCircularBuffer",
  ]) {
    if (typeof addon?.[name] !== "function")
      throw new Error("NATIVE_SPEECH_ADDON_INTERFACE_INVALID");
  }
  return { ...createOfflineBridge(addon), ...createVadBridge(addon) };
}

module.exports = { createSherpaBridge };
