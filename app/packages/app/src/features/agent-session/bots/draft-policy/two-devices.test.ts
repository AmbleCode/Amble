/**
 * An unsent Bot draft reaches a person's other devices through the computer's Bots document, but its
 * Bot request is saved only on the device that prepared it. The other device must not send it as an
 * ordinary chat.
 */
import { afterEach, expect, test, vi } from "vitest";
import type {
  SongBotDocument,
  SongBotsRequest,
  SongBotsResult,
} from "@getpaseo/protocol/song-bots";
import { emptyDotsData, type DotsData } from "../model";
import { createDotsRepository, DOTS_STORAGE_KEY } from "../repository";
import { createHostSyncController, type HostSyncCache } from "../host-sync/controller";
import { emptyHostDocument } from "../host-sync/document";
import { createBotsOwnership } from "../host-sync/ownership";
import { createLockedBotsCreationLoader } from "./locked-creation";
import { makeBotsDraftPolicy } from "./model";
import { createBotsDraftPolicyRepository } from "./repository";

function memory() {
  const values = new Map<string, string>();
  return {
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: async (key: string) => {
      values.delete(key);
    },
  };
}

function computer() {
  let state = { type: "document" as const, generation: 1, document: emptyHostDocument() };
  return async (input: SongBotsRequest): Promise<SongBotsResult> => {
    if (input.action === "save") {
      if (input.expectedGeneration !== state.generation)
        return { type: "conflict", generation: state.generation };
      state = {
        type: "document",
        generation: state.generation + 1,
        document: structuredClone(input.document) as SongBotDocument,
      };
    }
    return structuredClone(state);
  };
}

/** One device: its own storage, its own copy of the Bots data, synced with the shared computer. */
async function device(request: ReturnType<typeof computer>, data: DotsData) {
  const storage = memory();
  await storage.setItem(DOTS_STORAGE_KEY, JSON.stringify(data));
  const repository = createDotsRepository(storage);
  await repository.load();
  let cache: HostSyncCache | null = null;
  let adopted = false;
  const controller = createHostSyncController({
    repository,
    serverId: "computer",
    owns: createBotsOwnership({ computers: () => ["computer"], claims: new Map() })("computer"),
    adoption: {
      needed: async () => !adopted,
      backup: async () => {},
      done: async () => {
        adopted = true;
      },
    },
    current: () => true,
    request,
    load: async () => cache,
    save: async (next) => {
      cache = structuredClone(next);
    },
    backup: async () => {},
  });
  await controller.start();
  await vi.advanceTimersByTimeAsync(40_000);
  return {
    storage,
    data: () => repository.getSnapshot().data,
    send: createLockedBotsCreationLoader(storage, async () => repository.getSnapshot().data),
    close: () => controller.close(),
  };
}

const unsentChat = (draftId: string, title: string) => ({
  draftId,
  dotId: "researcher",
  pageId: null,
  title,
  createdAt: 1793000000000,
  serverId: null,
  workspaceId: null,
  agentId: null,
});
const prepared: DotsData = {
  ...emptyDotsData(),
  policy: { research: false, memory: false, connectedApps: false, learning: true },
  spaces: [
    {
      id: "local",
      name: "Launch",
      description: "",
      hostBinding: { serverId: "computer", spaceId: "space" },
    },
  ],
  dots: [
    {
      id: "researcher",
      name: "Researcher",
      instructions: "Research.",
      spaceId: "local",
      composerDraftId: "composer-draft",
      policy: { research: false, memory: false, connectedApps: false, learning: true },
      computerBinding: { serverId: "computer", workspaceId: null, source: null },
    },
  ],
  chats: [unsentChat("learning-draft", "Learning"), unsentChat("page-draft", "Summarise this")],
};

afterEach(() => {
  vi.useRealTimers();
});

test.each([
  ["the composer draft", "composer-draft"],
  ["a Learning chat", "learning-draft"],
  ["a page-task chat", "page-draft"],
])("%s prepared on one device is never an ordinary chat on another", async (_name, draftId) => {
  vi.useFakeTimers();
  const request = computer();
  const desktop = await device(request, prepared);
  // What preparing the chat saves, on the preparing device alone.
  await createBotsDraftPolicyRepository(desktop.storage).save(
    makeBotsDraftPolicy(desktop.data(), desktop.data().dots[0]!, draftId)!,
  );
  const phone = await device(request, emptyDotsData());

  // The draft itself did sync.
  expect(phone.data().dots[0]?.composerDraftId).toBe("composer-draft");
  expect(phone.data().chats.map((chat) => chat.draftId)).toEqual(["learning-draft", "page-draft"]);
  await expect(phone.send(draftId, "computer")).rejects.toThrow("SONG_CREATION_REQUEST_MISSING");
  // The preparing device still holds it back only until its choices are reviewed.
  await expect(desktop.send(draftId, "computer")).rejects.toThrow("SONG_CREATION_REVIEW_REQUIRED");
  // A draft that belongs to no Bot stays an ordinary chat on both.
  await expect(phone.send("ordinary-draft", "computer")).resolves.toBeUndefined();
  desktop.close();
  phone.close();
});
