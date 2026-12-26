import { mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { createBotsAgentSetups } from "./published-bots.js";
import { FileBotsAgentSetupPersistence } from "./persistence.js";
import type { BotsAgentSetupPorts, BotsAgentSetupReceipt } from "./setup.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const homes: string[] = [];
afterEach(async () => {
  await Promise.all(homes.splice(0).map((home) => removeTempDir(home)));
});

async function computer() {
  const home = await createTempDir("amble-published-bots-", { cleanup: "manual" });
  homes.push(home);
  const receipts = new FileBotsAgentSetupPersistence(path.join(home, "bot", "agent-setups"));
  const file = path.join(home, "bot", "published-bots.json");
  const diagnose = vi.fn();
  const start = () => createBotsAgentSetups(home, diagnose);
  return { home, receipts, file, diagnose, start };
}

let receiptCount = 0;
function receipt(agentId: string, extra: Partial<BotsAgentSetupReceipt>): BotsAgentSetupReceipt {
  const key = String(++receiptCount).padStart(64, "0");
  return {
    version: 1,
    key,
    digest: "b".repeat(64),
    callerAgentId: "parent",
    state: "needs_attention",
    agentId,
    workspaceId: "workspace",
    descriptor: {
      version: 1,
      dotId: `dot-${agentId}`,
      name: "Researcher",
      instructions: "Research",
      createdAt: receiptCount,
    },
    ...extra,
  };
}

const input = {
  requestId: "researcher-1",
  title: "Researcher",
  instructions: "Research",
  initialPrompt: "Research this",
  alwaysOn: false,
};
const ports = (agentId: string): BotsAgentSetupPorts => ({
  authorize: async () => true,
  assertRuntimeReady: async () => {},
  launch: async (_input, _descriptor, onCreated) => {
    await onCreated({ agentId, workspaceId: "workspace" });
  },
  enroll: async () => {},
  publish: async () => {},
});

test("the first start records only receipts whose Bot reached enrollment", async () => {
  const c = await computer();
  for (const saved of [
    receipt("published", { postCreate: "published", state: "started" }),
    receipt("enrolled", { postCreate: "enrolled" }),
    receipt("created-only", { postCreate: "created" }),
    receipt("no-phase", { state: "started" }),
    receipt("no-agent", { postCreate: "enrolled", agentId: undefined }),
  ])
    await c.receipts.save(saved.key, saved);
  const broken = "f".repeat(64);
  await writeFile(path.join(c.home, "bot", "agent-setups", `${broken}.json`), "{corrupt");

  const bots = await c.start();

  expect(await bots.publishedDotId("published")).toBe("dot-published");
  expect(await bots.publishedDotId("enrolled")).toBe("dot-enrolled");
  for (const agentId of ["created-only", "no-phase", "no-agent"])
    expect(await bots.publishedDotId(agentId)).toBeNull();
  expect(JSON.parse(await readFile(c.file, "utf8")).bots).toHaveLength(2);
});

test("the backfill runs once: a receipt that appears later adds nothing at the next start", async () => {
  const c = await computer();
  await c.start();
  const late = receipt("late", { postCreate: "published" });
  await c.receipts.save(late.key, late);
  const restarted = await c.start();
  expect(await restarted.publishedDotId("late")).toBeNull();
});

test("create_bot records the Bot it publishes, and the record survives a restart", async () => {
  const c = await computer();
  const bots = await c.start();
  expect(await bots.publishedDotId("child")).toBeNull();
  const result = await bots.setups.create("parent", input, ports("child"));
  expect(await bots.publishedDotId("child")).toBe(result.descriptor.dotId);
  expect(await (await c.start()).publishedDotId("child")).toBe(result.descriptor.dotId);
});

test("an unreadable record proves nothing, is not overwritten and does not stop create_bot", async () => {
  const c = await computer();
  await mkdir(path.dirname(c.file), { recursive: true });
  await writeFile(c.file, "{corrupt");
  const bots = await c.start();
  const result = await bots.setups.create("parent", input, ports("child"));
  expect(result).toMatchObject({ state: "started", postCreate: "published" });
  expect(await bots.publishedDotId("child")).toBeNull();
  expect(await readFile(c.file, "utf8")).toBe("{corrupt");
  expect(c.diagnose).toHaveBeenCalledWith("BOT_PUBLISHED_BOTS_UNAVAILABLE");
});

test("a linked record is refused", async () => {
  const c = await computer();
  const elsewhere = path.join(c.home, "elsewhere");
  await mkdir(elsewhere, { recursive: true });
  await writeFile(
    path.join(elsewhere, "published-bots.json"),
    JSON.stringify({ version: 1, bots: [{ agentId: "child", dotId: "dot-child" }] }),
  );
  await symlink(
    elsewhere,
    path.join(c.home, "bot"),
    process.platform === "win32" ? "junction" : "dir",
  );
  const bots = await c.start();
  expect(await bots.publishedDotId("child")).toBeNull();
  expect(c.diagnose).toHaveBeenCalledWith("BOT_PUBLISHED_BOTS_UNAVAILABLE");
});

test("the record is bounded: a full one keeps what it has and reports the limit", async () => {
  const c = await computer();
  const full = Array.from({ length: 2048 }, (_, index) => ({
    agentId: `agent-${index}`,
    dotId: `dot-${index}`,
  }));
  await mkdir(path.dirname(c.file), { recursive: true });
  await writeFile(c.file, JSON.stringify({ version: 1, bots: full }));
  const bots = await c.start();
  await bots.setups.create("parent", input, ports("one-too-many"));
  expect(await bots.publishedDotId("one-too-many")).toBeNull();
  expect(await bots.publishedDotId("agent-0")).toBe("dot-0");
  expect(c.diagnose).toHaveBeenCalledWith("BOT_PUBLISHED_BOTS_LIMIT");
});

test("Bots created at the same moment are all recorded", async () => {
  const c = await computer();
  const bots = await c.start();
  const agents = ["one", "two", "three", "four"];
  await Promise.all(
    agents.map((agentId) =>
      bots.setups.create("parent", { ...input, requestId: agentId }, ports(agentId)),
    ),
  );
  for (const agentId of agents) expect(await bots.publishedDotId(agentId)).toMatch(/^bot-/);
});
