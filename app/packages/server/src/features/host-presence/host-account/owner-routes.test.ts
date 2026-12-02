import http from "node:http";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import express from "express";
import { expect, test } from "vitest";

import { createHostAccountAuthorization } from "./authorization.js";
import { requirePreviewLocalOwner } from "../../mobile-viewer/client-preview/index.js";
import { createHostAccountAuthorizationRoutes } from "./owner-routes.js";

const TOKEN = "headerheader.payloadpayload.signaturesignature";
const HOST = "11111111-1111-4111-8111-111111111111";

test.each([false, true])(
  "managed AI authorization enforces local-owner IPC before parsing (TCP=%s)",
  async (tcp) => {
    const authorization = createHostAccountAuthorization();
    let parsed = 0;
    const app = express();
    app.use("/api/host-account", requirePreviewLocalOwner);
    app.use(
      express.json({
        verify: () => {
          parsed++;
        },
      }),
    );
    app.use("/api/host-account", createHostAccountAuthorizationRoutes(authorization));
    const server = http.createServer(app);
    const socketPath =
      process.platform === "win32"
        ? `\\\\.\\pipe\\amble-host-account-${randomUUID()}`
        : path.join(os.tmpdir(), `amble-host-account-${randomUUID()}.sock`);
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
            path: "/api/host-account/install",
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
        req.end(JSON.stringify({ token: TOKEN, subject: "user-a", hostId: HOST }));
      });
      expect(result.status).toBe(tcp ? 403 : 200);
      expect(parsed).toBe(tcp ? 0 : 1);
      expect(authorization.current()).toEqual(
        tcp ? null : { token: TOKEN, subject: "user-a", hostId: HOST },
      );
      expect(result.body).not.toContain(TOKEN);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  },
);
