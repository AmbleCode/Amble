import express from "express";
import { createServer, request as httpRequest } from "node:http";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Webhook } from "standardwebhooks";
import type { AddressInfo } from "node:net";
import { afterEach, expect, it, vi } from "vitest";
import { ScheduleWebhookService, scheduleWebhookReviewHash } from "./service.js";
import { createScheduleWebhookIngress, createScheduleWebhookOwnerRoutes } from "./routes.js";
import type { WebhookState } from "./contracts.js";
import type { StoredSchedule } from "@getpaseo/protocol/schedule/types";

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
async function setup(bodyTimeoutMs?: number) {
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
  const run = vi.fn(async () => {});
  const service = new ScheduleWebhookService({
    load: () => structuredClone(state),
    save: (next) => {
      state = structuredClone(next);
    },
    inspect: async () => schedule,
    run,
  });
  const binding = await service.create(
    schedule.id,
    scheduleWebhookReviewHash(schedule),
    new Date(Date.now() + 60_000).toISOString(),
  );
  await service.enable(binding.id, true, binding.reviewHash);
  const app = express();
  app.use(
    "/hooks/receive",
    createScheduleWebhookIngress(() => service, bodyTimeoutMs),
  );
  app.use("/hooks", createScheduleWebhookOwnerRoutes(service));
  app.use(express.json());
  const server = createServer(app);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hooks`;
  return { binding, service, run, base, app, schedule, url: `${base}/receive/${binding.id}` };
}
it("rejects invalid credentials before malformed or oversized JSON is parsed", async () => {
  const f = await setup();
  for (const body of ["invalid JSON", "x".repeat(70_000)]) {
    const response = await fetch(f.url, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer bad" },
      body,
    });
    expect(response.status).toBe(401);
  }
  expect(f.run).not.toHaveBeenCalled();
});
it("accepts one authenticated delivery and rejects oversized, encoded and missing-id requests", async () => {
  const f = await setup();
  const headers = {
    "content-type": "application/json",
    authorization: `Bearer ${f.binding.token}`,
    "idempotency-key": "delivery-1",
  };
  expect((await fetch(f.url, { method: "POST", headers, body: "{}" })).status).toBe(202);
  expect((await fetch(f.url, { method: "POST", headers, body: "{}" })).status).toBe(202);
  await f.service.drain();
  expect(f.run).toHaveBeenCalledOnce();
  expect(
    (
      await fetch(f.url, {
        method: "POST",
        headers,
        body: JSON.stringify({ data: "x".repeat(70_000) }),
      })
    ).status,
  ).toBe(413);
  expect(
    (
      await fetch(f.url, {
        method: "POST",
        headers: { ...headers, "content-encoding": "gzip" },
        body: "{}",
      })
    ).status,
  ).toBe(415);
  expect(
    (
      await fetch(f.url, {
        method: "POST",
        headers: { ...headers, "idempotency-key": "" },
        body: "{}",
      })
    ).status,
  ).toBe(400);
});
it("rejects owner management over loopback TCP before malformed input can be parsed", async () => {
  const f = await setup();
  expect(
    (
      await fetch(f.base, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "bad JSON",
      })
    ).status,
  ).toBe(403);
  expect((await fetch(f.base)).status).toBe(403);
  expect((await fetch(`${f.base}/${f.binding.id}/rotate`, { method: "POST" })).status).toBe(403);
  expect(f.run).not.toHaveBeenCalled();
});

it("verifies the signed raw HTTP body and rejects tampering, stale and malformed timestamps", async () => {
  const f = await setup();
  const body = '{ "event": "created" }';
  const now = new Date();
  const signer = new Webhook(f.binding.signingSecret);
  const headers = {
    "content-type": "application/json",
    "webhook-id": "signed-http",
    "webhook-timestamp": String(Math.floor(now.getTime() / 1000)),
    "webhook-signature": signer.sign("signed-http", now, body),
  };
  expect((await fetch(f.url, { method: "POST", headers, body: body + " " })).status).toBe(401);
  const old = new Date(Date.now() - 600_000);
  expect(
    (
      await fetch(f.url, {
        method: "POST",
        body,
        headers: {
          ...headers,
          "webhook-timestamp": String(Math.floor(old.getTime() / 1000)),
          "webhook-signature": signer.sign("signed-http", old, body),
        },
      })
    ).status,
  ).toBe(401);
  expect(
    (
      await fetch(f.url, {
        method: "POST",
        body,
        headers: {
          ...headers,
          "webhook-timestamp": headers["webhook-timestamp"] + "junk",
        },
      })
    ).status,
  ).toBe(401);
  expect(f.run).not.toHaveBeenCalled();
  expect((await fetch(f.url, { method: "POST", headers, body })).status).toBe(202);
  expect((await fetch(f.url, { method: "POST", headers, body })).status).toBe(202);
  await f.service.drain();
  expect(f.run).toHaveBeenCalledOnce();
});

it("times out stalled uploads and reclaims their bounded request capacity", async () => {
  const f = await setup(300);
  const response = await new Promise<number | undefined>((resolve, reject) => {
    const request = httpRequest(
      f.url,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "content-length": "1000",
          authorization: `Bearer ${f.binding.token}`,
          "idempotency-key": "stalled",
        },
      },
      (reply) => {
        reply.resume();
        reply.on("end", () => resolve(reply.statusCode));
      },
    );
    request.on("error", reject);
    request.write("{");
  });
  expect(response).toBe(408);
  expect(f.run).not.toHaveBeenCalled();
  expect(
    (
      await fetch(f.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${f.binding.token}`,
          "idempotency-key": "after-stall",
        },
        body: "{}",
      })
    ).status,
  ).toBe(202);
});

