/**
 * Pure state for the dev-only preview validation harness.
 *
 * Everything here is side-effect free so the checklist derivation can be tested
 * without a daemon, a host, or React. The React surface in `./index.tsx` owns the
 * effects and feeds their outcomes into `deriveValidationSteps`.
 */

export const DEV_VALIDATION_HARNESS_MARKER = "amble-dev-validation-harness-v1";

/** Sample codebases copied from `examples/` by scripts/stage-amble-sample-apps.mjs. */
export const VALIDATION_SAMPLE_APPS = [
  "harbor-kitchen",
  "import-test-app",
  "phone-test-app",
  "restaurant-demo",
] as const;

export type ValidationSampleApp = (typeof VALIDATION_SAMPLE_APPS)[number];

/** Mock provider facts verified against the dev provider registry. */
export const MOCK_PROVIDER = "mock";
export const MOCK_MODE_ID = "load-test";
export const MOCK_MODEL_ID = "one-minute-stream";

export const VALIDATION_HOST_B_PORT = 6769;
export const VALIDATION_HOST_B_ENDPOINT = `localhost:${VALIDATION_HOST_B_PORT}`;
export const VALIDATION_HOST_B_LABEL = "Preview Host B";

/**
 * The launchers spawn the daemon with cwd `<repo>/app`, so the staged sample-app
 * copy is reachable with a path relative to the daemon process. The copy itself is
 * written by scripts/stage-amble-sample-apps.mjs, which the backend launcher runs on
 * every start so each validation run gets a fresh checkout.
 */
export function stagedSampleAppPath(name: ValidationSampleApp): string {
  return `../.dev/paseo-home/sample-apps/${name}`;
}

export type ValidationStepId =
  | "host-a"
  | "host-b"
  | "providers"
  | "agent-create"
  | "chat"
  | "image"
  | "voice-off"
  | "voice-on"
  | "sample-app"
  | "consent-toggles";

export type ValidationStepStatus = "pending" | "running" | "passed" | "failed";

/** A single user-triggered check. `idle` has not been run yet. */
export type ValidationAttempt = "idle" | "running" | "ok" | "error";

export interface ValidationAttempts {
  hostB: ValidationAttempt;
  agentCreate: ValidationAttempt;
  chat: ValidationAttempt;
  image: ValidationAttempt;
  voiceOff: ValidationAttempt;
  voiceOn: ValidationAttempt;
  sampleApp: ValidationAttempt;
  consentToggles: ValidationAttempt;
}

export function createValidationAttempts(): ValidationAttempts {
  return {
    hostB: "idle",
    agentCreate: "idle",
    chat: "idle",
    image: "idle",
    voiceOff: "idle",
    voiceOn: "idle",
    sampleApp: "idle",
    consentToggles: "idle",
  };
}

/** Facts observed from the live runtime, not action outcomes. */
export interface ValidationContext {
  hostAConnected: boolean;
  hostBConnected: boolean;
  providersKnown: boolean;
  mockProviderAvailable: boolean;
  voiceConsentGranted: boolean;
}

export interface ValidationStep {
  id: ValidationStepId;
  status: ValidationStepStatus;
  detail: string;
}

function attemptStatus(attempt: ValidationAttempt): ValidationStepStatus {
  switch (attempt) {
    case "idle":
      return "pending";
    case "running":
      return "running";
    case "ok":
      return "passed";
    case "error":
      return "failed";
  }
}

/** Action steps are un-runnable until host A answers. */
function gatedStatus(hostAConnected: boolean, attempt: ValidationAttempt): ValidationStepStatus {
  if (!hostAConnected) return "pending";
  return attemptStatus(attempt);
}

function deriveHostBStatus(
  context: ValidationContext,
  attempts: ValidationAttempts,
): ValidationStepStatus {
  if (context.hostBConnected) return "passed";
  if (attempts.hostB === "running") return "running";
  if (attempts.hostB === "error") return "failed";
  // A successful probe means the host is registered; the connection may still be
  // settling, so treat it as passed rather than leaving the row pending.
  if (attempts.hostB === "ok") return "passed";
  return "pending";
}

function deriveProvidersStatus(context: ValidationContext): ValidationStepStatus {
  if (!context.hostAConnected) return "pending";
  if (!context.providersKnown) return "running";
  return context.mockProviderAvailable ? "passed" : "failed";
}

function deriveVoiceOnStatus(context: ValidationContext, attempts: ValidationAttempts) {
  if (!context.hostAConnected) return "pending";
  if (!context.voiceConsentGranted) return "pending";
  return attemptStatus(attempts.voiceOn);
}

export function deriveValidationSteps(
  context: ValidationContext,
  attempts: ValidationAttempts,
): ValidationStep[] {
  return [
    {
      id: "host-a",
      status: context.hostAConnected ? "passed" : "pending",
      detail: context.hostAConnected
        ? "Primary host A is connected."
        : "Start the backend host, then connect it.",
    },
    {
      id: "host-b",
      status: deriveHostBStatus(context, attempts),
      detail: context.hostBConnected
        ? "Second host B is connected over loopback."
        : `Start scripts/start-amble-preview-host-b.mjs, then add ${VALIDATION_HOST_B_ENDPOINT}.`,
    },
    {
      id: "providers",
      status: deriveProvidersStatus(context),
      detail: context.mockProviderAvailable
        ? "Mock provider is available on host A."
        : "Mock provider not reported by the host.",
    },
    {
      id: "agent-create",
      status: gatedStatus(context.hostAConnected, attempts.agentCreate),
      detail: "Create a mock agent with mode load-test and model one-minute-stream.",
    },
    {
      id: "chat",
      status: gatedStatus(context.hostAConnected, attempts.chat),
      detail: "Send a message to the mock agent and confirm the host accepts it.",
    },
    {
      id: "image",
      status: gatedStatus(context.hostAConnected, attempts.image),
      detail: "Attach an image to a mock-agent message and send it.",
    },
    {
      id: "voice-off",
      status: gatedStatus(context.hostAConnected, attempts.voiceOff),
      detail: "Speech off on the computer: dictation must refuse and say why.",
    },
    {
      id: "voice-on",
      status: deriveVoiceOnStatus(context, attempts),
      detail: "Speech on: dictation must use the computer's own speech model.",
    },
    {
      id: "sample-app",
      status: gatedStatus(context.hostAConnected, attempts.sampleApp),
      detail: "Open the staged sample-app copy as a project so repo files stay untouched.",
    },
    {
      id: "consent-toggles",
      status: gatedStatus(context.hostAConnected, attempts.consentToggles),
      detail: "Toggle every third-party AI consent switch on and off again.",
    },
  ];
}
