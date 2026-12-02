import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  formatSenderRules,
  openChannelSetupForm,
  parseSenderRules,
  type ChannelSetupDependencies,
} from "./setup-model";

let deps: ChannelSetupDependencies;
const pairing = {
  list: vi.fn(async () => ({
    pending: [
      {
        userId: "42",
        requestedAt: "2026-11-25T10:00:00.000Z",
        expiresAt: "2026-11-25T11:00:00.000Z",
      },
    ],
  })),
  approve: vi.fn(async () => ({ outcome: "approved" as const, userId: "42" })),
  clear: vi.fn(async () => 1),
};
beforeEach(() => {
  pairing.list.mockClear();
  pairing.approve.mockClear().mockResolvedValue({ outcome: "approved", userId: "42" });
  pairing.clear.mockClear();
  deps = {
    newId: () => "bot-1",
    accessPolicy: true,
    pairing,
    load: vi.fn(async () => ({
      connections: [],
      providers: ["claude"],
      projects: [],
    })),
    configure: vi.fn(async (config) => {
      const { credentials: _, ...publicConfig } = config;
      return { ...publicConfig, state: "online" };
    }),
    remove: vi.fn(async () => undefined),
  };
});
async function ready(options: Partial<ChannelSetupDependencies> = {}) {
  deps = { ...deps, ...options };
  const model = openChannelSetupForm(deps, true);
  await model.refresh();
  model.open();
  model.setField("botToken", "123:secret");
  model.setField("userIds", "1234, 99");
  model.setField("channelIds", "-123");
  return model;
}

describe("sender rule text", () => {
  it("round-trips chat and topic rules and rejects a malformed line", () => {
    const rules = parseSenderRules("-123: 1234, 99; -123#7: 99");
    expect(rules).toEqual([
      { channelId: "-123", userIds: ["1234", "99"] },
      { channelId: "-123", topicId: "7", userIds: ["99"] },
    ]);
    expect(parseSenderRules(formatSenderRules(rules!))).toEqual(rules);
    expect(parseSenderRules("")).toEqual([]);
    expect(parseSenderRules("no colon here")).toBeNull();
    expect(parseSenderRules("-123: ")).toBeNull();
  });
});

describe("access policy in the connection form", () => {
  it("sends policy, approvers, bots, rules and home channels only when the host supports them", async () => {
    const model = await ready();
    model.setField("dmPolicy", "pairing");
    model.setField("groupPolicy", "disabled");
    model.setField("approverUserIds", "99");
    model.setField("ownerUserIds", "99");
    model.setField("botUserIds", "1234");
    model.setField("homeChannelIds", "-123");
    model.setField("senderRules", "-123#7: 99");
    model.setField("replyAnchor", true);
    model.review();
    expect(model.getState().error).toBeNull();
    expect(model.getState().reviewed).toMatchObject({
      dmPolicy: "pairing",
      groupPolicy: "disabled",
      approverUserIds: ["99"],
      ownerUserIds: ["99"],
      botUserIds: ["1234"],
      homeChannelIds: ["-123"],
      senderRules: [{ channelId: "-123", topicId: "7", userIds: ["99"] }],
      replyAnchor: true,
    });
  });
  it("leaves the new fields out for a host without the capability", async () => {
    const older = await ready({ accessPolicy: false });
    older.setField("dmPolicy", "pairing");
    older.review();
    expect(older.getState().reviewed).not.toHaveProperty("dmPolicy");
    expect(older.getState().reviewed).not.toHaveProperty("senderRules");
  });
  it("reports a malformed sender rule instead of dropping it", async () => {
    const model = await ready();
    model.setField("senderRules", "not a rule");
    model.review();
    expect(model.getState().reviewed).toBeNull();
    expect(model.getState().error).toContain("CHANNEL_CONFIG_INVALID");
  });
  it("keeps saved access settings when credentials are replaced", async () => {
    const model = await ready();
    model.setField("dmPolicy", "pairing");
    model.setField("approverUserIds", "99");
    model.setField("homeChannelIds", "-123");
    model.review();
    await model.enable();
    model.replace(model.getState().connections[0]!);
    expect(model.getState().draft).toMatchObject({
      dmPolicy: "pairing",
      approverUserIds: "99",
      homeChannelIds: "-123",
      botToken: "",
    });
  });
});

