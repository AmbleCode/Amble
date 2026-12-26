import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { Webhook } from "standardwebhooks";
import type { EventTriggersRequest } from "@getpaseo/protocol/event-triggers";
import { createChordsScheduleGuard } from "../../agent-session/bots/schedule-guard/index.js";
import { ScheduleService } from "../../../server/schedule/service.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { ScheduleWebhookService, createScheduleWebhookStore } from "../schedule-webhooks/index.js";
import { createEventTriggerService, EVENT_TRIGGER_PARKED_EVERY_MS } from "./service.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const BOT = "00000000-0000-0000-0000-0000000000b1";
const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});

async function setup() {
  const root = await createTempDir("amble-event-triggers-", { cleanup: "manual" });
  roots.push(root);
  const unused = async (): Promise<never> => {
    throw new Error("Provider execution is forbidden in this fixture");
  };
  const runner = vi.fn(async () => ({ agentId: BOT, output: "done" }));
  const auditKinds: string[] = [];
  const schedules = new ScheduleService({
    paseoHome: root,
    logger: createTestLogger(),
    agentManager: {
      hasInFlightRun: () => false,
      getAgent: () => undefined,
      setDaemonBackgroundWork: () => {},
      removeDaemonBackgroundWork: () => {},
    } as never,
    agentStorage: { get: async () => ({ provider: "claude" }) } as never,
    createAgent: unused,
    createDirectoryWorkspace: unused,
    createPaseoWorktreeWorkspace: unused,
    archiveWorkspace: unused,
    runner,
  });
  // The real guard, with an audit port that records every start row it is asked to write.
  schedules.setChordsGuard(
    createChordsScheduleGuard({
      audit: {
        startRun: async (binding: { initiator: { kind: string } }) => {
          auditKinds.push(binding.initiator.kind);
          return `audit-${auditKinds.length}`;
        },
        failRun: async () => {},
      } as never,
      isChordsAgent: async () => true,
      store: {
        streaks: { load: async () => ({}), save: async () => {} },
        heartbeat: { load: async () => null, save: async () => {} },
      },
      notify: async () => {},
    }),
  );
  const hooksFile = join(root, "hooks.json");
  const webhooks = new ScheduleWebhookService({
    ...createScheduleWebhookStore(hooksFile),
    inspect: (id) => schedules.inspect(id),
    run: (id, authorize, eventContext) => schedules.runOnce(id, authorize, "webhook", eventContext),
  });
  const logged: string[] = [];
  const service = createEventTriggerService({
    webhooks,
    schedules,
    logAction: (action) => logged.push(action),
  });
  const owner = (request: EventTriggersRequest) => service.execute("owner", request);
  return { root, hooksFile, schedules, webhooks, service, owner, runner, auditKinds, logged };
}
const webhookCreate = {
  action: "create",
  agentId: BOT,
  name: "Deploy finished",
  instruction: "Check the deploy and tell me if it failed.",
  mode: "ask",
  source: { kind: "webhook" },
  expiresInDays: 7,
} as const;
const vendorSecret = "vendor-secret-0123456789";
const vendorCreate = {
  ...webhookCreate,
  name: "PR opened",
  source: {
    kind: "vendor",
    provider: "github",
    secret: vendorSecret,
    events: ["pull_request.opened"],
    filters: { repo: "acme/app" },
    senders: { users: ["*"] },
  },
} as const;

it("creates a parked task and a paused binding, and shows the credentials exactly once", async () => {
  const f = await setup();
  const created = await f.owner(webhookCreate);
  expect(created.issued?.token).toMatch(/^lyre_wh_/u);
  expect(created.issued?.signingSecret).toMatch(/^whsec_/u);
  expect(created.issued?.path).toMatch(/^\/api\/schedule-webhooks\/receive\/[0-9a-f-]{36}$/u);
  const trigger = created.triggers[0]!;
  expect(trigger).toMatchObject({
    name: "Deploy finished",
    instruction: "Check the deploy and tell me if it failed.",
    mode: "ask",
    state: "paused",
    deliveries: 0,
    last: null,
    source: { kind: "webhook" },
  });
  // The backing task never fires by itself and never ran at creation.
  const [task] = await f.schedules.list();
  expect(task).toMatchObject({
    target: { type: "agent", agentId: BOT },
    cadence: { type: "every", everyMs: EVENT_TRIGGER_PARKED_EVERY_MS },
    runs: [],
  });
  expect(Date.parse(task!.nextRunAt!)).toBeGreaterThan(Date.now() + 9 * 365 * 86_400_000);
  // Nothing returned afterwards carries a credential or the delivery address.
  const secrets = [
    created.issued!.token!,
    created.issued!.signingSecret!,
    created.issued!.path.split("/").pop()!,
  ];
  for (const later of [await f.owner({ action: "list" }), await f.owner({ action: "list" })]) {
    const text = JSON.stringify(later);
    for (const secret of secrets) expect(text).not.toContain(secret);
    expect(later.issued).toBeUndefined();
  }
});

