import { expect, test, vi } from "vitest";
import { BotsRuntimeService } from "./service.js";
import type { BotsRuntimePersistence, BotsRuntimeState, BotsRuntimeFence } from "./contracts.js";

const owner = {
  ownerId: "owner",
  actor: "owner" as const,
  authorize: async () => true,
  authorizeAgent: async () => true,
};
const pause = { action: "set_paused", paused: true, requestId: "pause-1", expectedRevision: 0 };
function fixture() {
  let disk: BotsRuntimeState | null = null;
  let barrier: BotsRuntimeFence | null = null;
  const persistence = {
    load: vi.fn(async () => structuredClone(disk)),
    loadFence: vi.fn(async () => structuredClone(barrier)),
    save: vi.fn(async (_id: string, state: BotsRuntimeState) => {
      disk = structuredClone(state);
    }),
    fence: vi.fn(async (_id: string, value: BotsRuntimeFence) => {
      barrier = structuredClone(value);
    }),
  } satisfies BotsRuntimePersistence;
  const isBotAgent = vi.fn(async (_owner: string, id: string) => id === "bot-agent");
  const recordedDotIds = vi.fn(async (_owner: string, _id: string): Promise<string[]> => []);
  const activeOperations = vi.fn(
    async () =>
      [] as Array<{ id: string; kind: "turn"; stop(): Promise<"stopped" | "not_current"> }>,
  );
  let sequence = 0;
  const ports = {
    persistence,
    isBotAgent,
    recordedDotIds,
    activeOperations,
    now: () => 100,
    newId: () => `lease-${++sequence}`,
  };
  return {
    service: new BotsRuntimeService(ports),
    persistence,
    ports,
    disk: () => disk,
    barrier: () => barrier,
  };
}

test("owner authorization precedes parsing and private persistence", async () => {
  const f = fixture();
  await expect(f.service.execute({ ...owner, authorize: async () => false }, null)).rejects.toThrow(
    "BOT_RUNTIME_DENIED",
  );
  expect(f.persistence.load).not.toHaveBeenCalled();
  expect(f.persistence.save).not.toHaveBeenCalled();
});

test("durable pause survives host recreation and resume does not replay work", async () => {
  const f = fixture();
  expect(await f.service.execute(owner, pause)).toMatchObject({
    paused: true,
    revision: 1,
    durability: "confirmed",
  });
  const restarted = new BotsRuntimeService(f.ports);
  await expect(restarted.assertAgentAllowed("bot-agent")).rejects.toThrow("BOT_RUNTIME_PAUSED");
  await expect(restarted.assertAgentAllowed("ordinary-agent")).resolves.toBeUndefined();
  expect(
    await restarted.execute(owner, {
      action: "set_paused",
      paused: false,
      requestId: "resume-1",
      expectedRevision: 1,
    }),
  ).toMatchObject({ paused: false, revision: 2, durability: "confirmed" });
  await expect(
    new BotsRuntimeService(f.ports).assertAgentAllowed("bot-agent"),
  ).resolves.toBeUndefined();
  expect(f.ports.activeOperations).toHaveBeenCalledTimes(1);
});

test("pause fence inhibits after restart even when mutable state replacement fails", async () => {
  const f = fixture();
  f.persistence.save.mockRejectedValueOnce(new Error("disk"));
  expect(await f.service.execute(owner, pause)).toMatchObject({
    paused: true,
    durability: "confirmed",
  });
  expect(f.disk()).toBeNull();
  expect(f.barrier()?.revision).toBe(1);
  await expect(new BotsRuntimeService(f.ports).assertAgentAllowed("bot-agent")).rejects.toThrow(
    "BOT_RUNTIME_PAUSED",
  );
});

test("failed pause persistence remains blocked and truthfully unconfirmed; retry keeps identity", async () => {
  const f = fixture();
  f.persistence.fence.mockRejectedValueOnce(new Error("disk"));
  expect(await f.service.execute(owner, pause)).toMatchObject({
    paused: true,
    revision: 1,
    durability: "unconfirmed",
  });
  await expect(f.service.assertAgentAllowed("bot-agent")).rejects.toThrow("BOT_RUNTIME_PAUSED");
  expect(await f.service.execute(owner, pause)).toMatchObject({
    paused: true,
    revision: 1,
    durability: "confirmed",
  });
  expect(f.disk()?.requestId).toBe("pause-1");
});

