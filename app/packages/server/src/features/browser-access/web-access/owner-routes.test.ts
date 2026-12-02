import http from "node:http";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import express from "express";
import { expect, test, vi } from "vitest";
import { requirePreviewLocalOwner } from "../../mobile-viewer/client-preview/index.js";
import { createWebAccessRoutes } from "./owner-routes.js";
import { WebAccessService } from "./service.js";

interface Harness {
  request: (body: unknown) => Promise<{ status: number; body: string }>;
  close: () => Promise<void>;
  parsed: { count: number };
  saveEnabled: ReturnType<typeof vi.fn>;
  setRelayEnabled: ReturnType<typeof vi.fn>;
  enableRelay: ReturnType<typeof vi.fn>;
}

async function startHarness(tcp: boolean, relayConfigured = true): Promise<Harness> {
  let enabled = true;
  const saveEnabled = vi.fn((value: boolean) => {
    enabled = value;
  });
  const setRelayEnabled = vi.fn();
  const enableRelay = vi.fn(() => {
    relayConfigured = true;
  });
  const service = new WebAccessService({
    readEnabled: () => enabled,
    readRelayConfigEnabled: () => relayConfigured,
    enableRelay,
    setRelayEnabled,
    saveEnabled,
  });
  const parsed = { count: 0 };
  const app = express();
  app.use("/api/web-access", requirePreviewLocalOwner);
  app.use(
    express.json({
      verify: () => {
        parsed.count++;
      },
    }),
  );
  app.use("/api/web-access", createWebAccessRoutes({ service }));
  const server = http.createServer(app);
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\amble-wa-${randomUUID()}`
      : path.join(os.tmpdir(), `amble-wa-${randomUUID()}.sock`);
  await new Promise<void>((resolve) =>
    tcp ? server.listen(0, "127.0.0.1", resolve) : server.listen(socketPath, resolve),
  );
  const connection = tcp
    ? { host: "127.0.0.1", port: (server.address() as import("node:net").AddressInfo).port }
    : { socketPath };
  return {
    parsed,
    saveEnabled,
    setRelayEnabled,
    enableRelay,
    request: (body) =>
      new Promise((resolve, reject) => {
        const request = http.request(
          {
            ...connection,
            path: "/api/web-access",
            method: "POST",
            agent: false,
            headers: { "content-type": "application/json" },
          },
          (response) => {
            let data = "";
            response.on("data", (chunk) => {
              data += chunk;
            });
            response.on("end", () => resolve({ status: response.statusCode!, body: data }));
          },
        );
        request.on("error", reject);
        request.end(JSON.stringify(body));
      }),
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test("web-access setter is host-local only and parsed only on local IPC", async () => {
  for (const tcp of [false, true]) {
    const harness = await startHarness(tcp);
    try {
      const response = await harness.request({ enabled: false });
      if (tcp) {
        expect(response.status).toBe(403);
        expect(JSON.parse(response.body)).toEqual({ code: "PREVIEW_LOCAL_OWNER_REQUIRED" });
        expect(harness.parsed.count).toBe(0);
        expect(harness.saveEnabled).not.toHaveBeenCalled();
        expect(harness.setRelayEnabled).not.toHaveBeenCalled();
      } else {
        expect(response.status).toBe(200);
        expect(JSON.parse(response.body)).toEqual({ enabled: false, relayConfigured: true });
        expect(harness.parsed.count).toBe(1);
        expect(harness.saveEnabled).toHaveBeenCalledWith(false);
        expect(harness.setRelayEnabled).toHaveBeenCalledWith(false);
      }
    } finally {
      await harness.close();
    }
  }
});

test("local enable configures the relay, while TCP enable is denied before parsing or writes", async () => {
  for (const tcp of [false, true]) {
    const harness = await startHarness(tcp, false);
    try {
      const response = await harness.request({ enabled: true });
      if (tcp) {
        expect(response.status).toBe(403);
        expect(harness.parsed.count).toBe(0);
        expect(harness.enableRelay).not.toHaveBeenCalled();
        expect(harness.saveEnabled).not.toHaveBeenCalled();
      } else {
        expect(response.status).toBe(200);
        expect(JSON.parse(response.body)).toEqual({ enabled: true, relayConfigured: true });
        expect(harness.enableRelay).toHaveBeenCalledOnce();
        expect(harness.setRelayEnabled).toHaveBeenCalledWith(true);
      }
    } finally {
      await harness.close();
    }
  }
});

test("relay override failure returns a bounded diagnostic without saving or leaking its error", async () => {
  const harness = await startHarness(false, false);
  harness.enableRelay.mockImplementation(() => {
    throw new Error("private config path");
  });
  try {
    const response = await harness.request({ enabled: true });
    expect(response.status).toBe(409);
    expect(JSON.parse(response.body)).toEqual({ code: "WEB_ACCESS_UNAVAILABLE" });
    expect(harness.saveEnabled).not.toHaveBeenCalled();
    expect(harness.setRelayEnabled).not.toHaveBeenCalled();
  } finally {
    await harness.close();
  }
});

test("web-access setter rejects a non-strict body on local IPC", async () => {
  const harness = await startHarness(false);
  try {
    const response = await harness.request({ enabled: "yes" });
    expect(response.status).toBe(400);
    expect(JSON.parse(response.body)).toEqual({ code: "WEB_ACCESS_REQUEST_INVALID" });
    expect(harness.parsed.count).toBe(1);
    expect(harness.saveEnabled).not.toHaveBeenCalled();
  } finally {
    await harness.close();
  }
});
