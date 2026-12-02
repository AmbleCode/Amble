import { describe, expect, it } from "vitest";
import { providerSubagentEffectiveModel } from "./provider-model";
import type { ProviderSubagentDescriptorPayload } from "@getpaseo/protocol/messages";

const child: ProviderSubagentDescriptorPayload = {
  id: "child",
  parentAgentId: "parent",
  provider: "codex",
  title: "Worker",
  description: null,
  status: "running",
  toolCallId: null,
  createdAt: "2026-10-11T00:00:00Z",
  updatedAt: "2026-10-11T00:00:00Z",
};

describe("providerSubagentEffectiveModel", () => {
  it.each([
    null,
    undefined,
    child,
    { ...child, model: "parent-model" },
    { ...child, requestedModel: "opus", subtitle: "opus · 4k tokens" },
    { ...child, reportedModel: null },
  ])("reports unknown without a native effective-model contract (%j)", (descriptor) =>
    expect(providerSubagentEffectiveModel(descriptor)).toBeNull(),
  );
  it("uses only the typed child execution report even when the requested model differs", () => {
    const descriptor = {
      ...child,
      model: "parent-model",
      requestedModel: "requested-child",
      subtitle: "requested-child · Extra High",
      reportedModel: { modelId: "actual-child", turnId: "native-turn" },
    };
    expect(providerSubagentEffectiveModel(descriptor)).toBe("actual-child");
  });
});
