import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { BrowserToolsExecuteInput } from "../../../../server/browser-tools/broker.js";
import { createBotsLiveBrowserWiring } from "./wiring.js";

const frame = (browserId: string) => ({
  requestId: "r",
  ok: true as const,
  result: {
    command: "live_frame" as const,
    browserId,
    mimeType: "image/jpeg" as const,
    dataBase64: "AAAA",
    width: 1000,
    height: 500,
    viewportWidth: 2000,
    viewportHeight: 1000,
    paused: null,
  },
});

function fakeBroker() {
  const commands: { command: string; args: Record<string, unknown> }[] = [];
  const broker = {
    supportsCommand: (command: string) =>
      command === "live_frame" || command === "live_input" || command === "snapshot",
    getRegisteredClientCount: () => 1,
    execute: vi.fn(async (input: BrowserToolsExecuteInput) => {
      const command = input.command;
      commands.push({ command: command.command, args: "args" in command ? command.args : {} });
      if (command.command === "live_frame") return frame(command.args.browserId);
      if (command.command === "new_tab")
        return {
          requestId: "r",
          ok: true as const,
          result: { command: "new_tab" as const, browserId: "tab-popup", url: "https://x" },
        };
      if (command.command === "snapshot")
        return {
          requestId: "r",
          ok: true as const,
          result: {
            command: "snapshot" as const,
            browserId: command.args.browserId,
            snapshot: "page",
            url: "https://x",
          },
        };
      return {
        requestId: "r",
        ok: true as const,
        result: { command: command.command, browserId: "granted-tab" },
      };
    }),
  };
  return { broker: broker as never, commands };
}

function wiringFor(broker: unknown) {
  return createBotsLiveBrowserWiring({
    paseoHome: mkdtempSync(path.join(tmpdir(), "live-target-")),
    broker: broker as never,
    audit: { startRun: vi.fn() },
    turnId: () => "turn-1",
    isBotAgent: async () => true,
    initiator: () => ({ kind: "agent" as const, sourceId: null }),
    announce: async () => undefined,
    grant: async () => ({ browserId: "granted-tab", workspaceId: "workspace-1", active: true }),
  });
}

describe("the live view follows the tab the Bot acts in", () => {
  it("shows the tab of the Bot's last action, not the originally granted tab", async () => {
    const { broker, commands } = fakeBroker();
    const wiring = wiringFor(broker);
    // A Bot's general browser tool switches to tab B through the same broker as its computer tools.
    await broker.execute({
      agentId: "bot-1",
      workspaceId: "workspace-1",
      command: { command: "snapshot", args: { browserId: "tab-b" } },
    } as never);

    await wiring.channel.screenshot("bot-1");

    const captured = commands.filter((entry) => entry.command === "live_frame");
    expect(captured.at(-1)?.args.browserId).toBe("tab-b");
  });

  it("follows a tab the Bot opened, not only the one it was granted", async () => {
    const { broker, commands } = fakeBroker();
    const wiring = wiringFor(broker);
    // `new_tab` carries no browserId; the broker's result names the tab it opened.
    await broker.execute({
      agentId: "bot-1",
      workspaceId: "workspace-1",
      command: { command: "new_tab", args: {} },
    } as never);

    await wiring.channel.screenshot("bot-1");

    expect(commands.findLast((entry) => entry.command === "live_frame")?.args.browserId).toBe(
      "tab-popup",
    );
  });

  it("shows the granted tab while the Bot has acted in none", async () => {
    const { broker, commands } = fakeBroker();
    const wiring = wiringFor(broker);

    await wiring.channel.screenshot("bot-1");

    expect(commands.findLast((entry) => entry.command === "live_frame")?.args.browserId).toBe(
      "granted-tab",
    );
  });

  it("refuses to show a different tab when the Bot acts in another workspace", async () => {
    const { broker, commands } = fakeBroker();
    const wiring = wiringFor(broker);
    await broker.execute({
      agentId: "bot-1",
      workspaceId: "workspace-2",
      command: { command: "snapshot", args: { browserId: "tab-other-workspace" } },
    } as never);

    await expect(wiring.channel.screenshot("bot-1")).rejects.toThrow("SONG_LIVE_OTHER_WORKSPACE");
    // It never falls back to the granted tab and shows a page the Bot is not in.
    expect(commands.some((entry) => entry.command === "live_frame")).toBe(false);
  });
});
