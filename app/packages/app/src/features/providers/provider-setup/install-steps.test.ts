import { describe, expect, it } from "vitest";
import {
  deriveInstallSteps,
  furthestStage,
  installStageFromFailure,
  installStageFromJob,
  type InstallStepId,
} from "./install-steps";

const states = (steps: ReturnType<typeof deriveInstallSteps>) =>
  steps?.map((step) => `${step.id}:${step.state}`).join(" ");
const installing = (message: string) => ({ phase: "installing" as const, message });

describe("installStageFromJob", () => {
  it.each([
    ["Checking this computer…", "computer"],
    ["Installing Node.js and npm…", "runtime"],
    ["Checking Node.js and npm…", "runtime"],
    ["Installing OpenCode…", "provider"],
    ["Checking the installation…", "verify"],
    ["Connecting it to Amble…", "connect"],
    ["something an older host said", null],
  ])("%s -> %s", (message, stage) => {
    expect(installStageFromJob(installing(message))).toBe(stage);
  });
  it("uses the phase for activation and completion", () => {
    expect(installStageFromJob({ phase: "activating", message: "x" })).toBe("connect");
    expect(installStageFromJob({ phase: "installed", message: "x" })).toBe("signin");
    expect(installStageFromJob(null)).toBeNull();
  });
});

describe("deriveInstallSteps", () => {
  const run = (reached: InstallStepId | null) =>
    states(deriveInstallSteps({ job: { phase: "installing", code: null }, reached }));
  it("starts at the first step and marks earlier stages done as it advances", () => {
    expect(run(null)).toBe(
      "computer:active runtime:pending provider:pending verify:pending connect:pending signin:pending",
    );
    expect(run("provider")).toBe(
      "computer:done runtime:done provider:active verify:pending connect:pending signin:pending",
    );
    expect(run("connect")).toBe(
      "computer:done runtime:done provider:done verify:done connect:active signin:pending",
    );
  });
  it("hands off to sign-in once installed", () => {
    expect(
      states(deriveInstallSteps({ job: { phase: "installed", code: null }, reached: "signin" })),
    ).toBe("computer:done runtime:done provider:done verify:done connect:done signin:active");
  });
  it.each<[string, InstallStepId]>([
    ["PROVIDER_INSTALL_RUNTIME", "runtime"],
    ["PROVIDER_INSTALL_PACKAGE_SETUP", "provider"],
    ["PROVIDER_INSTALL_LAUNCH", "verify"],
    ["PROVIDER_INSTALL_ACTIVATION", "connect"],
    ["PROVIDER_INSTALL_HOST_UNAVAILABLE", "computer"],
  ])("fails at the step named by %s, keeping earlier progress", (code, stage) => {
    const steps = deriveInstallSteps({ job: { phase: "error", code }, reached: "signin" });
    expect(steps?.filter((s) => s.state === "failed").map((s) => s.id)).toEqual([stage]);
    const index = steps!.findIndex((s) => s.id === stage);
    expect(steps!.slice(0, index).every((s) => s.state === "done")).toBe(true);
    expect(steps!.slice(index + 1).every((s) => s.state === "pending")).toBe(true);
  });
  it("fails at the last observed step when the code is a generic network error", () => {
    expect(
      states(
        deriveInstallSteps({
          job: { phase: "error", code: "PROVIDER_INSTALL_DNS" },
          reached: "provider",
        }),
      ),
    ).toBe(
      "computer:done runtime:done provider:failed verify:pending connect:pending signin:pending",
    );
  });
  it("marks the interrupted step cancelled", () => {
    expect(
      states(
        deriveInstallSteps({
          job: { phase: "cancelled", code: "PROVIDER_INSTALL_CANCELLED" },
          reached: "runtime",
        }),
      ),
    ).toBe(
      "computer:done runtime:cancelled provider:pending verify:pending connect:pending signin:pending",
    );
  });
  it("shows nothing for an unattributable failure from before this screen opened", () => {
    expect(
      deriveInstallSteps({ job: { phase: "error", code: "PROVIDER_INSTALL_DNS" }, reached: null }),
    ).toBeNull();
    expect(deriveInstallSteps({ job: null, reached: null })).toBeNull();
  });
});

describe("furthestStage", () => {
  it("never moves backwards", () => {
    expect(furthestStage("verify", "runtime")).toBe("verify");
    expect(furthestStage("runtime", "verify")).toBe("verify");
    expect(furthestStage("verify", null)).toBe("verify");
    expect(furthestStage(null, "computer")).toBe("computer");
  });
  it("ignores unknown codes", () => {
    expect(installStageFromFailure("PROVIDER_INSTALL_DNS")).toBeNull();
  });
});
