import express from "express";
import { createServer } from "node:http";
import { once } from "node:events";
import { expect, test, vi } from "vitest";
import { requirePreviewLocalOwner } from "./owner-routes.js";

test.each(["lan", "viewer-apps", "approve"])(
  "%s rejects TCP including paired caller claims before parsing malformed JSON",
  async (endpoint) => {
    const app = express();
    const dispatch = vi.fn();
    app.use("/api/client-preview", requirePreviewLocalOwner);
    app.use(express.json());
    app.post(`/api/client-preview/${endpoint}`, (_req, res) => {
      dispatch();
      res.json({ ok: true });
    });
    const server = createServer(app);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("fixture");
      const response = await fetch(
        `http://127.0.0.1:${address.port}/api/client-preview/${endpoint}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer paired-owner",
            "X-Forwarded-For": "127.0.0.1",
          },
          body: "{",
        },
      );
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ code: "PREVIEW_LOCAL_OWNER_REQUIRED" });
      expect(dispatch).not.toHaveBeenCalled();
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  },
);

test("stream discovery refuses a TCP owner before reading private configuration", async () => {
  const app = express();
  const dispatch = vi.fn();
  app.use("/api/client-preview", requirePreviewLocalOwner);
  app.get("/api/client-preview/stream-sources", (_req, res) => {
    dispatch();
    res.json([]);
  });
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("fixture");
    const response = await fetch(
      `http://127.0.0.1:${address.port}/api/client-preview/stream-sources`,
      { headers: { Authorization: "Bearer paired-owner", "X-Forwarded-For": "127.0.0.1" } },
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ code: "PREVIEW_LOCAL_OWNER_REQUIRED" });
    expect(dispatch).not.toHaveBeenCalled();
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
