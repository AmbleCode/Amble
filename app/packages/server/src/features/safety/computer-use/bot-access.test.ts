import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pino from "pino";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createBotComputerAccess, listBotComputerChoices } from "./bot-access.js";
import { ComputerUseError } from "./errors.js";
import { ComputerUseService } from "./service.js";

let directory: string;
let file: string;
beforeEach(() => {
  directory = mkdtempSync(path.join(tmpdir(), "bot-computer-"));
  file = path.join(directory, "computer-use-bots.json");
});
afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

function serviceFor(platform: NodeJS.Platform, enabled = true, appAllowlist = ["Notepad"]) {
  const access = createBotComputerAccess(file, platform);
  const calls: string[] = [];
  const service = new ComputerUseService({
    readSettings: () => ({ enabled, appAllowlist }),
    logger: pino({ level: "silent" }),
    resolveSupport: () => ({ supported: true }),
    resolveLaunch: () => ({ command: "ocu", args: ["mcp"] }),
    createTransport: async () => ({
      listToolNames: async () => [],
      callTool: async (name) => {
        calls.push(name);
        return { content: [] };
      },
      close: async () => {},
    }),
    isAgentAllowed: async (agentId) => !agentId.startsWith("bot"),
    isBotSwitchedOn: access.allows,
  });
  const click = async (agentId: string, app: string) => {
    try {
      await service.call(agentId, "desktop_click", { app });
      return "ok";
    } catch (error) {
      if (error instanceof ComputerUseError) return error.code;
      throw error;
    }
  };
  return { access, calls, click };
}

describe("a Bot on this Windows computer", () => {
  it("is refused until the owner switches that Bot on", async () => {
    const { access, calls, click } = serviceFor("win32");
    expect(await click("bot-1", "Notepad")).toBe("COMPUTER_USE_AGENT_NOT_ALLOWED");
    await access.set("bot-1", true);
    expect(await click("bot-1", "Notepad")).toBe("ok");
    expect(await click("bot-2", "Notepad")).toBe("COMPUTER_USE_AGENT_NOT_ALLOWED");
    await access.set("bot-1", false);
    expect(await click("bot-1", "Notepad")).toBe("COMPUTER_USE_AGENT_NOT_ALLOWED");
    expect(calls).toHaveLength(1);
  });

  it("keeps the computer switch and the app list", async () => {
    const off = serviceFor("win32", false);
    await off.access.set("bot-1", true);
    expect(await off.click("bot-1", "Notepad")).toBe("COMPUTER_USE_DISABLED");
    const on = serviceFor("win32");
    expect(await on.click("bot-1", "Calculator")).not.toBe("ok");
    expect(on.calls).toHaveLength(0);
  });

  it("asks for Amble like any other app", async () => {
    const unlisted = serviceFor("win32");
    await unlisted.access.set("bot-1", true);
    expect(await unlisted.click("bot-1", "Amble")).toBe("COMPUTER_USE_APP_NOT_ALLOWED");
    expect(unlisted.calls).toHaveLength(0);
    const listed = serviceFor("win32", true, ["Amble"]);
    expect(await listed.click("bot-1", "Amble")).toBe("ok");
  });

  it("is Windows only", async () => {
    const { access, click } = serviceFor("darwin");
    await access.set("bot-1", true);
    expect(await click("bot-1", "Notepad")).toBe("COMPUTER_USE_AGENT_NOT_ALLOWED");
  });

  it("lists the Bots that need the switch, and any switched-on Bot that is gone", async () => {
    const choices = await listBotComputerChoices({
      agents: async () => [
        { id: "project-agent", title: "Project" },
        { id: "bot-1", title: "Researcher" },
        { id: "bot-2" },
      ],
      isRefusedBot: async (agentId) => agentId.startsWith("bot"),
      switchedOn: ["bot-1", "bot-gone"],
    });
    expect(choices).toEqual([
      { agentId: "bot-1", name: "Researcher" },
      { agentId: "bot-2", name: null },
      { agentId: "bot-gone", name: null },
    ]);
  });

  it("switches no Bot on from an unreadable file", async () => {
    writeFileSync(file, "not json");
    expect(await createBotComputerAccess(file, "win32").allows("bot-1")).toBe(false);
  });
});
