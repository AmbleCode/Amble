export { ReplySpeechProvider, useReplySpeechOptional, type ReplySpeechValue } from "./context";
export { createReplySpeechController, type ReplySpeechPort } from "./controller";
export { ApprovalSpeech } from "./approval-speech";
export { replyToSpeechText, replyToSpokenSummary } from "./speech-text";
export { useHostKokoroVoices } from "./host-voices";
export { liveCallVoiceFor, liveCallVoiceNotice, type LiveCallVoiceChoice } from "./live-call-voice";
import { createDeviceSpeechPort } from "./port";

/** False on builds with no local speech engine (native) or no on-device voice. */
export function isDeviceSpeechAvailable(): boolean {
  return createDeviceSpeechPort() !== null;
}
export { useDeviceVoices, type DeviceVoice } from "./voices";
