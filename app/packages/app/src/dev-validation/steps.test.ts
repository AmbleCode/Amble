import { describe, expect, it } from "vitest";
import {
  createValidationAttempts,
  deriveValidationSteps,
  type ValidationAttempts,
  type ValidationContext,
} from "./steps";

const connectedContext: ValidationContext = {
  hostAConnected: true,
  hostBConnected: false,
  providersKnown: true,
  mockProviderAvailable: true,
  voiceConsentGranted: false,
};

function attemptsWith(overrides: Partial<ValidationAttempts>): ValidationAttempts {
  return { ...createValidationAttempts(), ...overrides };
}

function statusOf(context: ValidationContext, attempts: ValidationAttempts, id: string) {
  return deriveValidationSteps(context, attempts).find((step) => step.id === id)?.status;
}

describe("deriveValidationSteps", () => {
  it("keeps every gated step pending while host A is disconnected", () => {
    const context = { ...connectedContext, hostAConnected: false, providersKnown: false };
    const attempts = attemptsWith({ agentCreate: "ok", chat: "ok", image: "ok", sampleApp: "ok" });
    const steps = deriveValidationSteps(context, attempts);

    expect(steps.find((step) => step.id === "host-a")?.status).toBe("pending");
    expect(steps.find((step) => step.id === "providers")?.status).toBe("pending");
    for (const step of steps.filter((entry) => entry.id !== "host-a" && entry.id !== "host-b")) {
      expect(step.status).toBe("pending");
    }
  });

  it("maps provider discovery to running, then passed or failed", () => {
    const unknown = { ...connectedContext, providersKnown: false };
    expect(statusOf(unknown, createValidationAttempts(), "providers")).toBe("running");

    const missing = { ...connectedContext, mockProviderAvailable: false };
    expect(statusOf(missing, createValidationAttempts(), "providers")).toBe("failed");

    expect(statusOf(connectedContext, createValidationAttempts(), "providers")).toBe("passed");
  });

  it("maps attempt outcomes to checklist statuses", () => {
    const attempts = attemptsWith({
      agentCreate: "ok",
      chat: "running",
      image: "error",
      sampleApp: "ok",
    });

    expect(statusOf(connectedContext, attempts, "agent-create")).toBe("passed");
    expect(statusOf(connectedContext, attempts, "chat")).toBe("running");
    expect(statusOf(connectedContext, attempts, "image")).toBe("failed");
    expect(statusOf(connectedContext, attempts, "sample-app")).toBe("passed");
    expect(statusOf(connectedContext, attempts, "voice-off")).toBe("pending");
  });

  it("passes host B only when the runtime reports it connected", () => {
    expect(statusOf(connectedContext, createValidationAttempts(), "host-b")).toBe("pending");
    expect(statusOf(connectedContext, attemptsWith({ hostB: "running" }), "host-b")).toBe(
      "running",
    );
    expect(statusOf(connectedContext, attemptsWith({ hostB: "error" }), "host-b")).toBe("failed");
    expect(
      statusOf(
        { ...connectedContext, hostBConnected: true },
        attemptsWith({ hostB: "error" }),
        "host-b",
      ),
    ).toBe("passed");
  });

  it("requires consent ON before voice can pass", () => {
    expect(statusOf(connectedContext, attemptsWith({ voiceOn: "ok" }), "voice-on")).toBe("pending");
    expect(
      statusOf(
        { ...connectedContext, voiceConsentGranted: true },
        attemptsWith({ voiceOn: "ok" }),
        "voice-on",
      ),
    ).toBe("passed");
    expect(
      statusOf(
        { ...connectedContext, voiceConsentGranted: true },
        attemptsWith({ voiceOn: "error" }),
        "voice-on",
      ),
    ).toBe("failed");
  });
});
