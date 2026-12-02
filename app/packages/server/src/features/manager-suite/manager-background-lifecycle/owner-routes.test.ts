import http from "node:http";
import path from "node:path";
import os from "node:os";
import { randomUUID } from "node:crypto";
import express from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createManagerBackgroundLifecycle, createManagerLifecycleOwnerRoutes } from "./index.js";

const disposals: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const dispose of disposals.splice(0).toReversed()) await dispose();
});
const instance = { hostId: "host", pid: 1234, startedAt: "2026-10-13T12:00:00.000Z" };
const input = {
  version: 1,
  requestId: "quit",
  purpose: "desktop_quit",
  expectedInstance: instance,
};
async function server(native: boolean) {
  const shutdown = vi.fn();
  const owner = createManagerBackgroundLifecycle({
    instance: () => instance,
    hasApprovedWork: () => true,
    assertCurrent() {},
    shutdown,
  });
  const read = vi.fn(() => owner);
  const app = express();
  app.use("/api/manager-lifecycle", createManagerLifecycleOwnerRoutes(read));
  const host = http.createServer(app);
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\amble-manager-life-${randomUUID()}`
      : path.join(os.tmpdir(), `amble-manager-life-${randomUUID()}.sock`);
  await new Promise<void>((resolve, reject) => {
    host.once("error", reject);
    if (native) host.listen(socketPath, resolve);
    else host.listen(0, "127.0.0.1", resolve);
  });
  disposals.push(async () => {
    host.closeAllConnections();
    await new Promise<void>((resolve) => host.close(() => resolve()));
  });
  const address = host.address();
  const options = native
    ? { socketPath }
    : { hostname: "127.0.0.1", port: typeof address === "object" && address ? address.port : 0 };
  return {
    read,
    shutdown,
    async post(body: string) {
      return new Promise<{ status: number; body: string }>((resolve, reject) => {
        const request = http.request(
          {
            ...options,
            path: "/api/manager-lifecycle/stop-if-idle",
            method: "POST",
            headers: { "Content-Type": "application/json" },
          },
          (response) => {
            let result = "";
            response.on("data", (chunk) => {
              result += chunk;
            });
            response.on("end", () => resolve({ status: response.statusCode ?? 0, body: result }));
          },
        );
        request.once("error", reject);
        request.end(body);
      });
    },
  };
}
describe("Manager native Owner shutdown route", () => {
  it("rejects TCP before attempting to parse malformed administrative payload", async () => {
    const target = await server(false);
    expect(await target.post("{ malformed ")).toMatchObject({ status: 403 });
    expect(target.read).not.toHaveBeenCalled();
    expect(target.shutdown).not.toHaveBeenCalled();
  });
  it("retains actual native IPC work and refuses added authority fields and oversized bodies", async () => {
    const target = await server(true);
    const positive = await target.post(JSON.stringify(input));
    expect(positive.status).toBe(200);
    expect(JSON.parse(positive.body)).toMatchObject({
      kind: "retained",
      requestId: input.requestId,
      instance,
    });
    expect((await target.post(JSON.stringify({ ...input, approved: true }))).status).toBe(400);
    expect(
      (await target.post(JSON.stringify({ ...input, padding: "x".repeat(4096) }))).status,
    ).toBe(413);
    expect(target.shutdown).not.toHaveBeenCalled();
  });
});
