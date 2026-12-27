import { describe, expect, it } from "vitest";
import { readCardSwitches, writeCardSwitches, type CardSettingsClient } from "./model";

function host(stored: Record<string, unknown>): CardSettingsClient & { stored: typeof stored } {
  const state = {
    stored,
    async invokePluginRpc(pluginId: string, method: string, input: unknown) {
      expect(pluginId).toBe("genui");
      if (method === "settings.preferences.read") {
        return { status: "ready", revision: "1", values: state.stored };
      }
      const write = input as { revision: string; values: Record<string, unknown> };
      expect(write.revision).toBe("1");
      state.stored = write.values;
      return { status: "saved", revision: "2", values: state.stored };
    },
  };
  return state;
}

describe("Generative UI card switches", () => {
  it("shows core on and extra off before anything is saved", async () => {
    await expect(readCardSwitches(host({}))).resolves.toEqual({
      coreCards: true,
      extraCards: false,
    });
  });

  it("changes one switch and keeps the add-on's other settings", async () => {
    const client = host({ webLookups: false, coreCards: true, extraCards: false });
    await expect(writeCardSwitches(client, { extraCards: true })).resolves.toEqual({
      coreCards: true,
      extraCards: true,
    });
    expect(client.stored).toEqual({ webLookups: false, coreCards: true, extraCards: true });
  });

  it("reports a write the host refused", async () => {
    const client: CardSettingsClient = {
      invokePluginRpc: async (_plugin, method) =>
        method.endsWith(".read")
          ? { status: "ready", revision: "1", values: {} }
          : { status: "conflict", error: "Settings changed" },
    };
    await expect(writeCardSwitches(client, { coreCards: false })).rejects.toThrow(
      "Settings changed",
    );
  });
});
