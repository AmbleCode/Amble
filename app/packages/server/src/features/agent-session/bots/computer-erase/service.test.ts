import { createHash } from "node:crypto";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { botWorkspaceName } from "../../../../server/session/workspace-provisioning/bot-directory.js";
import { createTempDir } from "../../../../test-utils/temp-dir.js";
import { createBotComputerErase, type BotComputerErasePorts } from "./service.js";

let home: string;
let folder: string;

beforeEach(async () => {
  home = await createTempDir("bot-erase-service-");
  folder = join(home, "Bots", botWorkspaceName("a"));
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, "work.txt"), "x");
});

function setup(overrides: Partial<BotComputerErasePorts> = {}) {
  const calls: string[] = [];
  const ports: BotComputerErasePorts = {
    serverId: "host",
    paseoHome: home,
    hasBot: async (dotId) => dotId === "a",
    agents: async () => ["agent-1"],
    stopAgent: async (agentId) => void calls.push(`stop ${agentId}`),
    isWorking: () => false,
    stopTerminals: async () => void calls.push("terminals"),
    stopDesktop: async () => void calls.push("desktop"),
    audit: {
      startRun: vi.fn(async () => "run-1"),
      failRun: vi.fn(async () => {}),
    },
    ...overrides,
  };
  const service = createBotComputerErase(ports);
  const run = (dotId = "a", serverId = "host", current = () => true) =>
    service.execute({ current }, { action: "erase", serverId, dotId });
  return { service, ports, calls, run };
}

describe("the erase request", () => {
  it("stops the Bot's work, then removes its files and records it", async () => {
    const { run, calls, ports } = setup();
    await expect(run()).resolves.toEqual({
      type: "bot_computer_erased",
      serverId: "host",
      dotId: "a",
      removed: 1,
      remaining: 0,
    });
    expect(calls).toEqual(["stop agent-1", "terminals", "desktop"]);
    await expect(readdir(folder)).resolves.toEqual([]);
    expect(ports.audit.startRun).toHaveBeenCalledWith({
      botId: "a",
      initiator: { kind: "person", sourceId: "owner" },
      action: "computer.erase",
    });
  });

  it("removes the saved checkpoint copies of its files too", async () => {
    const digest = createHash("sha256").update("a").digest("hex");
    const copies = join(home, "bot", "bot-checkpoints", digest);
    await mkdir(copies, { recursive: true });
    await writeFile(join(copies, "HEAD"), "x");
    await expect(setup().run()).resolves.toMatchObject({ removed: 2, remaining: 0 });
    await expect(readdir(copies)).resolves.toEqual([]);
  });

  it("holds that Bot while it runs and releases it afterwards", async () => {
    let held = false;
    const { run, service } = setup({
      stopTerminals: async () => {
        held = service.isErasing("a") && !service.isErasing("b");
      },
    });
    await run();
    expect(held).toBe(true);
    expect(service.isErasing("a")).toBe(false);
    expect(service.active).toBe(false);
  });

  it.each([
    ["the work cannot be stopped", { stopAgent: async () => Promise.reject(new Error("no")) }],
    ["a turn is still running", { isWorking: () => true }],
    ["a terminal cannot be closed", { stopTerminals: async () => Promise.reject(new Error("no")) }],
  ])("removes nothing when %s", async (_name, overrides) => {
    const { run, service } = setup(overrides);
    await expect(run()).rejects.toThrow("BOT_COMPUTER_ERASE_BUSY");
    await expect(readdir(folder)).resolves.toEqual(["work.txt"]);
    expect(service.isErasing("a")).toBe(false);
  });

  it.each([
    ["a caller who is not the owner", "a", "host", false, "BOT_COMPUTER_ERASE_DENIED"],
    ["another computer", "a", "elsewhere", true, "BOT_COMPUTER_ERASE_DENIED"],
    ["a Bot this computer does not have", "z", "host", true, "BOT_COMPUTER_ERASE_UNKNOWN_BOT"],
  ])("refuses %s", async (_name, dotId, serverId, owner, code) => {
    const { run, calls } = setup();
    await expect(run(dotId, serverId, () => owner)).rejects.toThrow(code);
    expect(calls).toEqual([]);
    await expect(readdir(folder)).resolves.toEqual(["work.txt"]);
  });

  it("removes nothing when the audit record cannot be written", async () => {
    const { run } = setup({
      audit: { startRun: async () => Promise.reject(new Error("disk")), failRun: async () => {} },
    });
    await expect(run()).rejects.toThrow("disk");
    await expect(readdir(folder)).resolves.toEqual(["work.txt"]);
  });

  it("still erases when the cloud desktop cannot be reached", async () => {
    const { run } = setup({ stopDesktop: async () => Promise.reject(new Error("offline")) });
    await expect(run()).resolves.toMatchObject({ removed: 1 });
  });
});