it("a delivery wakes the Bot once, writes a run-audit start row and keeps its signature rules", async () => {
  const f = await setup();
  const created = await f.owner(webhookCreate);
  const id = created.issued!.path.split("/").pop()!;
  const scheduleId = created.triggers[0]!.id;
  // Paused: refused.
  expect(() => f.webhooks.authenticate(id, `Bearer ${created.issued!.token}`)).toThrow("REVOKED");
  const enabled = await f.owner({ action: "set_enabled", id: scheduleId, enabled: true });
  expect(enabled.triggers[0]!.state).toBe("on");
  // A forged signature is refused, as before.
  const body = JSON.stringify({ hello: "world" });
  expect(() =>
    f.webhooks.verifySigned(id, Buffer.from(body), {
      "webhook-id": "m1",
      "webhook-timestamp": String(Math.floor(Date.now() / 1000)),
      "webhook-signature": "v1,AAAA",
    }),
  ).toThrow();
  const timestamp = new Date();
  const signature = new Webhook(created.issued!.signingSecret!).sign("m1", timestamp, body);
  const verified = f.webhooks.verifySigned(id, Buffer.from(body), {
    "webhook-id": "m1",
    "webhook-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
    "webhook-signature": signature,
  });
  await f.webhooks.accept(id, verified.tokenHash, "m1", verified.payload);
  await f.webhooks.drain();
  expect(f.runner).toHaveBeenCalledOnce();
  expect(f.auditKinds).toEqual(["webhook"]);
  // A repeat of the same delivery does not run twice.
  await f.webhooks.accept(id, verified.tokenHash, "m1", verified.payload);
  await f.webhooks.drain();
  expect(f.runner).toHaveBeenCalledOnce();
  const listed = await f.owner({ action: "list" });
  expect(listed.triggers[0]).toMatchObject({ deliveries: 1, last: { state: "settled" } });
  // The run came from the saved task: no payload text reached the prompt of a generic webhook.
  const [ran] = f.runner.mock.calls[0] as unknown as [{ prompt: string; target: object }];
  expect(ran.prompt).not.toContain("world");
  expect(ran.target).toEqual({ type: "agent", agentId: BOT });
});

it("a vendor trigger keeps its secret on the host, verifies the vendor signature and filters", async () => {
  const f = await setup();
  const created = await f.owner(vendorCreate);
  expect(created.issued?.token).toBeUndefined();
  expect(created.issued?.signingSecret).toBeUndefined();
  const id = created.issued!.path.split("/").pop()!;
  const scheduleId = created.triggers[0]!.id;
  expect(created.triggers[0]!.source).toEqual({
    kind: "vendor",
    provider: "github",
    events: ["pull_request.opened"],
    filters: { repo: "acme/app" },
    senders: { users: ["*"] },
    hasSecret: true,
  });
  await f.owner({ action: "set_enabled", id: scheduleId, enabled: true });
  const body = Buffer.from(
    JSON.stringify({
      action: "opened",
      repository: { full_name: "acme/app" },
      pull_request: { number: 7, title: "Fix", head: { ref: "fix" } },
      sender: { login: "dev" },
    }),
  );
  const headers = (secret: string) => ({
    "x-hub-signature-256": `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`,
    "x-github-event": "pull_request",
    "x-github-delivery": "d1",
  });
  await expect(f.webhooks.acceptVendor(id, body, headers("not-the-secret"))).rejects.toMatchObject({
    code: "SCHEDULE_WEBHOOK_VENDOR_SIGNATURE_INVALID",
  });
  expect(f.runner).not.toHaveBeenCalled();
  await f.webhooks.acceptVendor(id, body, headers(vendorSecret));
  await f.webhooks.drain();
  expect(f.runner).toHaveBeenCalledOnce();
  expect(f.auditKinds).toEqual(["webhook"]);
  // The secret is in no answer and no log line.
  const everything = JSON.stringify([created, await f.owner({ action: "list" }), f.logged]);
  expect(everything).not.toContain(vendorSecret);
  // set_secret replaces it, pauses the trigger and answers without it.
  const replaced = await f.owner({
    action: "set_secret",
    id: scheduleId,
    secret: "second-secret-9876",
  });
  expect(JSON.stringify(replaced)).not.toContain("second-secret-9876");
  expect(replaced.triggers[0]!.state).toBe("paused");
});

