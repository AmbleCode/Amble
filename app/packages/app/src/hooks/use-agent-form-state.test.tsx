/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import type { MaterializedAgentProfile } from "@/agent-profiles";
import { useAgentFormState } from "./use-agent-form-state";

const fixture = vi.hoisted(() => ({
  entries: [] as ProviderSnapshotEntry[],
  preferences: {},
  update: vi.fn(async () => ({})),
  refresh: vi.fn(),
}));
vi.mock("./use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({
    entries: fixture.entries,
    isLoading: false,
    isRefreshing: false,
    error: null,
    refresh: fixture.refresh,
    refetchIfStale: fixture.refresh,
  }),
}));
vi.mock("./use-form-preferences", () => ({
  useFormPreferences: () => ({
    preferences: fixture.preferences,
    isLoading: false,
    updatePreferences: fixture.update,
  }),
  mergeProviderPreferences: vi.fn(),
}));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => false }));
// No host here, so the recorded connection usage query stays disabled.
function withQueryClient({ children }: { children: ReactNode }) {
  return createElement(QueryClientProvider, { client: new QueryClient() }, children);
}
// Host-hidden models sync from the host's config; these cases have no host config to read.
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({ config: null, patchConfig: vi.fn() }),
}));

const profile: MaterializedAgentProfile = {
  provider: "claude",
  modelId: "saved-model",
  modeId: "default",
  thinkingOptionId: "",
  options: {},
  systemPrompt: "",
};
const savedDraftOptions = { persistPreferences: false, requireExactModel: true };
function entry(models: ProviderSnapshotEntry["models"]): ProviderSnapshotEntry {
  return {
    provider: "claude",
    enabled: true,
    status: "ready",
    label: "Claude",
    modes: [{ id: "default", label: "Default" }],
    defaultModeId: "default",
    models,
  };
}
const otherModel = { provider: "claude", id: "other-model", label: "Other", isDefault: true };
beforeEach(() => {
  fixture.entries = [entry([otherModel])];
  fixture.preferences = {};
  fixture.update.mockClear();
});
afterEach(cleanup);

test("preference storage failure is contained and retains the selected draft", async () => {
  const saved = { provider: "claude", id: "saved-model", label: "Saved" };
  fixture.entries = [entry([otherModel, saved])];
  const { result } = await mounted();
  const diagnostic = vi.spyOn(console, "warn").mockImplementation(() => {});
  fixture.update.mockRejectedValueOnce(new Error("private storage path"));
  try {
    act(() => result.current.setProviderAndModelFromUser("claude", "saved-model"));
    await waitFor(() =>
      expect(diagnostic).toHaveBeenCalledWith(
        "[useAgentFormState] LYRE_PREFERENCES_SAVE_UNAVAILABLE",
      ),
    );
    expect(result.current.selectedModel).toBe("saved-model");
    expect(diagnostic).toHaveBeenCalledTimes(1);
  } finally {
    diagnostic.mockRestore();
  }
});

async function mounted() {
  const hook = renderHook(
    () =>
      useAgentFormState({
        serverId: "host",
        workingDir: "",
        initialValues: { provider: "claude", model: "other-model" },
      }),
    { wrapper: withQueryClient },
  );
  await waitFor(() => expect(hook.result.current.selectedProvider).toBe("claude"));
  return hook;
}

test("a saved draft model missing from the catalog cannot initialize as the provider default", async () => {
  const { result } = await mounted();
  let accepted: boolean | void = true;
  act(() => {
    accepted = result.current.applyProfileFromUser(profile, savedDraftOptions);
  });
  expect(accepted).toBe(false);
  expect(result.current.selectedModel).toBe("other-model");
  expect(fixture.update).not.toHaveBeenCalled();
});

test("the same saved choice initializes when its model arrives without changing global defaults", async () => {
  const hook = await mounted();
  let accepted: boolean | void = true;
  act(() => {
    accepted = hook.result.current.applyProfileFromUser(profile, savedDraftOptions);
  });
  expect(accepted).toBe(false);
  fixture.entries = [
    entry([otherModel, { provider: "claude", id: "saved-model", label: "Saved" }]),
  ];
  hook.rerender();
  act(() => {
    accepted = hook.result.current.applyProfileFromUser(profile, savedDraftOptions);
  });
  expect(accepted).toBe(true);
  expect(hook.result.current.selectedModel).toBe("saved-model");
  expect(fixture.update).not.toHaveBeenCalled();
});

test("an explicitly nonselectable saved model cannot fall back to another model", async () => {
  fixture.entries = [
    entry([
      otherModel,
      {
        provider: "claude",
        id: "saved-model",
        label: "Unavailable",
        isSelectable: false,
      },
    ]),
  ];
  const { result } = await mounted();
  let accepted: boolean | void = true;
  act(() => {
    accepted = result.current.applyProfileFromUser(profile, savedDraftOptions);
  });
  expect(accepted).toBe(false);
  expect(result.current.selectedModel).toBe("other-model");
});

test("a catalog alias resolves to the same canonical model", async () => {
  fixture.entries = [
    entry([
      otherModel,
      {
        provider: "claude",
        id: "canonical-model",
        label: "Saved",
        aliases: ["saved-model"],
      },
    ]),
  ];
  const { result } = await mounted();
  act(() => {
    expect(result.current.applyProfileFromUser(profile, savedDraftOptions)).toBe(true);
  });
  expect(result.current.selectedModel).toBe("canonical-model");
});

test("a provider without a catalog keeps the exact requested model for host validation", async () => {
  fixture.entries = [entry(undefined)];
  const { result } = await mounted();
  act(() => {
    expect(result.current.applyProfileFromUser(profile, savedDraftOptions)).toBe(true);
  });
  expect(result.current.selectedModel).toBe("saved-model");
});

test("a known empty catalog cannot initialize a saved concrete model", async () => {
  fixture.entries = [entry([])];
  const { result } = await mounted();
  act(() => {
    expect(result.current.applyProfileFromUser(profile, savedDraftOptions)).toBe(false);
  });
  expect(fixture.update).not.toHaveBeenCalled();
});

test("an unavailable provider cannot initialize the saved choice", async () => {
  const hook = await mounted();
  fixture.entries = [{ ...entry([otherModel]), status: "unavailable" }];
  hook.rerender();
  act(() => {
    expect(hook.result.current.applyProfileFromUser(profile, savedDraftOptions)).toBe(false);
  });
  expect(fixture.update).not.toHaveBeenCalled();
});

test("an ordinary explicit profile choice retains its existing default and preference behavior", async () => {
  const { result } = await mounted();
  act(() => {
    expect(result.current.applyProfileFromUser(profile)).toBe(true);
  });
  expect(result.current.selectedModel).toBe("other-model");
  expect(fixture.update).toHaveBeenCalledOnce();
});

test("the retained legacy default sentinel keeps its provider-default meaning", async () => {
  const { result } = await mounted();
  act(() => {
    expect(
      result.current.applyProfileFromUser({ ...profile, modelId: "default" }, savedDraftOptions),
    ).toBe(true);
  });
  expect(result.current.selectedModel).toBe("other-model");
  expect(fixture.update).not.toHaveBeenCalled();
});

test("suppressing preference persistence alone keeps ordinary profile fallback", async () => {
  const { result } = await mounted();
  act(() => {
    expect(result.current.applyProfileFromUser(profile, { persistPreferences: false })).toBe(true);
  });
  expect(result.current.selectedModel).toBe("other-model");
  expect(fixture.update).not.toHaveBeenCalled();
});
