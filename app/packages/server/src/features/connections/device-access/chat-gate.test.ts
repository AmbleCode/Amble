// A device without "Use my connected accounts" must not borrow them through a chat that has them.
import { describe, expect, it, vi } from "vitest";
import { AgentManager } from "../../../server/agent/agent-manager.js";
import type { AgentOwner } from "../../../server/agent/agent-owner.js";
import type { AgentStorage } from "../../../server/agent/agent-storage.js";
import { ScheduleService } from "../../../server/schedule/service.js";
import { Session } from "../../../server/session.js";
import { sharedQueuePromptTarget } from "../../../server/session/shared-queue-session.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { CONNECTED_ACCOUNTS_CHAT_DENIED, mayReachChat } from "./index.js";

const device = (principalId: string): AgentOwner => ({ kind: "device", principalId });
const denied = device("denied");
const allowed = device("allowed");

/** Stored chats by id; `owners-chat` has no owner stamp, like one started on the computer. */
const chats: Record<string, { owner?: AgentOwner }> = {
  "owners-chat": {},
  "allowed-chat": { owner: allowed },
  "denied-chat": { owner: denied },
};
function manager(off = new Set(["denied"])) {
  return new AgentManager({
    logger: createTestLogger(),
    registry: { get: async (id: string) => chats[id] ?? null } as unknown as AgentStorage,
    connectedAccountsCheck: (owner) => owner.kind !== "device" || !off.has(owner.principalId),
  });
}
function load(agents: AgentManager, id: string, owner: AgentOwner | undefined) {
  (agents as unknown as { agents: Map<string, unknown> }).agents.set(id, { id, owner });
}

describe("who may speak into which chat", () => {
  const may = (owner: AgentOwner | undefined) => owner !== denied;
  it.each([
    ["the owner, into their own chat", [], undefined, true],
    ["an allowed device, into the owner's chat", [allowed], undefined, true],
    ["a denied device, into the owner's chat", [denied], undefined, false],
    ["a denied device, into an allowed device's chat", [denied], allowed, false],
    ["a denied device, into its own chat", [denied], denied, true],
    ["a schedule both devices wrote, into the owner's chat", [allowed, denied], undefined, false],
  ])("%s: %s", (_name, senders, chat, expected) => {
    expect(mayReachChat(may, senders, chat)).toBe(expected);
  });
});

describe.each(["stored", "loaded"])("a %s chat", (state) => {
  function setup() {
    const agents = manager();
    if (state === "loaded")
      for (const [id, chat] of Object.entries(chats)) load(agents, id, chat.owner);
    return agents;
  }
  it.each(["owners-chat", "allowed-chat"])("refuses a denied device in %s", async (id) => {
    await expect(setup().assertMaySpeakInto([denied], id)).rejects.toThrow(
      CONNECTED_ACCOUNTS_CHAT_DENIED,
    );
  });
  it.each(["owners-chat", "allowed-chat"])("admits an allowed device in %s", async (id) => {
    await expect(setup().assertMaySpeakInto([allowed], id)).resolves.toBeUndefined();
  });
  it("admits a denied device in its own chat", async () => {
    await expect(setup().assertMaySpeakInto([denied], "denied-chat")).resolves.toBeUndefined();
  });
});

describe("turn admission", () => {
  it("refuses a queued turn once the permission is switched off, and admits it before", () => {
    const off = new Set<string>();
    const agents = manager(off);
    load(agents, "owners-chat", undefined);
    expect(() => agents.assertMaySpeakIntoLoaded([denied], "owners-chat")).not.toThrow();
    off.add("denied");
    expect(() => agents.assertMaySpeakIntoLoaded([denied], "owners-chat")).toThrow(
      CONNECTED_ACCOUNTS_CHAT_DENIED,
    );
  });
});