it("edits re-pin the review, change filters, and an outside edit needs the Owner's review", async () => {
  const f = await setup();
  const created = await f.owner(vendorCreate);
  const scheduleId = created.triggers[0]!.id;
  await f.owner({ action: "set_enabled", id: scheduleId, enabled: true });
  const edited = await f.owner({
    action: "update",
    id: scheduleId,
    name: "PR opened or edited",
    instruction: "Summarize the pull request.",
    events: ["pull_request.opened", "pull_request.edited"],
    filters: { repo: "acme/app", label: "ready" },
    expiresInDays: 14,
  });
  expect(edited.triggers[0]).toMatchObject({
    name: "PR opened or edited",
    instruction: "Summarize the pull request.",
    state: "on",
    source: { events: ["pull_request.opened", "pull_request.edited"] },
  });
  expect(Date.parse(edited.triggers[0]!.expiresAt)).toBeGreaterThan(Date.now() + 13 * 86_400_000);
  // Someone edits the task outside this editor: the trigger refuses until the Owner reviews it.
  await f.schedules.update({ id: scheduleId, prompt: "Something else entirely" });
  const outside = await f.owner({ action: "list" });
  expect(outside.triggers[0]).toMatchObject({
    state: "review",
    instruction: "Something else entirely",
  });
  await expect(f.owner({ action: "set_enabled", id: scheduleId, enabled: true })).rejects.toThrow(
    "EVENT_TRIGGER_REVIEW_REQUIRED",
  );
  const reviewed = await f.owner({ action: "update", id: scheduleId });
  expect(reviewed.triggers[0]!.state).toBe("on");
  // Filters mean nothing on a generic webhook.
  const generic = await f.owner(webhookCreate);
  await expect(
    f.owner({
      action: "update",
      id: generic.triggers.find((t) => t.name === "Deploy finished")!.id,
      events: ["issues.opened"],
    }),
  ).rejects.toThrow("EVENT_TRIGGER_INVALID");
});

it("pause, resume, rotate and delete; an expired trigger cannot be turned on until renewed", async () => {
  const f = await setup();
  const created = await f.owner(webhookCreate);
  const id = created.triggers[0]!.id;
  const oldToken = created.issued!.token;
  await f.owner({ action: "set_enabled", id, enabled: true });
  const paused = await f.owner({ action: "set_enabled", id, enabled: false });
  expect(paused.triggers[0]!.state).toBe("paused");
  await f.owner({ action: "set_enabled", id, enabled: true });
  const rotated = await f.owner({ action: "rotate", id });
  expect(rotated.issued!.token).not.toBe(oldToken);
  expect(rotated.triggers[0]!.state).toBe("paused");
  expect(JSON.stringify(await f.owner({ action: "list" }))).not.toContain(rotated.issued!.token!);
  // Expiry: move the clock past it.
  const later = createEventTriggerService({
    webhooks: f.webhooks,
    schedules: f.schedules,
    now: () => Date.now() + 8 * 86_400_000,
  });
  expect((await later.execute("owner", { action: "list" })).triggers[0]!.state).toBe("expired");
  await expect(
    later.execute("owner", { action: "set_enabled", id, enabled: true }),
  ).rejects.toThrow("EVENT_TRIGGER_EXPIRED");
  const removed = await f.owner({ action: "delete", id });
  expect(removed.triggers).toEqual([]);
  expect(await f.schedules.list()).toEqual([]);
  expect(f.webhooks.list()).toEqual([]);
  await expect(f.owner({ action: "delete", id })).rejects.toThrow("EVENT_TRIGGER_NOT_FOUND");
});

it("refuses every actor but the Owner before touching anything, and bad input", async () => {
  const f = await setup();
  for (const actor of ["viewer", "agent", "webhook", undefined] as const) {
    await expect(f.service.execute(actor as never, webhookCreate)).rejects.toThrow(
      "EVENT_TRIGGER_DENIED",
    );
  }
  expect(await f.schedules.list()).toEqual([]);
  expect(f.webhooks.list()).toEqual([]);
  await expect(f.owner({ ...webhookCreate, expiresInDays: 90 } as never)).rejects.toThrow(
    "EVENT_TRIGGER_INVALID",
  );
  await expect(f.owner({ ...webhookCreate, mode: undefined } as never)).rejects.toThrow(
    "EVENT_TRIGGER_INVALID",
  );
  await expect(f.owner({ ...webhookCreate, surprise: 1 } as never)).rejects.toThrow(
    "EVENT_TRIGGER_INVALID",
  );
  expect(f.logged).toEqual([]);
});

