import http from "node:http";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import express from "express";
import { expect, test, vi } from "vitest";
import { requirePreviewLocalOwner } from "../../mobile-viewer/client-preview/index.js";
import { BoundedLockObservation } from "./observation.js";
import { createLockedHostRoutes } from "./owner-routes.js";
import { LockedHostService } from "./service.js";

interface Harness {
  request: (body: unknown) => Promise<{ status: number; body: string }>;
  close: () => Promise<void>;
  parsed: { count: number };
  saveEnabled: ReturnType<typeof vi.fn>;
  saveDesktopEnabled: ReturnType<typeof vi.fn>;
  changed: ReturnType<typeof vi.fn>;
}

async function startHarness(tcp: boolean, desktopSupported = false): Promise<Harness> {
  let enabled = false;
  let desktopEnabled = false;
  const saveDesktopEnabled = vi.fn((value: boolean) => {
    desktopEnabled = value;
  });
  const changed = vi.fn();
  const saveEnabled = vi.fn((value: boolean) => {
    enabled = value;
  });
  const service = new LockedHostService({
    readEnabled: () => enabled,
    ...(desktopSupported ? { readDesktopEnabled: () => desktopEnabled } : {}),
    observation: new BoundedLockObservation(() => Date.now(), 60_000),
  });
  const parsed = { count: 0 };
  const app = express();
  app.use("/api/locked-host", requirePreviewLocalOwner);
  app.use(
    express.json({
      verify: () => {
        parsed.count++;
      },
    }),
  );
  app.use(
    "/api/locked-host",
    createLockedHostRoutes({ service, saveEnabled, saveDesktopEnabled, onChanged: changed }),
  );
  const server = http.createServer(app);
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\amble-locked-${randomUUID()}`
      : path.join(os.tmpdir(), `amble-locked-${randomUUID()}.sock`);
  await new Promise<void>((resolve) =>
    tcp ? server.listen(0, "127.0.0.1", resolve) : server.listen(socketPath, resolve),
  );
  const connection = tcp
    ? { host: "127.0.0.1", port: (server.address() as import("node:net").AddressInfo).port }
    : { socketPath };
  return {
    parsed,
    saveEnabled,
    saveDesktopEnabled,
    changed,
    request: (body) =>
      new Promise((resolve, reject) => {
        const request = http.request(
          {
            ...connection,
            path: "/api/locked-host",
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

test("locked-host setter is host-local only and parsed only on local IPC", async () => {
  for (const tcp of [false, true]) {
    const harness = await startHarness(tcp);
    try {
      const response = await harness.request({ enabled: true });
      if (tcp) {
        expect(response.status).toBe(403);
        expect(JSON.parse(response.body)).toEqual({ code: "PREVIEW_LOCAL_OWNER_REQUIRED" });
        expect(harness.parsed.count).toBe(0);
        expect(harness.saveEnabled).not.toHaveBeenCalled();
      } else {
        expect(response.status).toBe(200);
        expect(JSON.parse(response.body)).toEqual({
          enabled: true,
          locked: false,
          observedAt: null,
        });
        expect(harness.parsed.count).toBe(1);
        expect(harness.saveEnabled).toHaveBeenCalledWith(true);
      }
    } finally {
      await harness.close();
    }
  }
});

test("locked-host setter rejects a non-strict body on local IPC", async () => {
  const harness = await startHarness(false);
  try {
    const response = await harness.request({ enabled: "yes" });
    expect(response.status).toBe(400);
    expect(JSON.parse(response.body)).toEqual({ code: "LOCKED_HOST_REQUEST_INVALID" });
    expect(harness.parsed.count).toBe(1);
    expect(harness.saveEnabled).not.toHaveBeenCalled();
  } finally {
    await harness.close();
  }
});

test("desktop opt-in requires local IPC and never enables agent work", async () => {
  for (const tcp of [false, true]) {
    const harness = await startHarness(tcp, true);
    try {
      const response = await harness.request({ desktopEnabled: true });
      expect(response.status).toBe(tcp ? 403 : 200);
      expect(harness.saveEnabled).not.toHaveBeenCalled();
      if (tcp) {
        expect(harness.parsed.count).toBe(0);
        expect(harness.saveDesktopEnabled).not.toHaveBeenCalled();
        expect(harness.changed).not.toHaveBeenCalled();
      } else {
        expect(JSON.parse(response.body)).toMatchObject({ enabled: false, desktopEnabled: true });
        expect(harness.saveDesktopEnabled).toHaveBeenCalledWith(true);
        expect(harness.changed).toHaveBeenCalledOnce();
        expect(JSON.parse((await harness.request({ enabled: true })).body)).toMatchObject({
          desktopEnabled: true,
        });
        expect(JSON.parse((await harness.request({ desktopEnabled: false })).body)).toMatchObject({
          enabled: true,
          desktopEnabled: false,
        });
      }
    } finally {
      await harness.close();
    }
  }
});

test("unsupported hosts and ambiguous or malformed desktop writes fail closed", async () => {
  for (const supported of [false, true]) {
    const harness = await startHarness(false, supported);
    try {
      const bodies: unknown[] = [
        { desktopEnabled: "yes" },
        { enabled: true, desktopEnabled: true },
        {},
      ];
      if (!supported) bodies.push({ desktopEnabled: true });
      for (const body of bodies) expect((await harness.request(body)).status).toBe(400);
      expect(harness.saveDesktopEnabled).not.toHaveBeenCalled();
      expect(harness.saveEnabled).not.toHaveBeenCalled();
      expect(harness.changed).not.toHaveBeenCalled();
    } finally {
      await harness.close();
    }
  }
});