it("uses real owner IPC for review, creation, enablement, receipts, rotation and deletion", async () => {
  const f = await setup();
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\amble-hooks-${randomUUID()}`
      : join(tmpdir(), `amble-hooks-${randomUUID()}.sock`);
  const server = createServer(f.app);
  servers.push(server);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(socketPath, resolve);
  });
  const owner = <T = unknown>(method: string, path = "", body?: unknown) =>
    new Promise<{
      status: number | undefined;
      body: T;
    }>((resolve, reject) => {
      const request = httpRequest(
        {
          socketPath,
          method,
          path: `/hooks${path}`,
          agent: false,
          headers: { "content-type": "application/json" },
        },
        (response) => {
          let text = "";
          response.setEncoding("utf8");
          response.on("data", (chunk) => {
            text += chunk;
          });
          response.on("end", () =>
            resolve({ status: response.statusCode, body: text ? JSON.parse(text) : null }),
          );
        },
      );
      request.on("error", reject);
      request.end(body === undefined ? undefined : JSON.stringify(body));
    });
  const review = await owner<Awaited<ReturnType<ScheduleWebhookService["review"]>>>(
    "GET",
    `/review/${f.schedule.id}`,
  );
  expect(review.status).toBe(200);
  const input = {
    scheduleId: f.schedule.id,
    reviewHash: review.body.reviewHash,
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  };
  expect((await owner("POST", "", { ...input, prompt: "unreviewed override" })).status).toBe(400);
  const created = await owner<Awaited<ReturnType<ScheduleWebhookService["create"]>>>(
    "POST",
    "",
    input,
  );
  expect(created.status).toBe(201);
  const binding = created.body;
  expect(binding.enabled).toBe(false);
  expect(
    (await owner("POST", `/${binding.id}/enabled`, { enabled: true, reviewHash: input.reviewHash }))
      .status,
  ).toBe(200);
  const deliver = (token: string, deliveryId: string) =>
    fetch(`${f.base}/receive/${binding.id}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
        "idempotency-key": deliveryId,
      },
      body: "{}",
    });
  expect((await deliver(binding.token, "owner-approved")).status).toBe(202);
  await f.service.drain();
  const inspection = await owner<ReturnType<ScheduleWebhookService["inspect"]>>(
    "GET",
    `/${binding.id}`,
  );
  expect(inspection.body.receipts).toMatchObject([
    { deliveryId: "owner-approved", state: "settled" },
  ]);
  for (const result of [inspection, await owner("GET")]) {
    expect(JSON.stringify(result.body)).not.toContain(binding.signingSecret);
    expect(JSON.stringify(result.body)).not.toContain(binding.token);
    expect(JSON.stringify(result.body)).not.toContain("tokenHash");
  }
  const rotation = await owner<ReturnType<ScheduleWebhookService["rotate"]>>(
    "POST",
    `/${binding.id}/rotate`,
  );
  expect(rotation.status).toBe(200);
  expect((await deliver(binding.token, "old-token")).status).toBe(401);
  expect((await deliver(rotation.body.token, "new-disabled")).status).toBe(403);
  expect(
    (await owner("POST", `/${binding.id}/enabled`, { enabled: true, reviewHash: input.reviewHash }))
      .status,
  ).toBe(200);
  expect((await deliver(rotation.body.token, "owner-approved")).status).toBe(202);
  expect(f.run).toHaveBeenCalledOnce();
  expect((await owner("DELETE", `/${binding.id}`)).status).toBe(204);
  expect((await deliver(rotation.body.token, "deleted")).status).toBe(404);
});
