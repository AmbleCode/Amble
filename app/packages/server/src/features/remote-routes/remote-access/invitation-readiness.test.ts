import http from "node:http";
import { EventEmitter } from "node:events";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import express from "express";
import { expect, test, vi } from "vitest";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
} from "../../pairing/client-identity/testing.js";
import { requirePreviewLocalOwner } from "../../mobile-viewer/client-preview/index.js";
import { createOwnerAccountAuthorizer } from "./owner-account.js";
import { createRemoteOwnerRoutes, RemoteOwnerAdmission } from "./index.js";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const offer = {
  serverId: "host",
  daemonPublicKeyB64: "key",
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
};
test.each([false, true])(
  "local invitation readiness precedes code issuance and preserves local lists (ready=%s)",
  async (ready) => {
    const home = createTempDirSync("amble-invitation-ready-", { cleanup: "manual" });
    const admission = new RemoteOwnerAdmission(new PairingSnapshot(home), "host");
    const ownerApprove = vi.spyOn(admission.access, "approve");
    const guard = vi.fn(() => {
      if (!ready) throw new Error("WEB_ACCESS_UNAVAILABLE");
      return offer;
    });
    const app = express();
    app.use(requirePreviewLocalOwner, express.json());
    app.use(
      createRemoteOwnerRoutes(
        admission.access,
        () => offer,
        async () => [{ projectId: "project", title: "Project" }],
        undefined,
        undefined,
        undefined,
        undefined,
        guard,
      ),
    );
    const server = http.createServer(app);
    const socketPath =
      process.platform === "win32"
        ? `\\\\.\\pipe\\amble-invitation-${randomUUID()}`
        : path.join(tmpdir(), `amble-invitation-${randomUUID()}.sock`);
    await new Promise<void>((resolve) => server.listen(socketPath, resolve));
    const request = (route: string, body?: unknown) =>
      new Promise<{ status: number; body: Record<string, unknown> }>((resolve, reject) => {
        const req = http.request(
          {
            socketPath,
            path: route,
            method: body === undefined ? "GET" : "POST",
            agent: false,
            headers: { "content-type": "application/json" },
          },
          (res) => {
            let data = "";
            res.on("data", (bytes) => (data += bytes.toString()));
            res.on("end", () => resolve({ status: res.statusCode!, body: JSON.parse(data) }));
          },
        );
        req.on("error", reject);
        req.end(body === undefined ? undefined : JSON.stringify(body));
      });
    try {
      expect((await request("/")).body).toMatchObject({ serverId: "host", principals: [] });
      expect(guard).not.toHaveBeenCalled();
      const malformed = await request("/approve", { permissions: "invalid" });
      expect(malformed.status).toBe(403);
      expect(guard).not.toHaveBeenCalled();
      const outside = await request("/approve", { permissions: ["app.share"] });
      expect(outside.status).toBe(403);
      expect(outside.body).toEqual({ code: "OWNER_APPROVAL_DENIED" });
      expect(guard).not.toHaveBeenCalled();
      expect(ownerApprove).not.toHaveBeenCalled();
      const owner = await request("/approve", { permissions: [...OWNER_PERMISSIONS] });
      for (const result of [owner]) {
        expect(result.status).toBe(ready ? 200 : 409);
        if (ready) expect(result.body).toMatchObject({ offer, code: expect.any(String) });
        else expect(result.body).toEqual({ code: "WEB_ACCESS_UNAVAILABLE" });
      }
      expect(ownerApprove).toHaveBeenCalledTimes(ready ? 1 : 0);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      admission.close();
      closeTestSnapshots();
      removeTempDirSync(home);
    }
  },
);

test.each([false, true])(
  "owner management refuses a disabled invitation without minting, whatever account the token names (matches owner=%s)",
  async (authorized) => {
    const home = createTempDirSync("amble-account-invitation-", { cleanup: "manual" });
    const guard = vi.fn(() => {
      throw new Error("WEB_ACCESS_UNAVAILABLE");
    });
    const account = createOwnerAccountAuthorizer({
      ownerAccountId: () => "owner",
      verify: async () => ({ userId: authorized ? "owner" : "other", sessionId: "session" }),
    });
    const admission = new RemoteOwnerAdmission(
      new PairingSnapshot(home),
      "host",
      undefined,
      account,
      undefined,
      guard,
    );
    const existing = admission.access.approve({ permissions: [...OWNER_PERMISSIONS] });
    const owner = enrollTest(admission.access, existing.code);
    const approve = vi.spyOn(admission.access, "approve");
    const socket = Object.assign(new EventEmitter(), {
      send: vi.fn(async (_data: string) => {}),
      close: vi.fn(),
    });
    try {
      admission.attach(socket, vi.fn(), vi.fn());
      socket.emit(
        "message",
        JSON.stringify({
          type: "amble.owner.manage",
          action: "approve",
          credential: owner.credential,
          accessToken: "account-token-abcdefghijklmnopqrstuvwxyz",
          label: "Other PC",
        }),
      );
      await vi.waitFor(() =>
        expect(socket.close).toHaveBeenCalledWith(4003, "WEB_ACCESS_UNAVAILABLE"),
      );
      // ADR-0121: the owner credential decides, so the guard runs for either account.
      expect(guard).toHaveBeenCalledTimes(1);
      expect(approve).not.toHaveBeenCalled();
    } finally {
      socket.emit("close");
      admission.close();
      closeTestSnapshots();
      removeTempDirSync(home);
    }
  },
);
