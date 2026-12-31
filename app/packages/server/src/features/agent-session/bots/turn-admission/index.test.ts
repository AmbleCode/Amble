import { expect, test, vi } from "vitest";
import { createBotsDeliveryPolicy, createBotsTurnAdmission } from "./index.js";
import { BotsPagesService } from "../pages/index.js";
import {
  buildScheduledNotification,
  buildScheduleSendDetails,
} from "../../../../server/schedule/send-details.js";
import { BotsKnowledgeService } from "../knowledge/index.js";
import type { BotSkillDeliverySnapshot } from "@getpaseo/protocol/bot-learning";

const deferred = () => {
  let finish!: () => void;
  const promise = new Promise<void>((resolve) => {
    finish = resolve;
  });
  return { promise, finish };
};
const access = {
  ownerId: "owner",
  actor: "agent" as const,
  agentId: "agent",
  authorize: async () => true,
};
const skillSnapshot = (id: string): BotSkillDeliverySnapshot => ({
  id,
  agentId: "agent",
  dotId: "dot",
  bindingRevision: 1,
  pageBindingRevision: 1,
  skills: [
    {
      id: "skill",
      dotId: "dot",
      proposalId: "proposal",
      proposalDigest: "b".repeat(64),
      name: "Reviewed skill",
      content: "Private skill bytes",
      digest: "c".repeat(64),
      publishedAt: 1,
      withdrawn: false,
    },
  ],
  digest: "a".repeat(64),
  createdAt: 1,
});
function fixture() {
  const abort = new AbortController();
  const assertCurrent = vi.fn(async () => {
    if (abort.signal.aborted) throw new Error("BOT_RUNTIME_CANCELLED");
  });
  const release = vi.fn();
  const execute = vi.fn();
  const resolveAccess = vi.fn(async () => access);
  const prepareTurn = vi.fn(async () => skillSnapshot("snapshot-one"));
  const deliveryEnabled = vi.fn(async () => false);
  const stopIfCurrent = vi.fn(async () => undefined);
  const ports = {
    runtime: {
      isBotAgent: vi.fn(async () => true),
      assertAgentAllowed: vi.fn(async () => undefined),
      beginAgentOperation: vi.fn(async () => ({
        signal: abort.signal,
        revision: 0,
        assertCurrent,
        release,
      })),
    },
    knowledge: { service: { execute } as unknown as BotsKnowledgeService, resolveAccess },
    learning: { prepareTurn },
    deliveryEnabled,
    appendContext: (prompt: string, context: string) => `${prompt}\n${context}`,
    stopIfCurrent,
    diagnostic: vi.fn(),
  };
  return {
    ...createBotsTurnAdmission(ports),
    ports,
    abort,
    assertCurrent,
    release,
    execute,
    resolveAccess,
    prepareTurn,
    deliveryEnabled,
    stopIfCurrent,
  };
}
test("ordinary Bot identity with zero Spaces starts without expanding denied knowledge tools", async () => {
  let pageState: unknown = null;
  let knowledgeState: unknown = null;
  const pages = new BotsPagesService({
    persistence: {
      load: async () => pageState,
      save: async (_owner, state) => {
        pageState = structuredClone(state);
      },
    },
  });
  const owner = { ...access, actor: "owner" as const, authorizeAgent: async () => true };
  await pages.execute(owner, {
    action: "bind_agent",
    agentId: "agent",
    dotId: "dot",
    spaceIds: [],
    defaultSpaceId: null,
    mode: "read",
    expectedRevision: 0,
  });
  const knowledge = new BotsKnowledgeService({
    persistence: {
      load: async () => knowledgeState,
      save: async (_owner, state) => {
        knowledgeState = structuredClone(state);
      },
    },
    resolveBinding: async () => ({ agentId: "agent", dotId: "dot", revision: 1, spaceIds: [] }),
  });
  await knowledge.execute(owner, {
    action: "bind_policy",
    agentId: "agent",
    expectedRevision: 0,
    policy: { research: false, memory: false, learning: false, skillDelivery: false },
  });
  await expect(knowledge.execute(access, { action: "snapshot", agentId: "agent" })).rejects.toThrow(
    "BOT_KNOWLEDGE_DENIED",
  );
  const f = fixture();
  f.ports.deliveryEnabled = createBotsDeliveryPolicy({
    pages,
    knowledge,
    authorizeAgent: async () => true,
  }) as typeof f.ports.deliveryEnabled;
  const turn = createBotsTurnAdmission(f.ports);
  const settled = deferred();
  expect(
    await turn.admission.prepare("agent", "run", "original prompt", settled.promise, () => true),
  ).toBe("original prompt");
  expect(f.resolveAccess).not.toHaveBeenCalled();
  expect(f.prepareTurn).not.toHaveBeenCalled();
  settled.finish();
  turn.dispose();
});
test("legacy enrolled chats without a page binding skip optional delivery", async () => {
  const execute = vi.fn();
  const pages = new BotsPagesService({
    persistence: { load: async () => null, save: async () => undefined },
  });
  expect(
    await createBotsDeliveryPolicy({
      pages,
      knowledge: { execute } as unknown as BotsKnowledgeService,
      authorizeAgent: async () => true,
    })("agent"),
  ).toBe(false);
  expect(execute).not.toHaveBeenCalled();
});
test("non-Music turns retain their original prompt and lifecycle", async () => {
  const f = fixture();
  f.ports.runtime.isBotAgent.mockResolvedValue(false);
  expect(
    await f.admission.prepare("agent", "run", "original", deferred().promise, () => true),
  ).toBe("original");
  expect(f.ports.runtime.beginAgentOperation).not.toHaveBeenCalled();
});

