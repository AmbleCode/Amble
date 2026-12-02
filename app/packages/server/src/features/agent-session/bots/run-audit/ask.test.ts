import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import {
  SongRunAuditRequestSchema,
  SongRunAuditResultSchema,
} from "@getpaseo/protocol/song-run-audit";
import {
  BotsRunAuditService,
  createBotsRunAuditAsk,
  createBotsRunAuditRpc,
  FileBotsRunAuditPersistence,
  type BotsRunAuditAskPorts,
} from "./index.js";

const roots: string[] = [];
afterEach(async () => {
  for (const directory of roots.splice(0)) await rm(directory, { recursive: true, force: true });
});

const owner = { ownerAllowed: () => true };
const NOW = Date.parse("2026-11-28T12:00:00Z");
const choice = { provider: "claude", model: "model-a", label: "Claude · Model A" };
const question = { action: "ask" as const, question: "What failed yesterday?", ...choice };

async function fixture(replies: string[], overrides: Partial<BotsRunAuditAskPorts> = {}) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "amble-run-audit-ask-"));
  roots.push(directory);
  const audit = new BotsRunAuditService(new FileBotsRunAuditPersistence(directory));
  await audit.startRun({
    botId: "bot-research",
    initiator: { kind: "schedule", sourceId: "secret-source" },
    action: "schedule.private-action-name",
  });
  const complete = vi.fn<BotsRunAuditAskPorts["model"]["complete"]>();
  for (const reply of replies) complete.mockResolvedValueOnce(reply);
  const asking = createBotsRunAuditAsk(audit, {
    models: async () => [choice],
    model: { complete },
    botName: async () => "Research",
    now: () => NOW,
    ...overrides,
  });
  return { audit, complete, rpc: createBotsRunAuditRpc(audit, asking) };
}

const ask = (request: typeof question) =>
  SongRunAuditRequestSchema.parse({
    action: request.action,
    question: request.question,
    provider: request.provider,
    model: request.model,
    timeZone: "Europe/London",
  });

test("a question becomes checked filters that select the rows", async () => {
  const f = await fixture([
    '```json\n{"answerable":"yes","unanswered":null,"filters":{"bot":"b1","kind":"schedule","unattended":null,"phase":null,"since":"2026-11-27T00:00:00Z","until":null}}\n```',
  ]);
  const answer = await f.rpc.execute(owner, ask(question));
  expect(SongRunAuditResultSchema.parse(answer)).toEqual({
    type: "answer",
    answerable: "yes",
    unanswered: null,
    filters: {
      botId: "bot-research",
      kind: "schedule",
      since: Date.parse("2026-11-27T00:00:00Z"),
    },
    botName: "Research",
  });
});

test("the model is sent the question and Bot names, never a log row, and gets no choice of model", async () => {
  const f = await fixture(['{"answerable":"yes","filters":{}}']);
  await f.rpc.execute(owner, ask(question));
  const sent = f.complete.mock.calls[0]![0];
  expect(sent).toMatchObject({ provider: "claude", model: "model-a" });
  expect(JSON.parse(sent.user)).toMatchObject({
    question: "What failed yesterday?",
    timeZone: "Europe/London",
    bots: [{ ref: "b1", name: "Research" }],
  });
  expect(`${sent.system}${sent.user}`).not.toMatch(
    /private-action-name|secret-source|bot-research/,
  );
});

test("asking is on the trail without the question's words", async () => {
  const f = await fixture(['{"answerable":"yes","filters":{}}']);
  await f.rpc.execute(owner, ask(question));
  const [row] = await f.audit.query(owner, { limit: 1 });
  expect(row).toMatchObject({
    botId: "run-audit",
    action: "audit.ask",
    initiator: { kind: "person" },
  });
  expect(JSON.stringify(row)).not.toContain("failed yesterday");
});

