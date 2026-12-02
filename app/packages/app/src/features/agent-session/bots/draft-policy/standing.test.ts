import { expect, test } from "vitest";
import type { SongCreationIntent } from "@getpaseo/protocol/song-creation";
import { emptyDotsData, type Dot, type DotsData } from "../model";
import { createLockedBotsCreationLoader } from "./locked-creation";
import { makeBotsDraftPolicy } from "./model";
import { createBotsDraftPolicyRepository } from "./repository";
import { createBotsSendReviews } from "./review-repository";
import { createBotsComposerResume } from "./resume";
import { judgeBotsDraft, refreshBotsDraftRequest } from "./standing";

function memory() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: async (key: string) => {
      values.delete(key);
    },
  };
}

const none = { research: false, memory: false, connectedApps: false, learning: false };
const dot: Dot = {
  id: "researcher",
  name: "Researcher",
  instructions: "Research.",
  spaceId: "local",
  composerDraftId: "draft",
  policy: { ...none, learning: true, memory: true },
};
const data: DotsData = {
  ...emptyDotsData(),
  policy: { ...none, learning: true, memory: true },
  spaces: [
    {
      id: "local",
      name: "Launch",
      description: "",
      hostBinding: { serverId: "computer", spaceId: "space" },
    },
  ],
  dots: [dot],
  chats: [],
};
const stored = makeBotsDraftPolicy(data, dot, "draft")!;
const withDot = (change: Partial<Dot>): DotsData => ({ ...data, dots: [{ ...dot, ...change }] });
const judge = (current: DotsData, saved = stored, draftId = "draft") =>
  judgeBotsDraft({ data: current, draftId, stored: saved, ordinaryChosen: false });

const intent: SongCreationIntent = {
  draftId: "draft",
  dotId: "researcher",
  spaceIds: ["space"],
  defaultSpaceId: "space",
  pageMode: "read",
  managedConnections: false,
  policy: stored.policy,
};
const review = (serverId: string, locked: boolean) => ({
  version: 1 as const,
  draftId: "draft",
  serverId,
  snapshot: JSON.stringify(stored),
  provider: "claude",
  intent,
  approved: "ticked",
  locked,
});

test("a Bot draft without a request is missing until the person chooses an ordinary chat", () => {
  const missing = { data, draftId: "draft", stored: null, ordinaryChosen: false };
  expect(judgeBotsDraft(missing).standing).toBe("missing");
  expect(judgeBotsDraft({ ...missing, ordinaryChosen: true }).standing).toBe("ordinary");
  expect(judgeBotsDraft({ ...missing, draftId: "another" }).standing).toBe("ordinary");
});

test.each([
  ["a capability turned off", withDot({ policy: { ...none, learning: true } })],
  ["connections turned on", { ...withDot({ policy: { ...dot.policy!, connectedApps: true } }) }],
  ["another default Space", withDot({ spaceId: null, authorizedSpaceIds: ["local"] })],
])("an unsent composer draft is out of date after %s", (name, current) => {
  const enabled =
    name === "connections turned on"
      ? { ...current, policy: { ...data.policy!, connectedApps: true } }
      : current;
  expect(judge(enabled).standing).toBe("changed");
});

test("renaming a Bot or its Space changes nothing it allows", () => {
  const renamed = {
    ...withDot({ name: "Scout" }),
    spaces: [{ ...data.spaces[0]!, name: "Renamed" }],
  };
  expect(judge(renamed).standing).toBe("ready");
});

test("losing every linked Space while capabilities are on is reported, not sent", () => {
  expect(judge({ ...data, spaces: [] }).standing).toBe("unlinked");
});

test("a Learning chat keeps the request it was prepared with", () => {
  const learning = { ...data, dots: [{ ...dot, composerDraftId: undefined, policy: none }] };
  expect(judge(learning).standing).toBe("ready");
});

