import { expect, test } from "vitest";
import type { SongCreationIntent } from "@getpaseo/protocol/song-creation";
import {
  BotsPagesService,
  type BotsPagesAccess,
  type BotsPagesPersistence,
} from "../pages/index.js";
import { BotsKnowledgeService, type BotsKnowledgeState } from "../knowledge/index.js";
import { createBotsInitialAdmission } from "./index.js";

const intent: SongCreationIntent = {
  draftId: "draft-one",
  dotId: "dot-one",
  spaceIds: ["space-one"],
  defaultSpaceId: "space-one",
  pageMode: "read",
  policy: { research: true, memory: false, learning: true, skillDelivery: false },
};

async function fixture(sequence = 0) {
  let allowed = true;
  let fail = false;
  let pagesState: Parameters<BotsPagesPersistence["save"]>[1] | null = null;
  let knowledgeState: BotsKnowledgeState | null = null;
  const access: BotsPagesAccess = {
    ownerId: "owner",
    actor: "owner",
    authorize: async () => allowed,
    authorizeAgent: async (id) => allowed && id === "agent-one",
  };
  const pages = new BotsPagesService({
    persistence: {
      load: async () => structuredClone(pagesState),
      save: async (_owner, value) => {
        pagesState = structuredClone(value);
      },
    },
  });
  const knowledge = new BotsKnowledgeService({
    persistence: {
      load: async () => structuredClone(knowledgeState),
      save: async (_owner, value) => {
        if (fail) throw new Error("storage failed");
        knowledgeState = structuredClone(value);
      },
    },
    resolveBinding: async (_access, id) =>
      pagesState?.bindings.find((row) => row.agentId === id) ?? null,
    readThreadStamp: async () => ({ epoch: "epoch-one", sequence }),
  });
  await pages.execute(access, {
    action: "link_space",
    spaceId: "space-one",
    name: "Notes",
    description: "",
  });
  return {
    pages,
    knowledge,
    access,
    admit: createBotsInitialAdmission({ pages, knowledge }),
    revoke: () => {
      allowed = false;
    },
    fail: (value: boolean) => {
      fail = value;
    },
  };
}

test("binds explicit access and immutable enrollment before the caller can start its initial prompt", async () => {
  const f = await fixture();
  let promptStarted = false;
  const result = await f.admit(f.access, "agent-one", intent).then((value) => {
    promptStarted = true;
    return value;
  });
  expect(promptStarted).toBe(true);
  expect(result.binding.mode).toBe("read");
  expect(result.policy.enrollment).toMatchObject({
    enabled: true,
    epoch: "epoch-one",
    sequence: 0,
  });
  const retry = await f.admit(f.access, "agent-one", intent);
  expect(retry).toEqual(result);
});

test("denies stale histories, changed retry grants and revoked owner authority", async () => {
  const old = await fixture(1);
  await expect(old.admit(old.access, "agent-one", intent)).rejects.toThrow(
    "SONG_CREATION_NOT_ENROLLED",
  );
  const f = await fixture();
  await f.admit(f.access, "agent-one", intent);
  await expect(f.admit(f.access, "agent-one", { ...intent, pageMode: "write" })).rejects.toThrow(
    "SONG_CREATION_CONFLICT",
  );
  f.revoke();
  await expect(f.admit(f.access, "agent-one", intent)).rejects.toThrow("SONG_CREATION_DENIED");
});

test("storage failure prevents initial-send admission and the exact partial binding can recover safely", async () => {
  const f = await fixture();
  f.fail(true);
  await expect(f.admit(f.access, "agent-one", intent)).rejects.toThrow(
    "SONG_KNOWLEDGE_UNAVAILABLE",
  );
  f.fail(false);
  const recovered = await f.admit(f.access, "agent-one", intent);
  expect(recovered.binding.revision).toBe(1);
  expect(recovered.policy.enrollment.enabled).toBe(true);
});
