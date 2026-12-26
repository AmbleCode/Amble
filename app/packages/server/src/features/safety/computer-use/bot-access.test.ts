import { writeFileSync } from "node:fs";
import path from "node:path";
import pino from "pino";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppAccessEvent } from "./access-requests.js";
import { createBotComputerAccess, listBotComputerChoices } from "./bot-access.js";
import { ComputerUseError } from "./errors.js";
import { ComputerUseService } from "./service.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

let directory: string;
let file: string;
beforeEach(() => {
  directory = createTempDirSync("bot-computer-", { cleanup: "manual" });
  file = path.join(directory, "computer-use-bots.json");
});
afterEach(() => {
  removeTempDirSync(directory);
});

function serviceFor(platform: NodeJS.Platform, enabled = true, appAllowlist = ["Notepad"]) {
  const access = createBotComputerAccess(file, platform);
  const calls: string[] = [];
  const events: AppAccessEvent[] = [];
  const service = new ComputerUseService({
    readSettings: () => ({ enabled, appAllowlist }),
    saveSettings: () => undefined,
    emitAccessEvent: (_agentId, event) => events.push(event),
    logger: pino({ level: "silent" }),
    platform,
    resolveSupport: () => ({ supported: true }),
    resolveLaunch: () => ({ command: "ocu", args: ["mcp"] }),
    createTransport: async () => ({
      listToolNames: async () => [],
      callTool: async (name) => {
        calls.push(name);
        if (name === "list_apps") {
          return {
            content: [
              {
                type: "text",
                text:
                  platform === "win32"
                    ? "Notepad -- Notepad [running, pid=48172, window=Notepad]"
                    : "",
              },
            ],
          };
        }
        return {
          content: platform === "win32" ? [{ type: "text", text: "App=Notepad (pid 48172)" }] : [],
        };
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
  return { access, calls, click, events, service };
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
    expect(calls).toEqual(["list_apps", "click"]);
  });

  it("keeps the computer switch and the app list", async () => {
    const off = serviceFor("win32", false);
    await off.access.set("bot-1", true);
    expect(await off.click("bot-1", "Notepad")).toBe("COMPUTER_USE_DISABLED");
    const on = serviceFor("win32");
    expect(await on.click("bot-1", "Calculator")).not.toBe("ok");
    expect(on.calls).toHaveLength(0);
  });

  it("never lets a switched-on Bot control Amble, even when the allowlist names it", async () => {
    const unlisted = serviceFor("win32");
    await unlisted.access.set("bot-1", true);
    expect(await unlisted.click("bot-1", "Amble")).toBe("COMPUTER_USE_APP_NOT_ALLOWED");
    expect(unlisted.calls).toHaveLength(0);
    const listed = serviceFor("win32", true, ["Amble"]);
    expect(await listed.click("bot-1", "Amble")).toBe("COMPUTER_USE_APP_PROTECTED");
    expect(listed.calls).toHaveLength(0);
  });

  it("withdraws a waiting app-access card when the Bot is switched off", async () => {
    const harness = serviceFor("win32", true, []);
    await harness.access.set("bot-1", true);
    const waiting = harness.service.requestAppAccess("bot-1", { app: "Calculator" });
    await vi.waitFor(() => expect(harness.events).toHaveLength(1));
    const request = harness.events[0];
    if (request?.type !== "requested") throw new Error("nothing was asked");
    harness.service.withdrawAgentAccess("bot-1");
    await expect(waiting).resolves.toEqual({ status: "denied", app: "Calculator" });
    expect(harness.events.at(-1)).toMatchObject({ type: "resolved", state: "denied" });
    expect(
      harness.service.accessRequests.respond({
        agentId: "bot-1",
        requestId: request.requestId,
        allow: true,
        owner: true,
      }),
    ).toBe(false);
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