describe("one agent messaging another", () => {
  function setup(sender: AgentOwner) {
    const agents = manager();
    load(agents, "sender", sender);
    const next = vi.fn(async () => undefined);
    agents.setAgentMessageAuthority(next);
    return { agents, next };
  }
  it("is refused from a denied device's chat into the owner's", async () => {
    const { agents, next } = setup(denied);
    await expect(agents.authorizeAgentMessage("sender", "owners-chat")).rejects.toThrow(
      CONNECTED_ACCOUNTS_CHAT_DENIED,
    );
    expect(next).not.toHaveBeenCalled();
  });
  it("goes on to the usual check from an allowed device's chat", async () => {
    const { agents, next } = setup(allowed);
    await agents.authorizeAgentMessage("sender", "owners-chat");
    expect(next).toHaveBeenCalledOnce();
  });
  it("goes on to the usual check between a denied device's own chats", async () => {
    const { agents, next } = setup(denied);
    await agents.authorizeAgentMessage("sender", "denied-chat");
    expect(next).toHaveBeenCalledOnce();
  });
});

describe("a connection's messages", () => {
  function send(sender: AgentOwner | undefined, agentId: string) {
    const check = Reflect.get(Session.prototype, "assertRemotePromptAllowed") as (
      this: unknown,
      agentId: string,
    ) => Promise<void>;
    return check.call(
      {
        assertRemoteMessageAllowed: async () => undefined,
        assertDeviceMaySpeakInto: Reflect.get(Session.prototype, "assertDeviceMaySpeakInto"),
        pairedDeviceStamp: () => sender,
        agentManager: manager(),
      },
      agentId,
    );
  }
  it("are refused from a denied device into the owner's chat", async () => {
    await expect(send(denied, "owners-chat")).rejects.toThrow(CONNECTED_ACCOUNTS_CHAT_DENIED);
  });
  it("are admitted from an allowed device, and from the owner", async () => {
    await expect(send(allowed, "owners-chat")).resolves.toBeUndefined();
    await expect(send(undefined, "owners-chat")).resolves.toBeUndefined();
  });
  it("are admitted from a denied device into its own chat", async () => {
    await expect(send(denied, "denied-chat")).resolves.toBeUndefined();
  });
});

describe("shared queue requests", () => {
  it.each([
    ["shared_queue_publish_request", [{}], "chat"],
    ["shared_queue_publish_request", [], undefined],
    ["shared_queue_stage_request", undefined, "chat"],
    ["shared_queue_edit_request", undefined, "chat"],
    ["shared.queue.send.request", undefined, "chat"],
    ["shared_queue_cancel_request", undefined, undefined],
    ["shared_queue_list_request", undefined, undefined],
  ])("%s", (type, items, expected) => {
    expect(sharedQueuePromptTarget({ type, agentId: "chat", items })).toBe(expected);
  });
});

describe("a schedule aimed at an existing chat", () => {
  const reached = new Error("reached the usual admission");
  function run(deviceOwners: string[] | undefined, agentId: string) {
    const admission = Reflect.get(ScheduleService.prototype, "existingAgentRunAdmission") as (
      this: unknown,
      schedule: unknown,
      agent: unknown,
    ) => Promise<unknown>;
    return admission.call(
      {
        agentManager: manager(),
        botsCoordinator: {
          existingAgentDispatchOptions: async () => {
            throw reached;
          },
        },
      },
      { deviceOwners },
      { id: agentId },
    );
  }
  it("does not run when a denied device wrote it and the chat is the owner's", async () => {
    await expect(run(["denied"], "owners-chat")).rejects.toThrow(CONNECTED_ACCOUNTS_CHAT_DENIED);
    await expect(run(["allowed", "denied"], "owners-chat")).rejects.toThrow(
      CONNECTED_ACCOUNTS_CHAT_DENIED,
    );
  });
  it.each([
    ["the owner wrote it", undefined, "owners-chat"],
    ["an allowed device wrote it", ["allowed"], "owners-chat"],
    ["a denied device aimed it at its own chat", ["denied"], "denied-chat"],
  ])("runs when %s", async (_name, deviceOwners, agentId) => {
    await expect(run(deviceOwners, agentId)).rejects.toBe(reached);
  });
});
