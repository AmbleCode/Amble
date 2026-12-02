/**
 * Fingerprints of every default Coordinator text that has shipped before the current one. A saved
 * Coordinator whose instructions match one was never edited, so it can move to the current default.
 * When you change COORDINATOR_INSTRUCTIONS, add the fingerprint of the text you are replacing.
 */
const FORMER_DEFAULTS = new Set(["aa364b8c", "0f23ca1e", "0269ed72", "7bcbf62f", "7ca9cd19"]);

/** 32-bit FNV-1a. It only tells texts apart and protects nothing. */
export function instructionsFingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++)
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193) >>> 0;
  return hash.toString(16).padStart(8, "0");
}

export function isFormerDefaultInstructions(text: string): boolean {
  return FORMER_DEFAULTS.has(instructionsFingerprint(text));
}
