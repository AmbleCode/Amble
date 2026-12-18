import express from "express";
import { createServer } from "node:http";
import { createHmac } from "node:crypto";
import type { AddressInfo } from "node:net";
import { afterEach, expect, it, vi } from "vitest";
import type { StoredSchedule } from "@getpaseo/protocol/schedule/types";
import { ScheduleWebhookService, scheduleWebhookReviewHash } from "./service.js";
import { createScheduleWebhookIngress } from "./routes.js";
import type { WebhookState } from "./contracts.js";

const SECRET = "vendor-secret-for-tests";
const servers: ReturnType<typeof createServer>[] = [];
afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.closeAllConnections();
          server.close(() => resolve());
        }),
    ),
  );
});
const sign = (body: string) => `sha256=${createHmac("sha256", SECRET).update(body).digest("hex")}`;

async function setup(
  filters: object = {},
  senders: { users?: string[]; associations?: string[] } | null = { users: ["*"] },
) {
  let state: WebhookState = { version: 1, bindings: [], receipts: [] };
  const schedule: StoredSchedule = {
    id: "task-1",
    name: null,
    prompt: "Check project",
    target: { type: "agent", agentId: "00000000-0000-4000-8000-000000000001" },
    cadence: { type: "every", everyMs: 60_000 },
    status: "active",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    nextRunAt: null,
    lastRunAt: null,
    pausedAt: null,
    expiresAt: null,
    maxRuns: null,
    runs: [],
  };
  const run = vi.fn(async (_id: string, _authorize: unknown, _context?: string) => {});
  const service = new ScheduleWebhookService({
    load: () => structuredClone(state),
    save: (next) => {
      state = structuredClone(next);
    },
    inspect: async () => schedule,
    run,
  });
  const created = await service.create(
    schedule.id,
    scheduleWebhookReviewHash(schedule),
    new Date(Date.now() + 60_000).toISOString(),
    {
      provider: "github",
      secret: SECRET,
      events: ["pull_request.opened"],
      filters,
      ...(senders ? { senders } : {}),
    },
  );
  // A binding stored before senders existed is already enabled, and enabling one now is refused.
  if (senders && senders.users?.length !== 0)
    await service.enable(created.id, true, created.reviewHash);
  else state.bindings[0]!.enabled = true;
  const app = express();
  app.use(
    "/hooks/receive",
    createScheduleWebhookIngress(() => service),
  );
  const server = createServer(app);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hooks/receive/${created.id}`;
  return { created, service, run, url, state: () => state };
}
const body = JSON.stringify({
  action: "opened",
  repository: { full_name: "acme/app" },
  pull_request: {
    number: 7,
    title: "Add thing",
    user: { login: "Octo" },
    author_association: "NONE",
  },
  sender: { login: "Octo" },
});
const post = (url: string, headers: Record<string, string>, payload = body) =>
  fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: payload,
  });
const signed = (extra: Record<string, string> = {}) => ({
  "x-hub-signature-256": sign(body),
  "x-github-event": "pull_request",
  "x-github-delivery": "d-1",
  ...extra,
});

it("create never returns the vendor secret and stores it privately", async () => {
  const f = await setup();
  expect(JSON.stringify(f.created)).not.toContain(SECRET);
  expect(JSON.stringify(f.service.list())).not.toContain(SECRET);
  expect(JSON.stringify(f.service.inspect(f.created.id))).not.toContain(SECRET);
});
it("runs the task once with a redacted summary and dedups a replayed delivery", async () => {
  const f = await setup({ repo: "acme/app" });
  const first = await post(f.url, signed());
  expect(first.status).toBe(202);
  expect(await first.json()).toMatchObject({ state: "accepted", duplicate: false });
  await f.service.drain();
  expect(f.run).toHaveBeenCalledTimes(1);
  expect(f.run.mock.calls[0]![2]).toContain("title: Add thing");
  expect(f.run.mock.calls[0]![2]).toContain("untrusted data");
  const replay = await post(f.url, signed());
  expect(await replay.json()).toMatchObject({ duplicate: true });
  await f.service.drain();
  expect(f.run).toHaveBeenCalledTimes(1);
});
it("rejects missing and wrong signatures with codes and no side effects", async () => {
  const f = await setup();
  const missing = await post(f.url, { "x-github-event": "pull_request" });
  expect(missing.status).toBe(401);
  expect(await missing.json()).toEqual({ code: "SCHEDULE_WEBHOOK_VENDOR_SIGNATURE_MISSING" });
  const wrong = await post(f.url, signed({ "x-hub-signature-256": "sha256=" + "0".repeat(64) }));
  expect(wrong.status).toBe(401);
  expect(await wrong.json()).toEqual({ code: "SCHEDULE_WEBHOOK_VENDOR_SIGNATURE_INVALID" });
  const tampered = await post(f.url, signed(), body.replace("Add thing", "Add other"));
  expect(tampered.status).toBe(401);
  expect(f.run).not.toHaveBeenCalled();
  expect(f.state().receipts).toEqual([]);
});
it("refuses an oversized body with 413 and a code", async () => {
  const f = await setup();
  const response = await post(f.url, signed(), "x".repeat(1_100_000));
  expect(response.status).toBe(413);
  expect(f.run).not.toHaveBeenCalled();
});
it("ignores authentic deliveries that do not match event or filters", async () => {
  const f = await setup({ repo: "acme/other" });
  const response = await post(f.url, signed());
  expect(response.status).toBe(202);
  expect(await response.json()).toMatchObject({ state: "ignored" });
  const other = JSON.stringify({ action: "closed", pull_request: { number: 1 } });
  const closed = await post(
    f.url,
    { ...signed(), "x-hub-signature-256": sign(other), "x-github-delivery": "d-2" },
    other,
  );
  expect(await closed.json()).toMatchObject({ state: "ignored" });
  await f.service.drain();
  expect(f.run).not.toHaveBeenCalled();
  expect(f.state().receipts).toEqual([]);
});
it("a vendor binding refuses bearer and Standard Webhooks callers", async () => {
  const f = await setup();
  const response = await post(f.url, { authorization: "Bearer lyre_wh_x".padEnd(60, "x") });
  expect(response.status).toBe(401);
  expect(f.run).not.toHaveBeenCalled();
});
it("rejects invalid vendor configuration at creation", async () => {
  const f = await setup();
  await expect(
    f.service.create("task-1", "0".repeat(64), new Date().toISOString(), {
      provider: "github",
      secret: "x",
      events: [],
      filters: {},
    }),
  ).rejects.toMatchObject({ code: "SCHEDULE_WEBHOOK_VENDOR_CONFIG_INVALID" });
});
it("refuses a matching delivery while nobody has been chosen, and records nothing", async () => {
  for (const senders of [null, { users: [] }]) {
    const f = await setup({}, senders);
    const response = await post(f.url, signed());
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ code: "SCHEDULE_WEBHOOK_REVIEW_REQUIRED" });
    await f.service.drain();
    expect(f.run).not.toHaveBeenCalled();
    expect(f.state().receipts).toEqual([]);
    await expect(f.service.enable(f.created.id, true, f.created.reviewHash)).rejects.toMatchObject({
      code: "SCHEDULE_WEBHOOK_REVIEW_REQUIRED",
    });
  }
});
it("ignores a sender who is not on the list and runs for one who is", async () => {
  const stranger = await setup({}, { users: ["someone-else"] });
  expect(await (await post(stranger.url, signed())).json()).toMatchObject({ state: "ignored" });
  const outsider = await setup({}, { associations: ["OWNER", "MEMBER"] });
  expect(await (await post(outsider.url, signed())).json()).toMatchObject({ state: "ignored" });
  expect(outsider.state().receipts).toEqual([]);
  // GitHub logins ignore case.
  const named = await setup({}, { users: ["octo"] });
  expect(await (await post(named.url, signed())).json()).toMatchObject({ state: "accepted" });
  await named.service.drain();
  expect(named.run).toHaveBeenCalledTimes(1);
  expect(stranger.run).not.toHaveBeenCalled();
});
