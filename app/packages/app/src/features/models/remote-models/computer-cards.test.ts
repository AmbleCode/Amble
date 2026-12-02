import { describe, expect, it } from "vitest";
import {
  describeRemoteComputer,
  describeSelectionHealth,
  summarizeRemoteComputer,
} from "./computer-cards";
import type { RemoteModelProvider, RemoteModelSource } from "./selection";

const model = (id: string) => ({ id, label: id, isSelectable: true });

const provider = (
  overrides: Partial<RemoteModelProvider> & { provider: string },
): RemoteModelProvider => ({
  label: overrides.provider,
  enabled: true,
  status: "ready",
  models: [model("m1")],
  ...overrides,
});

const source = (providers: RemoteModelProvider[]): RemoteModelSource => ({
  id: "pc",
  label: "Robinson's PC",
  connected: true,
  remoteModelsSupported: true,
  discovery: "ready",
  providers,
});

describe("summarizeRemoteComputer", () => {
  it("counts two local providers at one endpoint as one source group", () => {
    const summary = summarizeRemoteComputer(
      source([
        provider({
          provider: "local-one",
          label: "Local · Ollama",
          localEndpointKey: "endpoint",
          models: [model("one")],
        }),
        provider({
          provider: "local-two",
          label: "Local · Ollama",
          localEndpointKey: "endpoint",
          models: [model("two")],
        }),
      ]),
      "laptop",
    );
    expect(summary.readyProviderCount).toBe(1);
    expect(summary.readyProviders).toEqual([
      { provider: "local-one", label: "Local · Ollama", modelCount: 2 },
    ]);
    expect(summary.selectable.map((entry) => entry.provider)).toEqual(["local-one", "local-two"]);
  });
  it("counts only providers that can actually offer a model", () => {
    const summary = summarizeRemoteComputer(
      source([
        provider({
          provider: "claude",
          models: Array.from({ length: 14 }, (_, i) => model(`c${i}`)),
        }),
        provider({
          provider: "opencode",
          models: Array.from({ length: 923 }, (_, i) => model(`o${i}`)),
        }),
        provider({ provider: "codex", remoteEligible: false }),
      ]),
      "laptop",
    );

    expect(summary.readyProviderCount).toBe(2);
    expect(summary.modelCount).toBe(937);
    expect(summary.summary).toBe("2 providers ready · 937 models");
    expect(summary.readyProviders.map((ready) => ready.label)).toEqual(["claude", "opencode"]);
  });

  it("groups each reason once and keeps a switched-off provider in its own group", () => {
    const summary = summarizeRemoteComputer(
      source([
        provider({ provider: "claude", label: "Claude", models: [model("c1")] }),
        provider({ provider: "codex", label: "Codex", remoteEligible: false }),
        provider({ provider: "kimi", label: "Kimi", remoteEligible: false }),
        provider({ provider: "copilot", label: "Copilot", remoteEligible: false }),
        provider({ provider: "amble-ai", label: "Amble AI", remoteEligible: false }),
        provider({ provider: "pi", label: "Pi", enabled: false }),
        provider({ provider: "omp", label: "Oh My Pi", enabled: false }),
        provider({ provider: "inference", label: "Inference", status: "sign-in-required" }),
      ]),
      "laptop",
    );

    expect(summary.blockedGroups).toEqual([
      { blocker: "sign-in", labels: ["Codex"], text: "Codex — use a local account in Connections" },
      {
        blocker: "unsupported",
        labels: ["Kimi", "Copilot", "Amble AI"],
        text: "Kimi, Copilot, Amble AI — not supported for sharing yet",
      },
      {
        blocker: "not-ready",
        labels: ["Inference"],
        text: "Inference — not set up on that computer yet",
      },
    ]);
    expect(summary.turnedOffLabels).toEqual(["Pi", "Oh My Pi"]);
  });

  it("leaves out a provider that is already forwarding elsewhere", () => {
    const summary = summarizeRemoteComputer(
      source([provider({ provider: "remote-abc", label: "Other PC" })]),
      "laptop",
    );
    expect(summary.readyProviders).toEqual([]);
    expect(summary.blockedGroups).toEqual([]);
    expect(summary.turnedOffLabels).toEqual([]);
  });

  it("reports nothing for a computer that has not answered yet", () => {
    const summary = summarizeRemoteComputer(undefined, "laptop");
    expect(summary.summary).toBe("");
    expect(summary.readyProviderCount).toBe(0);
    expect(summary.modelCount).toBe(0);
  });
});

describe("describeRemoteComputer", () => {
  const ready = summarizeRemoteComputer(source([provider({ provider: "claude" })]), "laptop");

  it("keeps every distinct state on the card rather than one generic message", () => {
    expect(
      describeRemoteComputer({ online: false, supported: true, source: undefined, summary: ready }),
    ).toMatchObject({
      status: "offline",
      label: "Offline",
      hint: "Reconnect this computer to see its models",
      canChooseModels: false,
    });
    expect(
      describeRemoteComputer({ online: true, supported: false, source: undefined, summary: ready }),
    ).toMatchObject({ status: "update-needed", label: "Update needed" });
    const loading = { ...source([]), discovery: "loading" as const };
    expect(
      describeRemoteComputer({ online: true, supported: true, source: loading, summary: ready }),
    ).toMatchObject({ status: "checking", label: "Checking", canChooseModels: false });
    const denied = { ...source([]), discovery: "unavailable" as const };
    expect(
      describeRemoteComputer({ online: true, supported: true, source: denied, summary: ready }),
    ).toMatchObject({ status: "unavailable", label: "Access unavailable" });
    expect(
      describeRemoteComputer({ online: true, supported: true, source: source([]), summary: ready }),
    ).toMatchObject({ status: "connected", label: "Connected", hint: "", canChooseModels: true });
  });

  it("offers the browser only when that computer has a model to offer", () => {
    const empty = summarizeRemoteComputer(source([]), "laptop");
    expect(
      describeRemoteComputer({ online: true, supported: true, source: source([]), summary: empty }),
    ).toMatchObject({ status: "no-models", label: "Nothing to share", canChooseModels: false });
  });
});

describe("describeSelectionHealth", () => {
  it("names the condition that stops a saved model, and only adds a reason the word cannot carry", () => {
    expect(
      describeSelectionHealth({
        available: true,
        online: false,
        supported: false,
        discovery: undefined,
      }),
    ).toEqual({ label: "Ready", tone: "success", reason: "" });
    expect(
      describeSelectionHealth({
        available: false,
        online: false,
        supported: true,
        discovery: "ready",
      }),
      // The word is the whole reason; the row does not repeat it in a second line.
    ).toEqual({ label: "Offline", tone: "warning", reason: "" });
    expect(
      describeSelectionHealth({
        available: false,
        online: true,
        supported: false,
        discovery: "ready",
      }),
    ).toEqual({
      label: "Unavailable",
      tone: "warning",
      reason: "Source computer needs an update",
    });
    expect(
      describeSelectionHealth({
        available: false,
        online: true,
        supported: true,
        discovery: "unavailable",
      }),
    ).toEqual({ label: "Unavailable", tone: "error", reason: "Source access unavailable" });
    expect(
      describeSelectionHealth({
        available: false,
        online: true,
        supported: true,
        discovery: "ready",
      }),
    ).toEqual({
      label: "Unavailable",
      tone: "muted",
      reason: "Model unavailable from this source",
    });
  });
});
