import { describe, expect, it } from "vitest";
import {
  collectSelectableModels,
  collectSelectableModelRefs,
  normalizeRemoteModelRefs,
  remoteModelRefKey,
  resolveRemoteModelSelections,
  toggleRemoteModelSelection,
  type RemoteModelRef,
  type RemoteModelSource,
} from "./selection";

const model = (id: string, isSelectable?: boolean) => ({ id, label: id, isSelectable });
const source = (overrides: Partial<RemoteModelSource> = {}): RemoteModelSource => ({
  id: "host-a",
  label: "Host A",
  connected: true,
  remoteModelsSupported: true,
  discovery: "ready",
  providers: [
    {
      provider: "openai",
      label: "OpenAI",
      enabled: true,
      status: "ready",
      models: [model("gpt"), model("other")],
    },
  ],
  ...overrides,
});

describe("remote model selection", () => {
  it("normalizes API selections, removes malformed duplicates, and caps them at 32", () => {
    const input = [
      { sourceServerId: " host ", provider: " p ", model: " m " },
      { sourceServerId: "host", provider: "p", model: "m" },
      { sourceServerId: "", provider: "p", model: "bad" },
      null,
      ...Array.from({ length: 40 }, (_, index) => ({
        sourceServerId: "host",
        provider: "p",
        model: `model-${index}`,
      })),
    ];
    const result = normalizeRemoteModelRefs(input);
    expect(result).toHaveLength(32);
    expect(result[0]).toEqual({ sourceServerId: "host", provider: "p", model: "m" });
    expect(result).not.toContainEqual({ sourceServerId: "", provider: "p", model: "bad" });
  });

  it("collects multiple models from one host/provider and keeps labels", () => {
    expect(collectSelectableModels([source()])).toEqual([
      {
        sourceServerId: "host-a",
        sourceServerLabel: "Host A",
        provider: "openai",
        providerLabel: "OpenAI",
        model: "gpt",
        modelLabel: "gpt",
      },
      {
        sourceServerId: "host-a",
        sourceServerLabel: "Host A",
        provider: "openai",
        providerLabel: "OpenAI",
        model: "other",
        modelLabel: "other",
      },
    ]);
  });

  it("keeps the same model when it comes from distinct devices", () => {
    expect(
      collectSelectableModelRefs([source(), source({ id: "host-b", label: "Host B" })]),
    ).toContainEqual({ sourceServerId: "host-b", provider: "openai", model: "gpt" });
  });

  it("filters execution, offline, unsupported, forwarding, disabled, not-ready and unselectable entries", () => {
    const result = collectSelectableModelRefs(
      [
        source(),
        source({ id: "host-b", connected: false }),
        source({ id: "host-c", remoteModelsSupported: false }),
        source({
          id: "host-d",
          providers: [
            {
              provider: "remote-x",
              label: "Forwarded",
              enabled: true,
              status: "ready",
              models: [model("x")],
            },
          ],
        }),
        source({
          id: "host-e",
          providers: [
            {
              provider: "disabled",
              label: "Disabled",
              enabled: false,
              status: "ready",
              models: [model("x")],
            },
          ],
        }),
        source({
          id: "host-f",
          providers: [
            {
              provider: "starting",
              label: "Starting",
              enabled: true,
              status: "starting",
              models: [model("x")],
            },
          ],
        }),
        source({
          id: "host-g",
          providers: [
            {
              provider: "p",
              label: "P",
              enabled: true,
              status: "ready",
              models: [model("x", false)],
            },
          ],
        }),
      ],
      "host-a",
    );
    expect(result).toEqual([]);
  });

  it("deduplicates refs while preserving first occurrence", () => {
    const duplicated = source({
      providers: [
        {
          provider: "openai",
          label: "OpenAI",
          enabled: true,
          status: "ready",
          models: [model("gpt"), model("gpt")],
        },
      ],
    });
    expect(collectSelectableModelRefs([duplicated])).toEqual([
      { sourceServerId: "host-a", provider: "openai", model: "gpt" },
    ]);
    expect(remoteModelRefKey({ sourceServerId: "host-a", provider: "openai", model: "gpt" })).toBe(
      '["host-a","openai","gpt"]',
    );
  });

  it("removes only the exact tuple", () => {
    const current = [
      { sourceServerId: "a", provider: "p", model: "m" },
      { sourceServerId: "b", provider: "p", model: "m" },
    ];
    expect(toggleRemoteModelSelection(current, current[0])).toEqual({
      selection: [current[1]],
      changed: true,
    });
  });

  it("reports a full cap without evicting prior selection", () => {
    const current: RemoteModelRef[] = Array.from({ length: 32 }, (_, i) => ({
      sourceServerId: "a",
      provider: "p",
      model: String(i),
    }));
    const result = toggleRemoteModelSelection(current, {
      sourceServerId: "a",
      provider: "p",
      model: "new",
    });
    expect(result).toEqual({ selection: current, changed: false, reason: "limit" });
  });

  it("retains unavailable saved refs with an availability flag", () => {
    const saved = [
      { sourceServerId: "a", provider: "p", model: "gone" },
      { sourceServerId: "a", provider: "p", model: "kept" },
    ];
    expect(resolveRemoteModelSelections(saved, [saved[1]])).toEqual([
      { ...saved[0], available: false },
      { ...saved[1], available: true },
    ]);
  });
});
