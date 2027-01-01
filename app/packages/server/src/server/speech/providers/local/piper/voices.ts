/** Piper voices (https://huggingface.co/rhasspy/piper-voices), one model each. */
export const PIPER_VOICES = {
  "piper-en_GB-alba-medium": "en-gb-x-rp",
  "piper-de_DE-thorsten-medium": "de",
  "piper-fr_FR-siwis-medium": "fr",
  "piper-es_ES-davefx-medium": "es",
} as const;

export type PiperModelId = keyof typeof PIPER_VOICES;

export function isPiperModelId(modelId: string): modelId is PiperModelId {
  return Object.prototype.hasOwnProperty.call(PIPER_VOICES, modelId);
}

/** The graph and its settings are named after the voice: `en_GB-alba-medium.onnx`. */
export function piperModelFile(modelId: PiperModelId): string {
  return `${modelId.slice("piper-".length)}.onnx`;
}