describe("pairing approval", () => {
  it("loads requests, refuses a malformed code locally, and approves a good one", async () => {
    const model = await ready();
    await model.openPairing("bot-1");
    expect(model.getState().pairing.pending.map((item) => item.userId)).toEqual(["42"]);
    model.setPairingCode("abcd");
    await model.approvePairing();
    expect(pairing.approve).not.toHaveBeenCalled();
    expect(model.getState().pairing.notice).toContain("CHANNEL_PAIRING_CODE_INVALID");
    model.setPairingCode("abcd2345");
    await model.approvePairing();
    expect(pairing.approve).toHaveBeenCalledWith("bot-1", "ABCD2345");
    expect(model.getState().pairing.notice).toContain("Approved 42");
    expect(model.getState().pairing.code).toBe("");
  });
  it("says so plainly when approvals are locked or the code is wrong", async () => {
    const model = await ready();
    await model.openPairing("bot-1");
    model.setPairingCode("ABCD2345");
    pairing.approve.mockResolvedValueOnce({ outcome: "invalid" } as never);
    await model.approvePairing();
    expect(model.getState().pairing.notice).toContain("did not match");
    pairing.approve.mockResolvedValueOnce({
      outcome: "locked",
      lockedUntil: "2026-11-25T12:00:00.000Z",
    } as never);
    await model.approvePairing();
    expect(model.getState().pairing.notice).toContain("CHANNEL_PAIRING_LOCKED");
  });
  it("fails closed with a code when the host cannot be reached, and clears requests", async () => {
    const model = await ready();
    await model.openPairing("bot-1");
    model.setPairingCode("ABCD2345");
    pairing.approve.mockRejectedValueOnce(new Error("socket closed"));
    await model.approvePairing();
    expect(model.getState().pairing.notice).toContain("CHANNEL_PAIRING_FAILED");
    expect(model.getState().pairing.busy).toBe(false);
    await model.clearPairing();
    expect(pairing.clear).toHaveBeenCalledWith("bot-1");
    expect(model.getState().pairing.pending).toEqual([]);
    model.closePairing();
    expect(model.getState().pairing.connectionId).toBeNull();
  });
});

describe("Telegram forum topics (ADR-0205)", () => {
  const topics = {
    list: vi.fn(async () => [{ chatId: "-123", name: "Plans", threadId: 7 }]),
    ensure: vi.fn(async () => ({ outcome: "created" as const, threadId: 9 })),
    rename: vi.fn(async () => ({ outcome: "renamed" as const, threadId: 7 })),
  };
  beforeEach(() => {
    topics.list.mockClear();
    topics.ensure.mockClear();
    topics.rename.mockClear();
  });
  it("is offered only when the host supports it", async () => {
    expect((await ready()).getState().telegramTopics).toBe(false);
    expect((await ready({ topics })).getState().telegramTopics).toBe(true);
  });
  it("lists, refuses bad input locally, creates, and renames with a topic id", async () => {
    const model = await ready({ topics });
    await model.openTopics("bot-1");
    expect(model.getState().topics.topics).toEqual([
      { chatId: "-123", name: "Plans", threadId: 7 },
    ]);
    model.setTopicField("chatId", "group");
    model.setTopicField("name", "Ops");
    await model.saveTopic();
    expect(topics.ensure).not.toHaveBeenCalled();
    expect(model.getState().topics.notice).toContain("CHANNEL_TELEGRAM_TOPIC_INVALID");
    model.setTopicField("chatId", "-123");
    await model.saveTopic();
    expect(topics.ensure).toHaveBeenCalledWith("bot-1", "-123", "Ops");
    expect(model.getState().topics.notice).toContain("Created topic 9");
    model.setTopicField("threadId", "7");
    model.setTopicField("name", "Roadmap");
    await model.saveTopic();
    expect(topics.rename).toHaveBeenCalledWith("bot-1", "-123", 7, "Roadmap");
    expect(model.getState().topics.notice).toBe("Topic renamed.");
  });
  it("explains a refused chat and fails closed when the host cannot be reached", async () => {
    const model = await ready({ topics });
    await model.openTopics("bot-1");
    model.setTopicField("chatId", "-999");
    model.setTopicField("name", "Ops");
    topics.ensure.mockResolvedValueOnce({
      outcome: "failed",
      code: "CHANNEL_TELEGRAM_TOPIC_CHAT_NOT_ALLOWED",
    } as never);
    await model.saveTopic();
    expect(model.getState().topics.notice).toContain("not approved for this bot");
    expect(model.getState().topics.notice).toContain("(CHANNEL_TELEGRAM_TOPIC_CHAT_NOT_ALLOWED)");
    topics.ensure.mockRejectedValueOnce(new Error("offline"));
    await model.saveTopic();
    expect(model.getState().topics.notice).toContain("CHANNEL_TELEGRAM_TOPIC_FAILED");
    expect(model.getState().topics.busy).toBe(false);
  });
});
