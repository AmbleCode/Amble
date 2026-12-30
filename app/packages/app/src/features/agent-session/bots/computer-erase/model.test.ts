import { describe, expect, it, vi } from "vitest";
import { eraseBotComputer, type EraseBotComputerPorts } from "./model";

const target = { serverId: "host", dotId: "a", bot: "Ada", computer: "Studio" };

function setup(overrides: Partial<EraseBotComputerPorts> = {}) {
  const ports: EraseBotComputerPorts = {
    confirm: vi.fn(async () => true),
    erase: vi.fn(async () => ({
      type: "bot_computer_erased" as const,
      serverId: "host",
      dotId: "a",
      removed: 4,
      remaining: 0,
    })),
    t: (key, values) => `${key} ${JSON.stringify(values ?? {})}`,
    ...overrides,
  };
  return ports;
}

describe("Erase a Bot's computer", () => {
  it("asks first, naming the Bot, as a destructive choice", async () => {
    const ports = setup();
    await eraseBotComputer(target, ports);
    expect(ports.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        destructive: true,
        title: expect.stringContaining("Ada"),
        message: expect.stringContaining("Ada"),
      }),
    );
    expect(ports.erase).toHaveBeenCalledWith("host", "a");
  });

  it("does nothing when the person cancels", async () => {
    const ports = setup({ confirm: async () => false });
    const started = vi.fn();
    await expect(eraseBotComputer(target, ports, started)).resolves.toBeNull();
    expect(ports.erase).not.toHaveBeenCalled();
    expect(started).not.toHaveBeenCalled();
  });

  it.each([
    [{ removed: 4, remaining: 0 }, "botsEraseComputer.done"],
    [{ removed: 0, remaining: 0 }, "botsEraseComputer.empty"],
    [{ removed: 2, remaining: 1 }, "botsEraseComputer.partly"],
  ])("says what happened for %o", async (count, key) => {
    const ports = setup({
      erase: async () => ({ type: "bot_computer_erased", serverId: "host", dotId: "a", ...count }),
    });
    await expect(eraseBotComputer(target, ports)).resolves.toContain(key);
  });

  it.each([
    ["BOT_COMPUTER_ERASE_BUSY", "botsEraseComputer.busy"],
    ["BOT_COMPUTER_ERASE_UNSAFE_FOLDER", "BOT_COMPUTER_ERASE_UNSAFE_FOLDER"],
    ["socket closed at /home/someone", "BOT_COMPUTER_UNAVAILABLE"],
  ])("reports the failure %s", async (message, shown) => {
    const ports = setup({ erase: async () => Promise.reject(new Error(message)) });
    await expect(eraseBotComputer(target, ports)).resolves.toContain(shown);
  });
});