test("canonical admission passes its exact run token to the existing immutable snapshot owner", async () => {
  const f = fixture();
  f.deliveryEnabled.mockResolvedValue(true);
  const settled = deferred();
  await f.admission.prepare("agent", "canonical-run", "prompt", settled.promise, () => true);
  expect(f.prepareTurn).toHaveBeenCalledWith(
    access,
    "agent",
    expect.any(AbortSignal),
    "canonical-run",
  );
  settled.finish();
  f.dispose();
});
test("pause rejects before learned content or provider preparation", async () => {
  const f = fixture();
  f.ports.runtime.beginAgentOperation.mockRejectedValue(new Error("BOT_RUNTIME_PAUSED"));
  await expect(
    f.admission.prepare("agent", "run", "prompt", deferred().promise, () => true),
  ).rejects.toThrow("BOT_RUNTIME_PAUSED");
  expect(f.deliveryEnabled).not.toHaveBeenCalled();
  expect(f.prepareTurn).not.toHaveBeenCalled();
});
test("opted-in delivery is tied to the admitted run and retired on settle", async () => {
  const f = fixture();
  f.deliveryEnabled.mockResolvedValue(true);
  const settled = deferred();
  expect(
    await f.admission.prepare("agent", "run", "prompt", settled.promise, () => true),
  ).toContain("snapshot-one");
  await f.assertSnapshotCurrent("agent", "snapshot-one");
  await expect(f.assertSnapshotCurrent("agent", "other")).rejects.toThrow(
    "BOT_LEARNING_STALE_SNAPSHOT",
  );
  settled.finish();
  await Promise.resolve();
  await expect(f.assertSnapshotCurrent("agent", "snapshot-one")).rejects.toThrow(
    "BOT_LEARNING_STALE_SNAPSHOT",
  );
  expect(f.release).toHaveBeenCalled();
});
test("a replacement run cannot load the prior snapshot or be retired by its settlement", async () => {
  const f = fixture();
  f.deliveryEnabled.mockResolvedValue(true);
  const prior = deferred();
  await f.admission.prepare("agent", "one", "prompt", prior.promise, () => true);
  f.prepareTurn.mockResolvedValue(skillSnapshot("snapshot-two"));
  await f.admission.prepare("agent", "two", "prompt", deferred().promise, () => true);
  prior.finish();
  await Promise.resolve();
  await expect(f.assertSnapshotCurrent("agent", "snapshot-one")).rejects.toThrow(
    "BOT_LEARNING_STALE_SNAPSHOT",
  );
  await f.assertSnapshotCurrent("agent", "snapshot-two");
  f.dispose();
});
test("pause during optional lookup fences the final prompt and stops only its exact current run", async () => {
  const f = fixture();
  const wait = deferred();
  f.deliveryEnabled.mockImplementation(async () => {
    await wait.promise;
    return false;
  });
  const pending = f.admission.prepare(
    "agent",
    "exact-run",
    "prompt",
    deferred().promise,
    () => true,
  );
  await vi.waitFor(() => expect(f.deliveryEnabled).toHaveBeenCalled());
  f.abort.abort();
  wait.finish();
  await expect(pending).rejects.toThrow("BOT_RUNTIME_CANCELLED");
  expect(f.stopIfCurrent).toHaveBeenCalledWith("agent", "exact-run");
  expect(f.release).toHaveBeenCalled();
});

