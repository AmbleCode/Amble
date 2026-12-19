import { expect, test, vi } from "vitest";
import {
  BotsDraftPolicySchema,
  makeBotsDraftPolicy,
  botsCreationForHost,
  isIdentityOnlyBotsDraft,
} from "./model";
import { emptyDotsData } from "../model";
import { createBotsDraftPolicyRepository } from "./repository";

const snapshot = () =>
  BotsDraftPolicySchema.parse({
    version: 1,
    draftId: "draft",
    dotId: "dot",
    dotName: "Writer",
    spaces: [
      {
        localId: "local-one",
        serverId: "computer-one",
        spaceId: "host-space-one",
        name: "Shared notes",
      },
      {
        localId: "local-two",
        serverId: "computer-two",
        spaceId: "host-space-two",
        name: "Other notes",
      },
    ],
    defaultLocalSpaceId: "local-one",
    policy: { research: true, memory: false, learning: true, skillDelivery: false },
  });

test("ordinary zero-Space Bots drafts register identity without tool or document authority", () => {
  const data = emptyDotsData();
  const dot = { id: "dot", name: "Researcher", instructions: "", spaceId: null };
  const policy = makeBotsDraftPolicy({ ...data, dots: [dot] }, dot, "draft")!;
  expect(isIdentityOnlyBotsDraft(policy)).toBe(true);
  const intent = botsCreationForHost(policy, "chosen-host", "read");
  expect(intent.spaceIds).toEqual([]);
  expect(intent.defaultSpaceId).toBeNull();
  expect(Object.values(intent.policy)).toEqual([false, false, false, false]);
  expect(intent.managedConnections).toBe(false);
});

test("creates exact computer-scoped access without transferring notes or borrowing another computer default", () => {
  const first = botsCreationForHost(snapshot(), "computer-one", "read");
  expect(first.spaceIds).toEqual(["host-space-one"]);
  expect(first.defaultSpaceId).toBe("host-space-one");
  expect(first).not.toHaveProperty("content");
  expect(botsCreationForHost(snapshot(), "computer-two", "write").defaultSpaceId).toBeNull();
});

test("Spaces on another computer do not stop this computer's chat, and grant it nothing", () => {
  const intent = botsCreationForHost(
    { ...snapshot(), managedConnections: true },
    "desk-computer",
    "read",
  );
  expect(intent.spaceIds).toEqual([]);
  expect(intent.defaultSpaceId).toBeNull();
  expect(Object.values(intent.policy)).toEqual([false, false, false, false]);
  expect(intent.managedConnections).toBe(false);
});

test("a preparation snapshot contains linked authorized metadata and never device-only page contents", () => {
  const dot = {
    id: "dot",
    name: "Writer",
    instructions: "Private instructions",
    spaceId: "local",
    authorizedSpaceIds: ["local", "shared"],
  };
  const data = {
    ...emptyDotsData(),
    spaces: [
      { id: "local", name: "Private", description: "" },
      {
        id: "shared",
        name: "Shared",
        description: "",
        hostBinding: { serverId: "computer-one", spaceId: "host-space" },
      },
    ],
    dots: [dot],
    pages: [
      {
        id: "page",
        spaceId: "local",
        parentId: null,
        title: "Private",
        content: "Never disclose this page",
        revision: 1,
        updatedAt: 1,
      },
    ],
  };
  const intent = makeBotsDraftPolicy(data, dot, "draft");
  expect(intent?.spaces).toEqual([
    { localId: "shared", serverId: "computer-one", spaceId: "host-space", name: "Shared" },
  ]);
  expect(JSON.stringify(intent)).not.toContain("Never disclose");
  expect(JSON.stringify(intent)).not.toContain("Private instructions");
});

test("retains immutable draft intent across restart and prevents concurrent replacement", async () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: vi.fn(async (key: string, text: string) => {
      values.set(key, text);
    }),
    removeItem: async (key: string) => {
      values.delete(key);
    },
  };
  const first = createBotsDraftPolicyRepository(storage);
  const restarted = createBotsDraftPolicyRepository(storage);
  const attempts = await Promise.allSettled([
    first.save(snapshot()),
    restarted.save({ ...snapshot(), dotId: "different-specialist" }),
  ]);
  expect(attempts.map((entry) => entry.status)).toEqual(["fulfilled", "rejected"]);
  expect(await restarted.load("draft")).toEqual(snapshot());
  await restarted.clear("draft");
  expect(await first.load("draft")).toBeNull();
});

test("failed checkpoints remain unavailable and invalid persisted bytes are not reset", async () => {
  let saved: string | null = null;
  const storage = {
    getItem: async () => saved,
    setItem: async () => {
      throw new Error("storage failed");
    },
    removeItem: vi.fn(async () => {}),
  };
  const repository = createBotsDraftPolicyRepository(storage);
  await expect(repository.save(snapshot())).rejects.toThrow("storage failed");
  expect(await repository.load("draft")).toBeNull();
  saved = "{invalid";
  await expect(repository.load("draft")).rejects.toThrow();
  expect(saved).toBe("{invalid");
  expect(storage.removeItem).not.toHaveBeenCalled();
});