test("failed resume rejects and leaves the durable pause unchanged; retry writes a higher revision", async () => {
  const f = fixture();
  await f.service.execute(owner, pause);
  expect(f.disk()).toMatchObject({ paused: true, revision: 1, requestId: "pause-1" });
  f.persistence.save.mockRejectedValueOnce(new Error("disk"));
  const resume = {
    action: "set_paused",
    paused: false,
    requestId: "resume-1",
    expectedRevision: 1,
  };
  await expect(f.service.execute(owner, resume)).rejects.toMatchObject({
    name: "BotRuntimeError",
    code: "BOT_RUNTIME_UNAVAILABLE",
  });
  expect(f.disk()).toMatchObject({ paused: true, revision: 1, requestId: "pause-1" });
  expect(await f.service.execute(owner, { action: "status" })).toMatchObject({
    paused: true,
    revision: 1,
    durability: "unconfirmed",
  });
  await expect(f.service.assertAgentAllowed("bot-agent")).rejects.toThrow("BOT_RUNTIME_PAUSED");
  expect(await f.service.execute(owner, resume)).toMatchObject({
    paused: false,
    revision: 2,
    durability: "confirmed",
  });
  expect(f.disk()).toMatchObject({ paused: false, revision: 2, requestId: "resume-1" });
});

test("repeated resume for the same request does not bump the revision twice", async () => {
  const f = fixture();
  await f.service.execute(owner, pause);
  const resume = {
    action: "set_paused",
    paused: false,
    requestId: "resume-1",
    expectedRevision: 1,
  };
  expect(await f.service.execute(owner, resume)).toMatchObject({
    paused: false,
    revision: 2,
    durability: "confirmed",
  });
  // Same requestId and same paused value replays the stored result; a stale
  // expectedRevision is not re-checked for an already-applied request.
  expect(await f.service.execute(owner, resume)).toMatchObject({
    paused: false,
    revision: 2,
    durability: "confirmed",
  });
  expect(f.persistence.save).toHaveBeenCalledTimes(2);
  expect(f.disk()).toMatchObject({ paused: false, revision: 2, requestId: "resume-1" });
});

test("stale writes and changed duplicate intent cannot undo a pause", async () => {
  const f = fixture();
  await f.service.execute(owner, pause);
  await expect(
    f.service.execute(owner, { ...pause, requestId: "different", paused: false }),
  ).rejects.toThrow("BOT_RUNTIME_CONFLICT");
  await expect(
    f.service.execute(owner, { ...pause, paused: false, expectedRevision: 1 }),
  ).rejects.toThrow("BOT_RUNTIME_CONFLICT");
  expect(f.disk()?.paused).toBe(true);
});

test("all exact Bot operations abort and report stopping until their owners settle", async () => {
  const f = fixture();
  const lease = await f.service.beginAgentOperation("bot-agent", "call");
  const other = await f.service.beginAgentOperation("ordinary-agent", "call");
  const result = await f.service.execute(owner, pause);
  expect(lease.signal.aborted).toBe(true);
  expect(other.signal.aborted).toBe(false);
  expect(result.cleanup).toEqual([{ id: "lease-1", kind: "call", outcome: "stopping" }]);
  await expect(lease.assertCurrent()).rejects.toThrow("BOT_RUNTIME_CANCELLED");
  lease.release();
  other.release();
  const status = await f.service.execute(owner, { action: "status" });
  expect(status.cleanup[0]?.outcome).toBe("stopped");
});

test("pause closes admission while membership lookup is pending", async () => {
  const f = fixture();
  let resolve!: (value: boolean) => void;
  f.ports.isBotAgent.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const admission = f.service.beginAgentOperation("bot-agent", "tool");
  await vi.waitFor(() => expect(resolve).toBeTypeOf("function"));
  await f.service.execute(owner, pause);
  resolve(true);
  await expect(admission).rejects.toThrow("BOT_RUNTIME_PAUSED");
});