test("refreshing an unsent draft forgets what was ticked on the old settings", async () => {
  const storage = memory();
  const policies = createBotsDraftPolicyRepository(storage);
  const reviews = createBotsSendReviews(storage);
  await policies.save(stored);
  await reviews.save(review("computer", false));
  const next = makeBotsDraftPolicy(withDot({ policy: { ...none, learning: true } }), dot, "draft")!;
  const changed = { ...next, policy: { ...next.policy, memory: false } };
  await expect(refreshBotsDraftRequest(storage, changed, ["computer"])).resolves.toBe("refreshed");
  await expect(policies.load("draft")).resolves.toEqual(changed);
  await expect(reviews.load("draft", "computer")).resolves.toBeNull();
});

test("a sent draft keeps its request and its choices, on whichever computer it was sent", async () => {
  const storage = memory();
  const policies = createBotsDraftPolicyRepository(storage);
  const reviews = createBotsSendReviews(storage);
  await policies.save(stored);
  await reviews.save(review("computer", false));
  await reviews.save(review("laptop", true));
  const changed = { ...stored, policy: { ...stored.policy, memory: false } };
  await expect(refreshBotsDraftRequest(storage, changed, ["computer", "laptop"])).resolves.toBe(
    "sent",
  );
  await expect(policies.load("draft")).resolves.toEqual(stored);
  await expect(reviews.load("draft", "computer")).resolves.toMatchObject({ approved: "ticked" });
  const send = createLockedBotsCreationLoader(storage, async () =>
    withDot({ policy: { ...none, learning: true } }),
  );
  await expect(send("draft", "laptop")).resolves.toEqual(intent);
});

test("an identity-only draft is not sent as an ordinary chat after capabilities are turned on", async () => {
  const storage = memory();
  const plain = { ...withDot({ spaceId: null, policy: none }), spaces: [] };
  await createBotsDraftPolicyRepository(storage).save(
    makeBotsDraftPolicy(plain, plain.dots[0]!, "draft")!,
  );
  await expect(
    createLockedBotsCreationLoader(storage, async () => plain)("draft", "computer"),
  ).resolves.toBeUndefined();
  await expect(
    createLockedBotsCreationLoader(storage, async () => data)("draft", "computer"),
  ).rejects.toThrow("SONG_CREATION_REVIEW_CHANGED");
});

test("Bots data that cannot be read stops the send", async () => {
  const send = createLockedBotsCreationLoader(memory(), async () => {
    throw new Error("SONG_DRAFT_BOTS_DATA_UNAVAILABLE");
  });
  await expect(send("draft", "computer")).rejects.toThrow("SONG_DRAFT_BOTS_DATA_UNAVAILABLE");
});

test("continuing without Bot tools stays an ordinary chat", async () => {
  const storage = memory();
  const policies = createBotsDraftPolicyRepository(storage);
  await policies.save(stored);
  await policies.chooseOrdinary("draft");
  await expect(policies.load("draft")).resolves.toBeNull();
  await expect(
    createLockedBotsCreationLoader(storage, async () => data)("draft", "computer"),
  ).resolves.toBeUndefined();
});

async function resumed(seed: (storage: ReturnType<typeof memory>) => Promise<void>) {
  const storage = memory();
  await seed(storage);
  return createBotsComposerResume(storage)(dot, "draft");
}

test("a composer draft this device holds no request for is prepared here", async () => {
  await expect(resumed(async () => {})).resolves.toEqual({ ...dot, composerDraftId: undefined });
});

test.each([
  [
    "holds its request",
    async (storage: ReturnType<typeof memory>) =>
      createBotsDraftPolicyRepository(storage).save(stored),
  ],
  [
    "chose an ordinary chat",
    async (storage: ReturnType<typeof memory>) =>
      createBotsDraftPolicyRepository(storage).chooseOrdinary("draft"),
  ],
  [
    "cannot read its request",
    async (storage: ReturnType<typeof memory>) =>
      storage.setItem("amble-song-draft-policy-v1:draft", "{"),
  ],
])("a composer draft is only saved again when this device %s", async (_name, seed) => {
  await expect(resumed(seed)).resolves.toBe(dot);
});

test("a draft its Bot does not name yet is prepared as before", async () => {
  await expect(createBotsComposerResume(memory())(dot, "new-draft")).resolves.toBe(dot);
});