test("skills the owner switched on for a Bot are added to its turn, and none otherwise", async () => {
  const f = fixture();
  const granted = vi.fn(async () => [
    { id: "writing", name: "Writing", content: "# Writing text" },
  ]);
  const turn = createBotsTurnAdmission({ ...f.ports, grantedSkills: granted });
  const settled = deferred();
  const prompt = await turn.admission.prepare("agent", "run", "hello", settled.promise, () => true);
  expect(granted).toHaveBeenCalledWith("agent", "hello", expect.any(Function));
  expect(prompt).toContain("hello");
  expect(prompt).toContain("# Writing text");
  expect(prompt).toContain("your own instructions and Amble permissions stay authoritative");
  settled.finish();
  turn.dispose();

  const none = createBotsTurnAdmission({ ...f.ports, grantedSkills: async () => [] });
  const again = deferred();
  expect(await none.admission.prepare("agent", "run-2", "hello", again.promise, () => true)).toBe(
    "hello",
  );
  again.finish();
  none.dispose();
});

test("a skill that cannot be read leaves the turn running without it", async () => {
  const f = fixture();
  const turn = createBotsTurnAdmission({
    ...f.ports,
    grantedSkills: async () => {
      throw new Error("BOT_KNOWLEDGE_UNAVAILABLE");
    },
  });
  const settled = deferred();
  expect(await turn.admission.prepare("agent", "run", "hello", settled.promise, () => true)).toBe(
    "hello",
  );
  settled.finish();
  turn.dispose();
});

test("skills with keywords get the first message once and are not offered after it", async () => {
  const f = fixture();
  const grantedSkills = vi.fn(async (_agentId: string, firstMessage: string | null) =>
    firstMessage?.includes("refund")
      ? [{ id: "refunds", name: "Refunds", content: "Ask for the order." }]
      : [],
  );
  const turn = createBotsTurnAdmission({ ...f.ports, grantedSkills });
  const first = deferred();
  const prompt = await turn.admission.prepare(
    "agent",
    "run-1",
    "Please handle this refund",
    first.promise,
    () => true,
  );
  expect(grantedSkills).toHaveBeenCalledWith(
    "agent",
    "Please handle this refund",
    expect.any(Function),
  );
  expect(prompt).toContain("Ask for the order.");
  first.finish();

  const second = deferred();
  expect(
    await turn.admission.prepare("agent", "run-2", "another refund", second.promise, () => true),
  ).toBe("another refund");
  expect(grantedSkills).toHaveBeenLastCalledWith("agent", null, expect.any(Function));
  second.finish();
  turn.dispose();
});

test("the first message hook runs once after a turn is admitted", async () => {
  const f = fixture();
  const firstMessage = vi.fn();
  const turn = createBotsTurnAdmission({ ...f.ports, firstMessage });
  const first = deferred();
  await turn.admission.prepare("agent", "run-1", "hello", first.promise, () => true);
  expect(firstMessage).toHaveBeenCalledWith("agent", "hello");
  first.finish();

  const second = deferred();
  await turn.admission.prepare("agent", "run-2", "again", second.promise, () => true);
  expect(firstMessage).toHaveBeenCalledTimes(1);
  second.finish();
  turn.dispose();
});

test("a Bot's call rules are added to every turn", async () => {
  const f = fixture();
  const turn = createBotsTurnAdmission({ ...f.ports, callRules: async () => "Call me rules" });
  for (const run of ["run", "run-2"]) {
    const settled = deferred();
    const prompt = await turn.admission.prepare("agent", run, "hello", settled.promise, () => true);
    expect(prompt).toContain("Call me rules");
    settled.finish();
  }
  turn.dispose();
});

test("playbooks and team instructions join a scheduled turn and no other", async () => {
  const f = fixture();
  const scheduledExtras = vi.fn(async (_agentId: string, job: string) => `For: ${job}`);
  const turn = createBotsTurnAdmission({ ...f.ports, scheduledExtras });
  const run = async (token: string, text: string) => {
    const settled = deferred();
    const prompt = await turn.admission.prepare("agent", token, text, settled.promise, () => true);
    settled.finish();
    return prompt;
  };
  await expect(run("typed", "File the invoice.")).resolves.toBe("File the invoice.");
  const details = buildScheduleSendDetails({
    scheduleId: "s",
    scheduleName: null,
    runId: "r",
    messageId: "m",
    scheduledFor: null,
    sentAt: "2026-12-05T09:30:00.000Z",
    trigger: "schedule",
    cadence: { type: "every", everyMs: 60_000 },
  });
  const sent = buildScheduledNotification("File the invoice.", details);
  await expect(run("scheduled", sent)).resolves.toContain("For: ");
  expect(scheduledExtras).toHaveBeenCalledTimes(1);
  turn.dispose();
});
