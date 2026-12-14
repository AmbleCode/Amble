/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { useRoutedDraftSettings } from "./use-routed-draft-settings";

const mocks = vi.hoisted(() => ({ supported: true, updatePreferences: vi.fn() }));

vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => mocks.supported }));
vi.mock("@/runtime/host-runtime", () => ({ useHostRuntimeClient: () => null }));
vi.mock("@/features/routing/amble-routing", () => {
  const health = {
    providerId: "work",
    modelId: "opus",
    status: { kind: "running", entryId: "a" },
    entries: [{ id: "a", providerId: "work", defaultModeId: "bypass" }],
  };
  return { useRoutingHealth: () => health };
});
vi.mock("@/hooks/use-providers-snapshot", () => {
  const entries = [
    {
      provider: "work",
      defaultModeId: "ask",
      modes: [
        { id: "ask", label: "Ask" },
        { id: "bypass", label: "Bypass" },
      ],
      models: [
        {
          id: "opus",
          label: "Opus",
          defaultThinkingOptionId: "medium",
          thinkingOptions: [
            { id: "low", label: "Low" },
            { id: "medium", label: "Medium" },
          ],
        },
      ],
    },
  ];
  return { useProvidersSnapshot: () => ({ entries }) };
});
vi.mock("@/hooks/use-form-preferences", () => {
  const preferences = {};
  return {
    mergeProviderPreferences: (input: unknown) => input,
    useFormPreferences: () => ({ preferences, updatePreferences: mocks.updatePreferences }),
  };
});
vi.mock("@/utils/provider-definitions", () => ({
  resolveProviderDefinition: (id: string) => ({ id, modes: [] }),
}));

const render = (selectedProvider: string) =>
  renderHook(() => useRoutedDraftSettings({ serverId: "host", selectedProvider, cwd: "" }));

beforeEach(() => {
  mocks.supported = true;
  mocks.updatePreferences.mockReset().mockResolvedValue({});
});

test("a routed draft offers the next connection's own thinking and modes", () => {
  const { result } = render("amble-routing");

  expect(result.current).toMatchObject({
    provider: "work",
    modelId: "opus",
    selectedMode: "bypass",
    selectedThinkingOptionId: "medium",
  });
  expect(result.current?.modeOptions.map((mode) => mode.id)).toEqual(["ask", "bypass"]);

  act(() => result.current?.setThinkingOption("low"));
  act(() => result.current?.setMode("ask"));

  expect(result.current).toMatchObject({ selectedThinkingOptionId: "low", selectedMode: "ask" });
  expect(mocks.updatePreferences).toHaveBeenCalledTimes(2);
});

test("a provider picked by hand and an older host keep their own controls", () => {
  expect(render("work").result.current).toBeNull();
  mocks.supported = false;
  expect(render("amble-routing").result.current).toBeNull();
});
