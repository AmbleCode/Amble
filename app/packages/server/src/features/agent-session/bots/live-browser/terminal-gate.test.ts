import { describe, expect, it, vi } from "vitest";
import { LiveBrowserControl, LiveBrowserError, createBotsTerminalInputGate } from "./index.js";

function setup(bot = true) {
  const control = new LiveBrowserControl({
    audit: { startRun: vi.fn(async (b: unknown) => b) },
    store: { load: async () => [], save: async () => undefined },
  });
  const gate = createBotsTerminalInputGate(control, async () => bot);
  return { control, gate };
}

const codeOf = async (run: Promise<unknown>) => {
  try {
    await run;
  } catch (error) {
    return (error as LiveBrowserError).code;
  }
  return null;
};

describe("Bot terminal input gate", () => {
  it("lets the Bot type while it holds the computer", async () => {
    const { gate } = setup();
    await expect(gate("bot1", "send_terminal_keys")).resolves.toBeUndefined();
  });

  it("refuses keys and kill while a person holds, and says so in words", async () => {
    const { control, gate } = setup();
    await control.take("bot1", "dev-1");
    expect(await codeOf(gate("bot1", "send_terminal_keys"))).toBe("SONG_LIVE_HUMAN_HAS_CONTROL");
    expect(await codeOf(gate("bot1", "kill_terminal"))).toBe("SONG_LIVE_HUMAN_HAS_CONTROL");
    await expect(gate("bot1", "send_terminal_keys")).rejects.toThrow(/terminal/);
  });

  it("does not refuse reading, listing or creating a terminal", async () => {
    const { control, gate } = setup();
    await control.take("bot1", "dev-1");
    for (const name of ["capture_terminal", "list_terminals", "create_terminal"])
      await expect(gate("bot1", name)).resolves.toBeUndefined();
  });

  it("returns to the Bot on hand back without a snapshot, and holds per Bot", async () => {
    const { control, gate } = setup();
    await control.take("bot1", "dev-1");
    await expect(gate("bot2", "send_terminal_keys")).resolves.toBeUndefined();
    await control.release("bot1", "dev-1");
    await expect(gate("bot1", "send_terminal_keys")).resolves.toBeUndefined();
  });

  it("needs a check after a restart-recovered hold", async () => {
    const control = new LiveBrowserControl({
      audit: { startRun: vi.fn(async (b: unknown) => b) },
      store: { load: async () => ["bot1"], save: async () => undefined },
    });
    await control.init();
    const gate = createBotsTerminalInputGate(control, async () => true);
    expect(await codeOf(gate("bot1", "send_terminal_keys"))).toBe("SONG_LIVE_RECOVERY_REQUIRED");
    await control.acknowledgeRecovery("bot1");
    await expect(gate("bot1", "send_terminal_keys")).resolves.toBeUndefined();
  });

  it("passes agents that are not Bots and refuses when membership is unknown", async () => {
    const { control } = setup();
    await control.take("a1", "dev-1");
    await expect(
      createBotsTerminalInputGate(control, async () => false)("a1", "send_terminal_keys"),
    ).resolves.toBeUndefined();
    const unknown = createBotsTerminalInputGate(control, async () => {
      throw new Error("lookup");
    });
    expect(await codeOf(unknown("a1", "send_terminal_keys"))).toBe("SONG_LIVE_UNAVAILABLE");
    await expect(unknown("a1", "capture_terminal")).resolves.toBeUndefined();
  });
});
