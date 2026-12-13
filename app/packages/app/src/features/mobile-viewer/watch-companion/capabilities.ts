import type { WatchCapabilities, WatchCapability, WatchCapabilityReason } from "./contract";

/**
 * Inputs the phone already knows. Nothing here is a credential, prompt or conversation body;
 * the watch gets a boolean and, when false, one reason code it can turn into its own sentence.
 */
export interface WatchCapabilityInputs {
  /** A live host connection with a hydrated session. */
  connected: boolean;
  /** The connection's live permission list includes workspace read and write. */
  canWrite: boolean;
  /** The same third-party AI consent phone dictation and spoken replies already require. */
  thirdPartyAiAllowed: boolean;
  /** A speech provider is configured on the selected computer. */
  speechReady: boolean;
  /** The build includes the watch live-call path (off by default). */
  liveCallsEnabled: boolean;
  /** The optional host voice runtime is installed and verified. */
  liveRuntimeReady: boolean;
  /** The iPhone may act now: in front, or admitted in the background. Absent means it may. */
  phoneActive?: boolean;
}

const ready: WatchCapability = { available: true };
const no = (reason: WatchCapabilityReason): WatchCapability => ({ available: false, reason });

function connection(input: WatchCapabilityInputs): WatchCapability | null {
  if (!input.connected) return no("connection");
  if (!input.canWrite) return no("permission");
  if (input.phoneActive === false) return no("phone");
  return null;
}

function voiceNotes(input: WatchCapabilityInputs): WatchCapability {
  const blocked = connection(input);
  if (blocked) return blocked;
  if (!input.thirdPartyAiAllowed) return no("consent");
  if (!input.speechReady) return no("provider");
  return ready;
}

function liveCalls(input: WatchCapabilityInputs): WatchCapability {
  const blocked = connection(input);
  if (blocked) return blocked;
  if (!input.liveCallsEnabled) return no("unavailable");
  if (!input.thirdPartyAiAllowed) return no("consent");
  if (!input.speechReady) return no("provider");
  if (!input.liveRuntimeReady) return no("runtime");
  return ready;
}

/**
 * The watch's readiness mirrors the phone's own gates. A capability can be unavailable because
 * the person has not opted in, not because the watch lacks authority of its own.
 */
export function watchCapabilities(input: WatchCapabilityInputs): WatchCapabilities {
  const sendable = connection(input) === null;
  return {
    voiceNotes: voiceNotes(input),
    approvals: sendable ? ready : (connection(input) ?? ready),
    // The full command is a phone-side redaction and size policy, not a host feature.
    fullCommand: ready,
    queuedSend: sendable ? ready : (connection(input) ?? ready),
    liveCalls: liveCalls(input),
  };
}
