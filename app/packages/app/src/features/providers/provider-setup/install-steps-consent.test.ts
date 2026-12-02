import { describe, expect, it } from "vitest";
import {
  deriveInstallSteps,
  furthestStage,
  installStageFromJob,
  visibleInstallSteps,
  type InstallStepId,
} from "./install-steps";

type Source = "checking" | "system" | "private" | "missing" | "too-old" | "unusable";
const states = (steps: ReturnType<typeof deriveInstallSteps>) =>
  steps?.map((step) => `${step.id}:${step.state}`).join(" ");
const running = (
  reached: InstallStepId | null,
  extra: { runtime?: { source: Source }; consent?: boolean } = {},
) =>
  states(
    deriveInstallSteps({
      job: {
        phase: "installing",
        code: null,
        ...(extra.runtime ? { runtime: extra.runtime } : {}),
        ...(extra.consent ? { consent: { kind: "node-install" as const, secondsLeft: 500 } } : {}),
      },
      reached,
      consentFlow: true,
    }),
  );

describe("stages reported by a host with the consent flow", () => {
  it.each([
    ["Checking whether npm is installed…", undefined, "npm"],
    ["Waiting for your OK to install Node.js and npm.", undefined, "consent"],
    ["npm 10.9.2 found on this computer.", "system", "provider"],
    ["Installing Node.js and npm…", "private", "runtime"],
    ["Checking Node.js and npm…", "private", "runtime"],
    // With a system npm there is no runtime row: this check belongs to the provider install.
    ["Checking Node.js and npm…", "system", "provider"],
    ["Installing Plus…", "system", "provider"],
  ] as const)("%s (%s) -> %s", (message, source, stage) => {
    expect(
      installStageFromJob({
        phase: "installing",
        message,
        runtime: source ? { source } : null,
      }),
    ).toBe(stage);
  });
  it("never goes backwards when polling skips a stage", () => {
    expect(furthestStage("provider", "npm")).toBe("provider");
    expect(furthestStage("npm", "consent")).toBe("consent");
  });
});

describe("flow B: a usable npm is already installed", () => {
  const system = { source: "system" as const };
  it("shows no consent or runtime row", () => {
    expect(visibleInstallSteps({ consentFlow: true, runtime: system })).toEqual([
      "computer",
      "npm",
      "provider",
      "verify",
      "connect",
      "signin",
    ]);
    expect(running("provider", { runtime: system })).toBe(
      "computer:done npm:done provider:active verify:pending connect:pending signin:pending",
    );
  });
  it("shows only the common rows while the check is still running", () => {
    expect(running("npm", { runtime: { source: "checking" } })).toBe(
      "computer:done npm:active provider:pending verify:pending connect:pending signin:pending",
    );
  });
  it("attributes a hidden runtime failure to the next visible row, never a hidden one", () => {
    expect(
      states(
        deriveInstallSteps({
          job: { phase: "error", code: "PROVIDER_INSTALL_RUNTIME", runtime: system },
          reached: "provider",
          consentFlow: true,
        }),
      ),
    ).toBe("computer:done npm:done provider:failed verify:pending connect:pending signin:pending");
  });
});

describe("flow A: npm missing, too old or unusable", () => {
  const missing = { source: "missing" as const };
  it("adds the consent and runtime rows once the check finds nothing usable", () => {
    for (const source of ["missing", "too-old", "unusable", "private"] as const)
      expect(visibleInstallSteps({ consentFlow: true, runtime: { source } })).toHaveLength(8);
  });
  it("waits for the OK with nothing after it started", () => {
    expect(running("consent", { runtime: missing, consent: true })).toBe(
      "computer:done npm:done consent:waiting runtime:pending provider:pending verify:pending connect:pending signin:pending",
    );
  });
  it("continues through the runtime install once allowed", () => {
    expect(running("runtime", { runtime: { source: "private" } })).toBe(
      "computer:done npm:done consent:done runtime:active provider:pending verify:pending connect:pending signin:pending",
    );
    expect(running("provider", { runtime: { source: "private" } })).toBe(
      "computer:done npm:done consent:done runtime:done provider:active verify:pending connect:pending signin:pending",
    );
  });
  it.each(["PROVIDER_INSTALL_NODE_DECLINED", "PROVIDER_INSTALL_NODE_CONSENT_EXPIRED"])(
    "%s stops at the consent row as a choice, not a failure",
    (code) => {
      expect(
        states(
          deriveInstallSteps({
            job: { phase: "cancelled", code, runtime: missing },
            reached: "consent",
            consentFlow: true,
          }),
        ),
      ).toBe(
        "computer:done npm:done consent:declined runtime:pending provider:pending verify:pending connect:pending signin:pending",
      );
    },
  );
  it.each([
    ["PROVIDER_INSTALL_RUNTIME", "runtime"],
    ["PROVIDER_INSTALL_PACKAGE_SETUP", "provider"],
    ["PROVIDER_INSTALL_LAUNCH", "verify"],
    ["PROVIDER_INSTALL_ACTIVATION", "connect"],
  ])("a %s failure marks the %s row failed and keeps earlier rows done", (code, row) => {
    const steps = deriveInstallSteps({
      job: { phase: "error", code, runtime: { source: "private" } },
      reached: null,
      consentFlow: true,
    })!;
    expect(steps.filter((step) => step.state === "failed").map((step) => step.id)).toEqual([row]);
    const index = steps.findIndex((step) => step.id === row);
    expect(steps.slice(0, index).every((step) => step.state === "done")).toBe(true);
    expect(steps.slice(index + 1).every((step) => step.state === "pending")).toBe(true);
  });
  it("a failed check before any stage is reached points at the npm row", () => {
    expect(
      states(
        deriveInstallSteps({
          job: { phase: "error", code: "PROVIDER_INSTALL_FAILED", runtime: { source: "checking" } },
          reached: "npm",
          consentFlow: true,
        }),
      ),
    ).toBe(
      "computer:done npm:failed provider:pending verify:pending connect:pending signin:pending",
    );
  });
  it("a cancel while waiting is cancelled, not declined", () => {
    expect(
      states(
        deriveInstallSteps({
          job: { phase: "cancelled", code: "PROVIDER_INSTALL_CANCELLED", runtime: missing },
          reached: "consent",
          consentFlow: true,
        }),
      ),
    ).toContain("consent:cancelled");
  });
});

describe("older hosts and clients that do not use the consent flow", () => {
  it("keep the original six rows", () => {
    expect(
      states(deriveInstallSteps({ job: { phase: "installing", code: null }, reached: "runtime" })),
    ).toBe(
      "computer:done runtime:active provider:pending verify:pending connect:pending signin:pending",
    );
  });
  it("a consent-capable client with a runtime-less job from an old host still shows rows", () => {
    expect(running("computer")).toBe(
      "computer:active npm:pending provider:pending verify:pending connect:pending signin:pending",
    );
  });
});
