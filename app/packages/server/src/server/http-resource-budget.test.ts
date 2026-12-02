import { EventEmitter } from "node:events";
import type { Request, Response } from "express";
import { expect, test, vi } from "vitest";
import { HttpResourceBudget, HTTP_RESOURCE_LIMITS } from "./http-resource-budget.js";

function exchange(address: string | undefined = "127.0.0.1") {
  const request = Object.assign(new EventEmitter(), {
    socket: { remoteAddress: address },
    aborted: false,
    headers: { "x-forwarded-for": "198.51.100.1" },
  });
  const response = Object.assign(new EventEmitter(), {
    destroyed: false,
    writableEnded: false,
    status: vi.fn(),
    setHeader: vi.fn(),
    json: vi.fn(),
  });
  response.status.mockReturnValue(response);
  response.json.mockImplementation(() => {
    response.writableEnded = true;
    response.emit("finish");
    return response;
  });
  return {
    request,
    response,
    req: request as unknown as Request,
    res: response as unknown as Response,
  };
}

test("auth disconnects cannot release running checks, and completion releases exactly once", () => {
  const budget = new HttpResourceBudget();
  const held = Array.from({ length: HTTP_RESOURCE_LIMITS.authenticationConcurrent }, () => {
    const item = exchange();
    return { ...item, release: budget.acquireAuthentication(item.req, item.res)! };
  });
  held[0]!.request.emit("aborted");
  held[0]!.response.emit("close");
  const denied = exchange();
  expect(budget.acquireAuthentication(denied.req, denied.res)).toBeNull();
  expect(denied.response.status).toHaveBeenCalledWith(429);
  expect(denied.response.json).toHaveBeenCalledWith({ error: "Too many requests" });
  held[0]!.release();
  held[0]!.release();
  const next = exchange();
  expect(budget.acquireAuthentication(next.req, next.res)).toBeTypeOf("function");
  const stillFull = exchange();
  expect(budget.acquireAuthentication(stillFull.req, stillFull.res)).toBeNull();
});

test("socket variants share the finite host window, ignore forwarded identities and reset lazily", () => {
  let now = 0;
  const budget = new HttpResourceBudget(() => now);
  for (let i = 0; i < HTTP_RESOURCE_LIMITS.authenticationStarts; i++) {
    const item = exchange(["127.0.0.1", "::1", "::ffff:127.0.0.2"][i % 3]);
    item.request.headers["x-forwarded-for"] = `198.51.100.${i}`;
    budget.acquireAuthentication(item.req, item.res)!();
  }
  const denied = exchange();
  expect(budget.acquireAuthentication(denied.req, denied.res)).toBeNull();
  expect(denied.response.setHeader).toHaveBeenCalledWith("Retry-After", "10");
  now = HTTP_RESOURCE_LIMITS.authenticationWindowMs;
  const restored = exchange();
  expect(budget.acquireAuthentication(restored.req, restored.res)).toBeTypeOf("function");
});

test("trusted IPC remains exempt while the loopback authentication pool is exhausted", () => {
  const budget = new HttpResourceBudget();
  for (let i = 0; i < HTTP_RESOURCE_LIMITS.authenticationConcurrent; i++) {
    const item = exchange();
    budget.acquireAuthentication(item.req, item.res);
  }
  const ipc = exchange();
  ipc.request.socket.remoteAddress = undefined;
  expect(budget.acquireAuthentication(ipc.req, ipc.res)).toBeTypeOf("function");
  expect(ipc.response.status).not.toHaveBeenCalled();
});

test.each(["mcp", "download"] as const)(
  "%s work remains bounded after early disconnection and late setup",
  async (kind) => {
    const budget = new HttpResourceBudget();
    const held = Array.from({ length: HTTP_RESOURCE_LIMITS[`${kind}Concurrent`] }, () => {
      const item = exchange();
      return { ...item, lease: budget.acquire(kind, item.req, item.res)! };
    });
    const first = held[0]!;
    first.response.emit("close");
    await first.lease.responseClosed;
    expect(first.lease.closed).toBe(true);
    const denied = exchange();
    expect(budget.acquire(kind, denied.req, denied.res)).toBeNull();
    // Late setup must be disposed before its caller completes this reservation.
    first.lease.complete();
    first.lease.complete();
    const next = exchange();
    expect(budget.acquire(kind, next.req, next.res)).not.toBeNull();
    const stillFull = exchange();
    expect(budget.acquire(kind, stillFull.req, stillFull.res)).toBeNull();
    const other = exchange();
    expect(
      budget.acquire(kind === "mcp" ? "download" : "mcp", other.req, other.res),
    ).not.toBeNull();
  },
);

test.each(["finish", "close", "error", "aborted"])(
  "terminal event %s releases completed work and removes listeners",
  async (event) => {
    const budget = new HttpResourceBudget();
    const item = exchange();
    const lease = budget.acquire("download", item.req, item.res)!;
    lease.complete();
    expect(lease.closed).toBe(false);
    if (event === "aborted") item.request.emit(event);
    else item.response.emit(event);
    await lease.responseClosed;
    expect(lease.closed).toBe(true);
    expect(item.request.listenerCount("aborted")).toBe(0);
    for (const name of ["finish", "close", "error"])
      expect(item.response.listenerCount(name)).toBe(0);
    for (let i = 0; i < HTTP_RESOURCE_LIMITS.downloadConcurrent; i++) {
      const next = exchange();
      expect(budget.acquire("download", next.req, next.res)).not.toBeNull();
    }
  },
);

test("already abandoned requests acquire no work and perform no response write", () => {
  const budget = new HttpResourceBudget();
  const item = exchange();
  item.request.aborted = true;
  expect(budget.acquireAuthentication(item.req, item.res)).toBeNull();
  expect(budget.acquire("mcp", item.req, item.res)).toBeNull();
  expect(item.response.status).not.toHaveBeenCalled();
});
