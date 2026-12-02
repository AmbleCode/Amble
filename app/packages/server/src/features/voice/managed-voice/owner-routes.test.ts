import http from "node:http";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import express from "express";
import { expect, test, vi } from "vitest";
import { requirePreviewLocalOwner } from "../../mobile-viewer/client-preview/index.js";
import { createManagedVoiceRoutes } from "./owner-routes.js";
import { createManagedVoiceRuntime } from "./runtime.js";

test.each([false, true])(
  "voice credential route enforces IPC before parsing (TCP=%s)",
  async (tcp) => {
    const usage = {
      tier: "free" as const,
      remainingMs: 300000,
      allowed: true,
      maxAudioMs: 120000 as const,
      expiresAt: new Date(Date.now() + 90000).toISOString(),
      resetAt: new Date(Math.floor(Date.now() / 86400000) * 86400000 + 86400000).toISOString(),
    };
    const service = {
      status: vi.fn().mockResolvedValue({ usage, daily: null }),
      transcribe: vi.fn(),
    };
    const runtime = createManagedVoiceRuntime({ service });
    let parsed = 0;
    const app = express();
    app.use("/api/managed-voice", requirePreviewLocalOwner);
    app.use(
      express.json({
        verify: () => {
          parsed++;
        },
      }),
    );
    app.use("/api/managed-voice", createManagedVoiceRoutes(runtime));
    const server = http.createServer(app);
    const socketPath =
      process.platform === "win32"
        ? `\\\\.\\pipe\\amble-voice-${randomUUID()}`
        : path.join(os.tmpdir(), `amble-voice-${randomUUID()}.sock`);
    await new Promise<void>((resolve) =>
      tcp ? server.listen(0, "127.0.0.1", resolve) : server.listen(socketPath, resolve),
    );
    const connection = tcp
      ? { host: "127.0.0.1", port: (server.address() as import("node:net").AddressInfo).port }
      : { socketPath };
    try {
      const result = await new Promise<{ status: number; body: string }>((resolve, reject) => {
        const req = http.request(
          {
            ...connection,
            path: "/api/managed-voice/install",
            method: "POST",
            agent: false,
            headers: { "content-type": "application/json" },
          },
          (response) => {
            let body = "";
            response.on("data", (chunk) => {
              body += chunk;
            });
            response.on("end", () => resolve({ status: response.statusCode!, body }));
          },
        );
        req.on("error", reject);
        req.end(
          JSON.stringify({
            ownerId: randomUUID(),
            lease: {
              ...usage,
              leaseId: randomUUID(),
              hostId: randomUUID(),
              token: "lv1_" + "a".repeat(64),
            },
          }),
        );
      });
      expect(result.status).toBe(tcp ? 403 : 200);
      expect(parsed).toBe(tcp ? 0 : 1);
      expect(service.status).toHaveBeenCalledTimes(tcp ? 0 : 1);
      expect(result.body).not.toContain("lv1_");
    } finally {
      runtime.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  },
);