test("filters that do not fit are retried once, then refused and recorded as failed", async () => {
  const f = await fixture([
    '{"answerable":"yes","filters":{"bot":"b9"}}',
    '{"answerable":"yes","filters":{"since":"last week"}}',
  ]);
  await expect(f.rpc.execute(owner, ask(question))).rejects.toMatchObject({
    code: "SONG_RUN_AUDIT_UNAVAILABLE",
  });
  expect(f.complete).toHaveBeenCalledTimes(2);
  expect(JSON.parse(f.complete.mock.calls[1]![0].user).previousReplyProblem).toContain("refs");
  const [row] = await f.audit.query(owner, { limit: 1 });
  expect(row).toMatchObject({ phase: "failed", action: "audit.ask" });
});

test("a second reply that fits is used", async () => {
  const f = await fixture([
    "I think the research Bot failed.",
    '{"answerable":"partly","unanswered":"The log cannot search by app.","filters":{"phase":"failed"}}',
  ]);
  await expect(f.rpc.execute(owner, ask(question))).resolves.toMatchObject({
    answerable: "partly",
    unanswered: "The log cannot search by app.",
    filters: { phase: "failed" },
  });
});

test("a question the log cannot answer selects nothing", async () => {
  const f = await fixture([
    '{"answerable":"no","unanswered":"The log has no costs.","filters":{"phase":"failed"}}',
  ]);
  await expect(f.rpc.execute(owner, ask(question))).resolves.toEqual({
    type: "answer",
    answerable: "no",
    unanswered: "The log has no costs.",
    filters: {},
    botName: null,
  });
});

test("a model the host did not offer is refused before anything is sent or recorded", async () => {
  const f = await fixture([]);
  await expect(f.rpc.execute(owner, ask({ ...question, model: "model-b" }))).rejects.toMatchObject({
    code: "SONG_RUN_AUDIT_UNAVAILABLE",
  });
  expect(f.complete).not.toHaveBeenCalled();
  await expect(f.audit.query(owner, {})).resolves.toHaveLength(1);
});

test("only the owner can list models or ask, and losing authority discards the answer", async () => {
  const f = await fixture(['{"answerable":"yes","filters":{}}']);
  const viewer = { ownerAllowed: () => false };
  await expect(f.rpc.execute(viewer, { action: "ask_models" })).rejects.toMatchObject({
    code: "SONG_RUN_AUDIT_DENIED",
  });
  await expect(f.rpc.execute(viewer, ask(question))).rejects.toMatchObject({
    code: "SONG_RUN_AUDIT_DENIED",
  });
  expect(f.complete).not.toHaveBeenCalled();

  let allowed = true;
  const revoked = await fixture([], {
    model: {
      complete: async () => {
        allowed = false;
        return '{"answerable":"yes","filters":{}}';
      },
    },
  });
  await expect(
    revoked.rpc.execute({ ownerAllowed: () => allowed }, ask(question)),
  ).rejects.toMatchObject({ code: "SONG_RUN_AUDIT_DENIED" });
});

test("one question at a time, and a provider failure frees the next one", async () => {
  let fail: (error: Error) => void = () => undefined;
  const complete = vi
    .fn<BotsRunAuditAskPorts["model"]["complete"]>()
    .mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          fail = reject;
        }),
    )
    .mockResolvedValue('{"answerable":"yes","filters":{}}');
  const f = await fixture([], { model: { complete } });
  const first = f.rpc.execute(owner, ask(question));
  await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(1));
  await expect(f.rpc.execute(owner, ask(question))).rejects.toMatchObject({
    code: "SONG_RUN_AUDIT_UNAVAILABLE",
  });
  fail(new Error("provider down"));
  await expect(first).rejects.toMatchObject({ code: "SONG_RUN_AUDIT_UNAVAILABLE" });
  await expect(f.rpc.execute(owner, ask(question))).resolves.toMatchObject({ type: "answer" });
});

test("a host with no asking owner answers unavailable", async () => {
  const f = await fixture([]);
  const bare = createBotsRunAuditRpc(f.audit);
  await expect(bare.execute(owner, { action: "ask_models" })).rejects.toMatchObject({
    code: "SONG_RUN_AUDIT_UNAVAILABLE",
  });
});