it("a failed binding leaves no task behind, and only this editor's own tasks are listed", async () => {
  const f = await setup();
  vi.spyOn(f.webhooks, "create").mockRejectedValueOnce(
    Object.assign(new Error("x"), { code: "SCHEDULE_WEBHOOK_CAPACITY" }),
  );
  await expect(f.owner(webhookCreate)).rejects.toThrow("EVENT_TRIGGER_LIMIT");
  expect(await f.schedules.list()).toEqual([]);
  // A saved task with a webhook made some other way is not shown or editable here.
  const other = await f.schedules.create({
    name: "Nightly",
    prompt: "Run tests",
    cadence: { type: "every", everyMs: 3_600_000 },
    target: { type: "agent", agentId: BOT },
    runOnCreate: false,
  });
  const review = await f.webhooks.review(other.id);
  await f.webhooks.create(other.id, review.reviewHash, new Date(Date.now() + 60_000).toISOString());
  expect((await f.owner({ action: "list" })).triggers).toEqual([]);
  await expect(f.owner({ action: "delete", id: other.id })).rejects.toThrow(
    "EVENT_TRIGGER_NOT_FOUND",
  );
});

it("an unattended trigger has no path to approve: no approval or mode port, mode is the Owner's choice", async () => {
  const f = await setup();
  const act = await f.owner({ ...webhookCreate, name: "Act", mode: "act" });
  const ask = await f.owner({ ...webhookCreate, name: "Look" });
  const tasks = await f.schedules.list();
  for (const task of tasks) {
    // Nothing here sets a permission mode, a ceiling or an auto-approval for the run.
    expect(task.target).toEqual({ type: "agent", agentId: BOT });
  }
  expect(act.triggers.find((t) => t.name === "Act")!.mode).toBe("act");
  expect(ask.triggers.find((t) => t.name === "Look")!.mode).toBe("ask");
  expect(tasks.find((t) => t.name === "Event trigger: Act")!.taskMode).toBeUndefined();
  expect(tasks.find((t) => t.name === "Event trigger: Look")!.taskMode).toBe("ask");
  // The source states the boundary: the service is given only webhook and schedule ports.
  const source = await readFile(new URL("./service.ts", import.meta.url), "utf8");
  expect(source).not.toMatch(/permission|approve|respond|modeId|modeCeiling|setMode/iu);
});

it("a vendor trigger nobody was chosen for waits in review until the Owner chooses", async () => {
  const f = await setup();
  // What an app without the sender list sends, and what an earlier version stored.
  const { senders: _senders, ...source } = vendorCreate.source;
  const created = await f.owner({ ...vendorCreate, source });
  const scheduleId = created.triggers[0]!.id;
  expect(created.triggers[0]!.state).toBe("review");
  await expect(f.owner({ action: "set_enabled", id: scheduleId, enabled: true })).rejects.toThrow(
    "EVENT_TRIGGER_REVIEW_REQUIRED",
  );
  // "Review and keep" alone chooses nobody.
  const kept = await f.owner({ action: "update", id: scheduleId });
  expect(kept.triggers[0]!.state).toBe("review");
  await expect(
    f.owner({ action: "update", id: scheduleId, senders: { users: [] } }),
  ).resolves.toMatchObject({ triggers: [{ state: "review" }] });
  const chosen = await f.owner({
    action: "update",
    id: scheduleId,
    senders: { associations: ["OWNER", "MEMBER", "COLLABORATOR"] },
  });
  expect(chosen.triggers[0]).toMatchObject({
    state: "paused",
    source: { senders: { associations: ["OWNER", "MEMBER", "COLLABORATOR"] } },
  });
  const on = await f.owner({ action: "set_enabled", id: scheduleId, enabled: true });
  expect(on.triggers[0]!.state).toBe("on");
  // A push names no author, so members could never be admitted for it.
  await expect(f.owner({ action: "update", id: scheduleId, events: ["push"] })).rejects.toThrow(
    "EVENT_TRIGGER_INVALID",
  );
});
