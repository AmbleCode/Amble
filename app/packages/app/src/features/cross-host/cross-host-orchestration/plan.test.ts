import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { describe, expect, it } from "vitest";
import {
  addCrossHostTargetModel,
  buildCrossHostDelegationPlan,
  findUnavailableCrossHostModels,
  isCrossHostModelAvailable,
  normalizeCrossHostTargets,
  removeCrossHostTarget,
  removeCrossHostTargetModel,
  resolveCrossHostCandidates,
  setCrossHostTargetModels,
  toggleCrossHostTarget,
} from "./plan";
import { MAX_CROSS_HOST_MODELS, MAX_CROSS_HOST_TARGETS, type CrossHostTarget } from "./types";

const claudeReady: ProviderSnapshotEntry[] = [
  {
    provider: "claude",
    status: "ready",
    enabled: true,
    models: [{ provider: "claude", id: "opus", label: "Opus" }],
  },
];

describe("normalizeCrossHostTargets", () => {
  it("trims, dedupes hosts and models, and drops invalid refs", () => {
    expect(
      normalizeCrossHostTargets([
        {
          serverId: "  mac-1  ",
          models: [
            { provider: "claude", model: "opus" },
            { provider: "claude", model: "opus" },
            { provider: "", model: "sonnet" },
          ],
        },
        { serverId: "mac-1", models: [] },
      ]),
    ).toEqual([{ serverId: "mac-1", models: [{ provider: "claude", model: "opus" }] }]);
  });

  it("caps the target and per-host model counts", () => {
    const hosts: CrossHostTarget[] = Array.from(
      { length: MAX_CROSS_HOST_TARGETS + 3 },
      (_value, index) => ({ serverId: `host-${index}`, models: [] }),
    );
    expect(normalizeCrossHostTargets(hosts)).toHaveLength(MAX_CROSS_HOST_TARGETS);

    const manyModels: CrossHostTarget[] = [
      {
        serverId: "mac-1",
        models: Array.from({ length: MAX_CROSS_HOST_MODELS + 3 }, (_value, index) => ({
          provider: "claude",
          model: `m-${index}`,
        })),
      },
    ];
    expect(normalizeCrossHostTargets(manyModels)[0]?.models).toHaveLength(MAX_CROSS_HOST_MODELS);
  });
});

describe("cross-host target reducers", () => {
  it("toggles a host on and off", () => {
    const added = toggleCrossHostTarget([], "mac-1");
    expect(added).toEqual([{ serverId: "mac-1", models: [] }]);
    expect(toggleCrossHostTarget(added, "mac-1")).toEqual([]);
  });

  it("adds, replaces, and removes per-host models without duplicates", () => {
    let targets = toggleCrossHostTarget([], "mac-1");
    targets = addCrossHostTargetModel(targets, "mac-1", { provider: "claude", model: "opus" });
    targets = addCrossHostTargetModel(targets, "mac-1", { provider: "claude", model: "opus" });
    expect(targets[0]?.models).toEqual([{ provider: "claude", model: "opus" }]);

    targets = setCrossHostTargetModels(targets, "mac-1", [{ provider: "codex", model: "gpt-5" }]);
    expect(targets[0]?.models).toEqual([{ provider: "codex", model: "gpt-5" }]);

    targets = removeCrossHostTargetModel(targets, "mac-1", { provider: "codex", model: "gpt-5" });
    expect(targets[0]?.models).toEqual([]);
    expect(removeCrossHostTarget(targets, "mac-1")).toEqual([]);
  });
});

describe("resolveCrossHostCandidates", () => {
  it("excludes the orchestrator, marks state, and lists connected hosts first", () => {
    const candidates = resolveCrossHostCandidates({
      hosts: [
        { serverId: "windows-1", label: "Windows", hostname: null },
        { serverId: "mac-1", label: "Mac", hostname: null },
        { serverId: "primary", label: "Primary", hostname: null },
      ],
      primaryServerId: "primary",
      connectedServerIds: new Set(["mac-1"]),
      targets: [{ serverId: "windows-1", models: [] }],
    });

    expect(candidates).toEqual([
      { serverId: "mac-1", displayName: "Mac", selected: false, connected: true },
      { serverId: "windows-1", displayName: "Windows", selected: true, connected: false },
    ]);
  });
});

describe("isCrossHostModelAvailable", () => {
  it("requires a ready, enabled provider that lists the model", () => {
    expect(isCrossHostModelAvailable(claudeReady, { provider: "claude", model: "opus" })).toBe(
      true,
    );
    expect(isCrossHostModelAvailable(claudeReady, { provider: "claude", model: "missing" })).toBe(
      false,
    );
    expect(isCrossHostModelAvailable(claudeReady, { provider: "codex", model: "opus" })).toBe(
      false,
    );
    expect(isCrossHostModelAvailable(undefined, { provider: "claude", model: "opus" })).toBe(false);
    expect(
      findUnavailableCrossHostModels(claudeReady, [
        { provider: "claude", model: "opus" },
        { provider: "claude", model: "missing" },
      ]),
    ).toEqual([{ provider: "claude", model: "missing" }]);
  });
});

describe("buildCrossHostDelegationPlan", () => {
  it("keeps every selected subagent model with its own slot", () => {
    const plan = buildCrossHostDelegationPlan({
      assignments: [{ serverId: "mac-1", prompt: "review the app" }],
      targets: [
        {
          serverId: "mac-1",
          models: [
            { provider: "claude", model: "opus" },
            { provider: "codex", model: "gpt-5" },
          ],
        },
      ],
      connectedServerIds: new Set(["mac-1"]),
    });
    expect(plan.delegations).toEqual([
      {
        serverId: "mac-1",
        slot: 0,
        model: { provider: "claude", model: "opus" },
        prompt: "review the app",
      },
      {
        serverId: "mac-1",
        slot: 1,
        model: { provider: "codex", model: "gpt-5" },
        prompt: "review the app",
      },
    ]);
  });
  it("binds assignments to the selected model and fails closed on bad targets", () => {
    const plan = buildCrossHostDelegationPlan({
      assignments: [
        { serverId: "mac-1", prompt: "  build the mac app  " },
        { serverId: "windows-1", prompt: "build the windows app" },
        { serverId: "not-selected", prompt: "do work" },
        { serverId: "mac-1", prompt: "   " },
      ],
      targets: [
        { serverId: "mac-1", models: [{ provider: "claude", model: "opus" }] },
        { serverId: "windows-1", models: [] },
      ],
      connectedServerIds: new Set(["mac-1"]),
    });

    expect(plan.delegations).toEqual([
      {
        serverId: "mac-1",
        slot: 0,
        model: { provider: "claude", model: "opus" },
        prompt: "build the mac app",
      },
    ]);
    expect(plan.problems).toEqual([
      { kind: "host-disconnected", serverId: "windows-1" },
      { kind: "host-not-selected", serverId: "not-selected" },
      { kind: "empty-prompt", serverId: "mac-1" },
    ]);
  });

  it("uses the host default model when none are configured", () => {
    const plan = buildCrossHostDelegationPlan({
      assignments: [{ serverId: "mac-1", prompt: "build" }],
      targets: [{ serverId: "mac-1", models: [] }],
      connectedServerIds: new Set(["mac-1"]),
    });
    expect(plan.delegations).toEqual([
      { serverId: "mac-1", slot: 0, model: null, prompt: "build" },
    ]);
    expect(plan.problems).toEqual([]);
  });
});
