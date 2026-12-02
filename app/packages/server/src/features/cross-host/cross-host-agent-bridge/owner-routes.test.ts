import express from "express";
import { createServer, request as httpRequest } from "node:http";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { expect, test, vi } from "vitest";
import { requirePreviewLocalOwner } from "../../mobile-viewer/client-preview/index.js";
import { createCrossHostAgentOwnerRoutes } from "./owner-routes.js";
import { CrossHostAgentBridge } from "./bridge.js";

test.each(["owner", "developer"] as const)(
  "local IPC authorize reports live %s authority without approve-agent",
  async (callerRole) => {
    let active = true;
    const bridge = new CrossHostAgentBridge(undefined, async () => (active ? callerRole : null));
    const app = express();
    app.use(requirePreviewLocalOwner, express.json(), createCrossHostAgentOwnerRoutes(bridge));
    const socketPath =
      process.platform === "win32"
        ? `\\\\.\\pipe\\amble-cross-host-${randomUUID()}`
        : join(tmpdir(), `amble-cross-host-${randomUUID()}.sock`);
    const server = createServer(app);
    server.listen(socketPath);
    await once(server, "listening");
    const post = (route: string, body: unknown) =>
      new Promise<unknown>((resolve, reject) => {
        const req = httpRequest(
          {
            socketPath,
            path: route,
            method: "POST",
            headers: { "content-type": "application/json" },
          },
          (res) => {
            let data = "";
            res.on("data", (chunk) => {
              data += String(chunk);
            });
            res.on("end", () => resolve(JSON.parse(data)));
          },
        );
        req.on("error", reject);
        req.end(JSON.stringify(body));
      });
    try {
      const token = "a".repeat(32);
      await post("/register", { token });
      const input = {
        requestId: randomUUID(),
        operation: "inspect",
        serverId: "target",
        projectId: "project",
        workspaceId: "workspace",
        agentId: "agent",
      };
      const pending = bridge.requestAgent(input, { agentId: "caller", workspaceId: "source" });
      await expect(post("/poll", { token })).resolves.toEqual({ request: input });
      await expect(post("/authorize", { token, requestId: input.requestId })).resolves.toEqual({
        allowed: true,
        callerRole,
      });
      active = false;
      await expect(post("/authorize", { token, requestId: input.requestId })).resolves.toEqual({
        allowed: false,
      });
      bridge.revoke("caller");
      await expect(pending).resolves.toMatchObject({ status: "denied" });
    } finally {
      bridge.close();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  },
);

test("cross-host owner routes reject TCP and remote caller claims before malformed JSON parsing", async () => {
  const app = express();
  const bridge = new CrossHostAgentBridge();
  const register = vi.spyOn(bridge, "register");
  app.use("/api/cross-host-agent", requirePreviewLocalOwner);
  app.use(express.json());
  app.use("/api/cross-host-agent", createCrossHostAgentOwnerRoutes(bridge));
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("fixture");
    const response = await fetch(`http://127.0.0.1:${address.port}/api/cross-host-agent/register`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer paired-owner",
        "x-forwarded-for": "127.0.0.1",
      },
      body: "{",
    });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ code: "PREVIEW_LOCAL_OWNER_REQUIRED" });
    expect(register).not.toHaveBeenCalled();
  } finally {
    bridge.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