test("exact-current cleanup cannot stop a replacement and failures stay visible", async () => {
  const f = fixture();
  let settle!: (value: "not_current") => void;
  const stop = vi.fn(
    () =>
      new Promise<"not_current">((done) => {
        settle = done;
      }),
  );
  f.ports.activeOperations.mockResolvedValueOnce([
    { id: "turn-old", kind: "turn", stop },
    {
      id: "turn-failed",
      kind: "turn",
      stop: async () => {
        throw new Error("interrupt");
      },
    },
  ]);
  const result = await f.service.execute(owner, pause);
  expect(result.cleanup.some((row) => row.outcome === "stopping")).toBe(true);
  await vi.waitFor(() => expect(stop).toHaveBeenCalledOnce());
  settle("not_current");
  await vi.waitFor(async () =>
    expect((await f.service.execute(owner, { action: "status" })).cleanup).toEqual([
      { id: "turn-old", kind: "turn", outcome: "not_current" },
      { id: "turn-failed", kind: "turn", outcome: "failed" },
    ]),
  );
});

test("corrupt persisted state fails closed without overwriting user bytes", async () => {
  const f = fixture();
  f.persistence.load.mockResolvedValueOnce({ paused: false } as BotsRuntimeState);
  await expect(f.service.execute(owner, pause)).rejects.toThrow("BOT_RUNTIME_UNAVAILABLE");
  expect(f.persistence.save).not.toHaveBeenCalled();
});

test("disposed admission cannot create more work and revokes owned leases", async () => {
  const f = fixture();
  const lease = await f.service.beginOwnerOperation("owner", "learning");
  f.service.dispose();
  expect(lease.signal.aborted).toBe(true);
  await expect(f.service.beginAgentOperation("bot-agent", "turn")).rejects.toThrow(
    "BOT_RUNTIME_UNAVAILABLE",
  );
});

test("ordinary Bot chats enroll durably without linked Spaces or optional capabilities", async () => {
  const f = fixture();
  await f.service.enrollAgent(owner, "plain-bot-chat", "researcher");
  await f.service.execute(owner, pause);
  const restarted = new BotsRuntimeService(f.ports);
  await expect(restarted.assertAgentAllowed("plain-bot-chat")).rejects.toThrow(
    "BOT_RUNTIME_PAUSED",
  );
  await expect(restarted.assertAgentAllowed("ordinary-chat")).resolves.toBeUndefined();
});

test("enrollment cannot nominate another principal's agent or reassign a specialist", async () => {
  const f = fixture();
  await expect(
    f.service.enrollAgent(
      { ...owner, authorizeAgent: async () => false },
      "private-agent",
      "researcher",
    ),
  ).rejects.toThrow("BOT_RUNTIME_DENIED");
  expect(f.persistence.save).not.toHaveBeenCalled();
  await f.service.enrollAgent(owner, "plain-bot-chat", "researcher");
  await expect(f.service.enrollAgent(owner, "plain-bot-chat", "scout")).rejects.toThrow(
    "BOT_RUNTIME_CONFLICT",
  );
});

test("a Bot id the computer's own records contradict is refused and nothing is kept", async () => {
  const f = fixture();
  f.ports.recordedDotIds.mockResolvedValue(["researcher"]);
  await expect(f.service.enrollAgent(owner, "linked-chat", "scout")).rejects.toThrow(
    "BOT_RUNTIME_CONFLICT",
  );
  expect(await f.service.enrolledDotId("linked-chat")).toBeNull();
  await f.service.enrollAgent(owner, "linked-chat", "researcher");
  expect(await f.service.enrolledDotId("linked-chat")).toBe("researcher");
});

test("revoked enrollment does not leave an in-memory or durable member", async () => {
  const f = fixture();
  let checks = 0;
  await expect(
    f.service.enrollAgent(
      { ...owner, authorizeAgent: async () => ++checks === 1 },
      "private-agent",
      "researcher",
    ),
  ).rejects.toThrow("BOT_RUNTIME_DENIED");
  expect(await f.service.isBotAgent("private-agent")).toBe(false);
  expect(f.persistence.save).not.toHaveBeenCalled();
});

test("native cleanup failure cannot be acknowledged as stopped by lease release", async () => {
  const f = fixture();
  const lease = await f.service.beginAgentOperation("bot-agent", "call");
  await f.service.execute(owner, pause);
  lease.release("failed");
  expect((await f.service.execute(owner, { action: "status" })).cleanup).toEqual([
    { id: "lease-1", kind: "call", outcome: "failed" },
  ]);
});
