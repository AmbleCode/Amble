// What went wrong when the computer was asked to speak, shared by the voice sample and reply
// read-aloud. Kept free of UI imports so both can use it.

export type VoicePreviewFailure =
  | "offline"
  | "outdated"
  | "localNotSetUp"
  | "openAiNotSetUp"
  | "openAiFailed"
  | "addon"
  | "playback"
  | "host";

/** Sorts the computer's error text (server `features/voice/read-aloud`) into what to tell a person. */
export function classifyHostError(error: string | null): VoicePreviewFailure {
  if (!error) return "host";
  if (error.startsWith("Local voice is not set up")) return "localNotSetUp";
  if (error.startsWith("OpenAI voice is not set up")) return "openAiNotSetUp";
  if (error.startsWith("TTS synthesis failed")) return "openAiFailed";
  if (error.includes("ESPEAK_")) return "addon";
  return "host";
}
