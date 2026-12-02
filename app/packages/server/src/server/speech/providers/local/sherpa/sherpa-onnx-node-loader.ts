// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createRequire } from "node:module";

export interface SherpaOnnxNodeModule {
  OfflineRecognizer: new (config: unknown) => unknown;
  OnlineRecognizer?: new (config: unknown) => unknown;
  Vad?: new (config: unknown, bufferSizeInSeconds: number) => unknown;
  CircularBuffer?: new (capacity: number) => unknown;
}

let cached: SherpaOnnxNodeModule | null = null;

export function loadSherpaOnnxNode(): SherpaOnnxNodeModule {
  if (cached) return cached;
  const require = createRequire(import.meta.url);
  const bridge = require("./native-runtime/index.cjs") as {
    loadQualifiedSherpa(): SherpaOnnxNodeModule;
  };
  // This entry constructs real upstream JS classes around the qualified raw addon.
  // Stock package search, native casting and installed RUNPATH mutation are forbidden.
  const module = bridge.loadQualifiedSherpa();
  if (
    typeof module.OfflineRecognizer !== "function" ||
    typeof module.Vad !== "function" ||
    typeof module.CircularBuffer !== "function"
  )
    throw new Error("NATIVE_SPEECH_BRIDGE_INVALID");
  cached = module;
  return module;
}
