import { expect, test } from "vitest";
import type { SongCreationIntent } from "@getpaseo/protocol/song-creation";
import { createLockedBotsCreationLoader } from "./locked-creation";
import { createBotsDraftPolicyRepository } from "./repository";
import { createBotsSendReviews } from "./review-repository";
import type { BotsDraftPolicy } from "./model";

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
const intent: SongCreationIntent = {
  draftId: "draft",
  dotId: "dot",
  spaceIds: ["space"],
  defaultSpaceId: "space",
  pageMode: "read",
  managedConnections: true,
  policy: { research: false, memory: false, learning: false, skillDelivery: false },
};
const policy = (connections: boolean): BotsDraftPolicy => ({
  version: 1,
  draftId: "draft",
  dotId: "dot",
  dotName: "Helper",
  spaces: connections ? [{ localId: "space", serverId: "host", spaceId: "space", name: "S" }] : [],
  defaultLocalSpaceId: null,
  policy: { research: false, memory: false, learning: false, skillDelivery: false },
  managedConnections: connections,
});
async function setup(input: { policy?: BotsDraftPolicy; locked?: boolean }) {
  const storage = memory();
  if (input.policy) await createBotsDraftPolicyRepository(storage).save(input.policy);
  if (input.locked !== undefined)
    await createBotsSendReviews(storage).save({
      version: 1,
      draftId: "draft",
      serverId: "host",
      snapshot: "snapshot",
      provider: "claude",
      intent,
      approved: "signature",
      locked: input.locked,
    });
  return createLockedBotsCreationLoader(storage, async () => ({
    dots: [],
    chats: [],
    spaces: [],
  }));
}

test("a retry resends the Bot request the first send locked", async () => {
  const load = await setup({ policy: policy(true), locked: true });
  await expect(load("draft", "host")).resolves.toEqual(intent);
});

test("a Bot draft with no locked request is refused, never sent as an ordinary chat", async () => {
  await expect((await setup({ policy: policy(true) }))("draft", "host")).rejects.toThrow(
    "SONG_CREATION_REVIEW_REQUIRED",
  );
  await expect(
    (await setup({ policy: policy(true), locked: false }))("draft", "host"),
  ).rejects.toThrow("SONG_CREATION_REVIEW_REQUIRED");
});

test("an ordinary draft and an identity-only Bot draft send no Bot request", async () => {
  await expect((await setup({}))("draft", "host")).resolves.toBeUndefined();
  await expect((await setup({ policy: policy(false) }))("draft", "host")).resolves.toBeUndefined();
  await expect((await setup({}))(undefined, "host")).resolves.toBeUndefined();
});
