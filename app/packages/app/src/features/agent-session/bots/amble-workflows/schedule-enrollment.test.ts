import { expect, test, vi } from "vitest";
import { prepareBotsSchedule } from "./schedule-enrollment";
import type { BotsConversationTarget } from "./target";

const target: BotsConversationTarget = {
  serverId: "host",
  workspaceId: "workspace",
  agentId: "agent",
  draftId: "draft",
  dotId: "dot",
};
function fixture() {
  const result = {
    paused: false,
    revision: 0,
    updatedAt: 0,
    durability: "confirmed" as "confirmed" | "unconfirmed",
    cleanup: [],
  };
  const client = {
    fetchAgent: vi.fn(),
    getLastServerInfoMessage: vi.fn(() => ({ features: { botRuntime: true } })),
    botRuntime: vi.fn(async () => result),
  };
  const validate = vi.fn(async () => client);
  return { result, client, validate };
}

test("scheduling enrolls the exact original agent and Dot without resuming paused work", async () => {
  const f = fixture();
  f.result.paused = true;
  await prepareBotsSchedule(target, f);
  expect(f.client.botRuntime).toHaveBeenCalledExactlyOnceWith({
    action: "enroll_agent",
    agentId: "agent",
    dotId: "dot",
  });
  expect(f.validate).toHaveBeenCalledTimes(2);
});

test("unsupported hosts require an update before any enrollment", async () => {
  const f = fixture();
  f.client.getLastServerInfoMessage.mockReturnValue({ features: { botRuntime: false } });
  await expect(prepareBotsSchedule(target, f)).rejects.toThrow("BOT_SCHEDULE_HOST_UPDATE_REQUIRED");
  expect(f.client.botRuntime).not.toHaveBeenCalled();
});

test("advertisement without the client method cannot admit a schedule", async () => {
  const f = fixture();
  await expect(
    prepareBotsSchedule(target, {
      validate: async () => ({ ...f.client, botRuntime: undefined }),
    }),
  ).rejects.toThrow("BOT_SCHEDULE_HOST_UPDATE_REQUIRED");
  expect(f.client.botRuntime).not.toHaveBeenCalled();
});

test("a refused or changed target never reaches runtime enrollment", async () => {
  const f = fixture();
  f.validate.mockRejectedValueOnce(new Error("BOT_WORKFLOW_CONVERSATION_UNAVAILABLE"));
  await expect(prepareBotsSchedule(target, f)).rejects.toThrow(
    "BOT_WORKFLOW_CONVERSATION_UNAVAILABLE",
  );
  expect(f.client.botRuntime).not.toHaveBeenCalled();
});

test("a client replacement after enrollment cannot open or save a schedule", async () => {
  const f = fixture();
  f.validate.mockResolvedValueOnce(f.client).mockResolvedValueOnce({ ...f.client });
  await expect(prepareBotsSchedule(target, f)).rejects.toThrow("BOT_WORKFLOW_TARGET_CHANGED");
  expect(f.client.botRuntime).toHaveBeenCalledOnce();
});

test("revocation during enrollment fences the scheduling action", async () => {
  const f = fixture();
  f.validate
    .mockResolvedValueOnce(f.client)
    .mockRejectedValueOnce(new Error("BOT_WORKFLOW_TARGET_CHANGED"));
  await expect(prepareBotsSchedule(target, f)).rejects.toThrow("BOT_WORKFLOW_TARGET_CHANGED");
});

test("unconfirmed persistence cannot admit a schedule", async () => {
  const f = fixture();
  f.result.durability = "unconfirmed";
  await expect(prepareBotsSchedule(target, f)).rejects.toThrow("BOT_SCHEDULE_RUNTIME_UNAVAILABLE");
});

test("a lost enrollment reply is not replayed automatically", async () => {
  const f = fixture();
  f.client.botRuntime.mockRejectedValueOnce(new Error("connection lost"));
  await expect(prepareBotsSchedule(target, f)).rejects.toThrow("connection lost");
  expect(f.client.botRuntime).toHaveBeenCalledOnce();
  expect(f.validate).toHaveBeenCalledOnce();
});
