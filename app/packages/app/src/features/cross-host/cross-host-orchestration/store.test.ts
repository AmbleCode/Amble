import { beforeEach, expect, test, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async () => null,
    setItem: async () => {},
    removeItem: async () => {},
  },
}));

import { useCrossHostOrchestrationStore } from "./store";

beforeEach(() => useCrossHostOrchestrationStore.setState({ byPrimaryHost: {} }));

test("keeps delegation targets separate per orchestrating host", () => {
  const { setTargets } = useCrossHostOrchestrationStore.getState();
  setTargets("mac-1", [{ serverId: "windows-1", models: [{ provider: "codex", model: "gpt-5" }] }]);
  setTargets("windows-1", [{ serverId: "mac-1", models: [] }]);

  expect(useCrossHostOrchestrationStore.getState().byPrimaryHost).toEqual({
    "mac-1": [{ serverId: "windows-1", models: [{ provider: "codex", model: "gpt-5" }] }],
    "windows-1": [{ serverId: "mac-1", models: [] }],
  });
});

test("normalizes targets before storing them", () => {
  const { setTargets } = useCrossHostOrchestrationStore.getState();
  setTargets("mac-1", [
    {
      serverId: "  windows-1  ",
      models: [
        { provider: "codex", model: "gpt-5" },
        { provider: "codex", model: "gpt-5" },
      ],
    },
    { serverId: "windows-1", models: [] },
  ]);

  expect(useCrossHostOrchestrationStore.getState().byPrimaryHost["mac-1"]).toEqual([
    { serverId: "windows-1", models: [{ provider: "codex", model: "gpt-5" }] },
  ]);
});

test("clears one orchestrating host without touching another", () => {
  const { setTargets, clearPrimaryHost } = useCrossHostOrchestrationStore.getState();
  setTargets("mac-1", [{ serverId: "windows-1", models: [] }]);
  setTargets("windows-1", [{ serverId: "mac-1", models: [] }]);
  clearPrimaryHost("mac-1");

  expect(useCrossHostOrchestrationStore.getState().byPrimaryHost).toEqual({
    "windows-1": [{ serverId: "mac-1", models: [] }],
  });
});
