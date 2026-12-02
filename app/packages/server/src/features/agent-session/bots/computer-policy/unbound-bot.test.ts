import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBotsComputerHost, createRecordedBotLookup } from "../computer-actions-host/index.js";
import { BotsPagesService } from "../pages/index.js";
import { BotsRuntimeService } from "../runtime/index.js";
import { createBotsComputerPolicyRpc } from "./rpc.js";
import { FileComputerPolicyStore } from "./store.js";

const target = { serverId: "host", agentId: "nahida", dotId: "bot", workspaceId: "workspace" };
const owner = {
  ownerId: "owner",
  callerId: "local-owner",
  actor: "owner" as const,
  authorize: async () => true,
};
const directories: string[] = [];
afterEach(async () => {
  for (const directory of directories.splice(0))
    await rm(directory, { recursive: true, force: true });
});

/** A computer as in the 0.2.2 report: an enrolled Bot chat and no Pages store at all. */
async function computer() {
  const directory = await mkdtemp(path.join(tmpdir(), "computer-rules-"));
  directories.push(directory);
  let runtimeState: unknown = null;
  let fence: unknown = null;
  const runtime = new BotsRuntimeService({
    persistence: {
      load: async () => structuredClone(runtimeState),
      save: async (_owner: string, value: unknown) => {
        runtimeState = structuredClone(value);
      },
      loadFence: async () => structuredClone(fence),
      fence: async (_owner: string, value: unknown) => {
        fence = structuredClone(value);
      },
    },
    isSongAgent: async () => false,
  });
  await runtime.enrollAgent(
    { ...owner, authorizeAgent: async () => true },
    target.agentId,
    target.dotId,
  );
  const pages = new BotsPagesService({
    persistence: { load: async () => null, save: async () => undefined },
  });
  const host = createBotsComputerHost({
    directory: path.join(directory, "computer"),
    serverId: "host",
    pages,
    authorizeAgent: async () => true,
    agentScope: async () => ({ workspaceId: "workspace", cwd: directory }),
    recordedDotId: createRecordedBotLookup({
      serverId: "host",
      enrolledDotId: (agentId) => runtime.enrolledDotId(agentId),
      document: async () => ({ chats: [] }) as never,
    }),
    broker: { execute: vi.fn() },
    browserEnabled: () => true,
    beginOperation: async () => {
      throw new Error("not used");
    },
  });
  const store = new FileComputerPolicyStore(path.join(directory, "policy"));
  const rpc = createBotsComputerPolicyRpc({
    serverId: "host",
    store,
    approvals: { prepare: async () => ({ id: "approval", expiresAt: 1 }) },
    scope: (access, agentId) => host.rulesScope(access, agentId),
  });
  return { rpc, store };
}

describe("Computer rules for a Bot chat with no Pages binding", () => {
  it("the Owner loads and saves them", async () => {
    const { rpc, store } = await computer();
    expect(await rpc.execute(owner, { action: "policy_read", ...target })).toMatchObject({
      outcome: "read",
      policy: null,
    });
    const saved = await rpc.execute(owner, {
      action: "policy_write",
      ...target,
      expectedRevision: 0,
      policy: {
        rules: [{ effect: "deny", kinds: ["navigate"], pattern: "evil.example" }],
        defaultEffect: "deny",
      },
    });
    expect(saved).toMatchObject({ outcome: "saved", policy: { revision: 1 } });
    expect(await store.get(target.agentId)).toMatchObject({ revision: 1 });
  });

  it("still refuses an agent, another Bot, another workspace and an unrecorded chat", async () => {
    const { rpc, store } = await computer();
    const read = { action: "policy_read" as const, ...target };
    await expect(rpc.execute({ ...owner, actor: "agent" }, read)).rejects.toThrow(
      "SONG_COMPUTER_DENIED",
    );
    await expect(rpc.execute(owner, { ...read, dotId: "other" })).rejects.toThrow(
      "SONG_COMPUTER_DENIED",
    );
    await expect(rpc.execute(owner, { ...read, workspaceId: "other" })).rejects.toThrow(
      "SONG_COMPUTER_DENIED",
    );
    await expect(rpc.execute(owner, { ...read, agentId: "stranger" })).rejects.toThrow(
      "SONG_COMPUTER_NOT_SET_UP",
    );
    expect(await store.get(target.agentId)).toBeNull();
  });
});
