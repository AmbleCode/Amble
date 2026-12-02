import { describe, expect, test } from "vitest";
import type { AgentModelDefinition, ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import {
  hasReadyProviderModel,
  connectAiModelState,
  isFreeOpenCodeModel,
  missingFreeStarter,
  providerQuickStartState,
  selectFreeOpenCodeModel,
} from "./model";

test("free setup eligibility uses usable model facts rather than provider status alone", () => {
  expect(hasReadyProviderModel(undefined)).toBe(false);
  expect(hasReadyProviderModel([entry()])).toBe(true);
  for (const change of [
    { enabled: false },
    { status: "error" as const },
    { status: "loading" as const },
    { notInstalled: true },
    { models: [] },
    { models: [model("hidden", { isSelectable: false })] },
  ])
    expect(hasReadyProviderModel([entry(change)])).toBe(false);
  // Hosted (managed) models are retired: an entry without selectable models is never ready.
  expect(hasReadyProviderModel([entry({ managed: true, models: [] })])).toBe(false);
});

test("unresolved and failed catalogs do not become an empty-model setup offer", () => {
  expect(connectAiModelState(undefined, false, false, null)).toBe("loading");
  expect(connectAiModelState([], false, true, null)).toBe("loading");
  expect(connectAiModelState([], false, false, "failed")).toBe("failed");
  expect(connectAiModelState([entry({ status: "error" })], false, false, null)).toBe("failed");
  expect(connectAiModelState([entry({ status: "loading" })], false, false, null)).toBe("loading");
  expect(connectAiModelState([], true, false, null)).toBe("ready");
  expect(connectAiModelState([entry()], false, false, null)).toBe("ready");
  expect(connectAiModelState([entry({ models: [] })], false, false, null)).toBe("empty");
});

function model(
  id = "space-bunny-free",
  overrides: Partial<AgentModelDefinition> = {},
): AgentModelDefinition {
  return {
    provider: "opencode",
    id: `opencode/${id}`,
    label: id,
    metadata: { supportsToolCall: true, cost: { input: 0, output: 0 } },
    ...overrides,
  };
}
function entry(overrides: Partial<ProviderSnapshotEntry> = {}): ProviderSnapshotEntry {
  return { provider: "opencode", enabled: true, status: "ready", models: [model()], ...overrides };
}

describe("free coding model selection", () => {
  test("prefers the starter independently of catalog order without mutating it", () => {
    const models = [model("big-pickle"), model("space-bunny-free")];
    expect(selectFreeOpenCodeModel(models)?.id).toBe("opencode/space-bunny-free");
    expect(models[0].id).toBe("opencode/big-pickle");
  });
  test("uses the available fallback when the preferred model disappears", () => {
    expect(selectFreeOpenCodeModel([model("big-pickle")])?.id).toBe("opencode/big-pickle");
  });
  test.each([
    { metadata: undefined },
    { metadata: { supportsToolCall: true, cost: { input: 0, output: 1 } } },
    { metadata: { supportsToolCall: true, cost: { input: 0, output: 0, cache_read: 1 } } },
    {
      metadata: {
        supportsToolCall: true,
        cost: { input: 0, output: 0, context_over_200k: { input: 1, output: 1 } },
      },
    },
    { metadata: { supportsToolCall: false, cost: { input: 0, output: 0 } } },
    { metadata: { cost: { input: 0, output: 0 } } },
    { metadata: { supportsToolCall: true, cost: { input: "0", output: "0" } } },
    { isSelectable: false },
    { provider: "paid-profile" },
    { id: "opencode/muse-contributor-free" },
    { id: "openrouter/space-bunny-free" },
  ] satisfies Partial<AgentModelDefinition>[])(
    "rejects paid, unknown and ineligible models %#",
    (overrides) => {
      expect(isFreeOpenCodeModel(model("space-bunny-free", overrides))).toBe(false);
      expect(selectFreeOpenCodeModel([model("space-bunny-free", overrides)])).toBeNull();
    },
  );
  test("does not auto-select once OpenCode has another connected source", () => {
    expect(selectFreeOpenCodeModel([model(), model("gpt", { id: "openai/gpt" })])).toBeNull();
  });
  test("ranks otherwise eligible coding models by reasoning then context", () => {
    const reasoning = model("new-free", {
      metadata: { supportsToolCall: true, supportsReasoning: true, cost: { input: 0, output: 0 } },
    });
    expect(selectFreeOpenCodeModel([model("other-free"), reasoning])).toBe(reasoning);
  });
});

test("loading, missing software, failed connections and ready catalogs remain distinct", () => {
  expect(providerQuickStartState(undefined)).toBe("pending");
  expect(providerQuickStartState([entry({ status: "loading" })])).toBe("pending");
  expect(providerQuickStartState([])).toBe("empty");
  expect(providerQuickStartState([entry({ notInstalled: true, status: "unavailable" })])).toBe(
    "empty",
  );
  expect(providerQuickStartState([entry({ enabled: false })])).toBe("empty");
  expect(providerQuickStartState([entry({ status: "error" })])).toBe("unavailable");
  expect(providerQuickStartState([entry()])).toBe("ready");
});

test("missing-free recovery is limited to a requested setup with no other connected source", () => {
  const paid = entry({
    models: [
      model("paid", { metadata: { supportsToolCall: true, cost: { input: 1, output: 1 } } }),
    ],
  });
  expect(missingFreeStarter([paid], false)).toBe(false);
  expect(missingFreeStarter([paid], true)).toBe(true);
  expect(missingFreeStarter([entry()], true)).toBe(false);
  expect(missingFreeStarter([paid, entry({ provider: "codex" })], true)).toBe(false);
  expect(missingFreeStarter([entry({ models: [model("paid", { id: "openai/gpt" })] })], true)).toBe(
    false,
  );
});

test("a ready provider without models cannot mask another enabled catalog failure", () => {
  const entries = [
    entry({ provider: "codex", models: [] }),
    entry({ provider: "claude", status: "error", models: [] }),
    entry({ enabled: false, notInstalled: true, status: "unavailable", models: [] }),
  ];
  expect(connectAiModelState(entries, false, false, null)).toBe("failed");
  expect(connectAiModelState(entries.toReversed(), false, false, null)).toBe("failed");
  expect(connectAiModelState(entries, true, false, null)).toBe("ready");
  expect(
    connectAiModelState([entry({ managed: true, models: [] }), entries[1]], false, false, null),
  ).toBe("failed");
});
