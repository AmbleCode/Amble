import express from "express";
import { createServer } from "node:http";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { requireNativeAgentMcpRequest } from "./agent-mcp-browser-guard.js";

const app = express();
let dispatched = 0;
app.use("/_internal/mcp/agents", requireNativeAgentMcpRequest);
app.use(express.json());
app.use("/_internal/mcp/agents", (_req, res) => {
  dispatched++;
  res.status(200).json({ accepted: true });
});
const server = createServer(app);
let url: string;
beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected test listener");
  url = `http://127.0.0.1:${address.port}/_internal/mcp/agents`;
});
afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
});
beforeEach(() => {
  dispatched = 0;
});

test.each([
  "https://untrusted.example",
  "http://project.localhost:6767",
  "http://localhost:6767",
  "paseo://app",
  "null",
])("denies browser origin %s before even malformed JSON is parsed", async (origin) => {
  const response = await fetch(url, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: "{",
  });
  expect(response.status).toBe(403);
  expect(await response.json()).toMatchObject({ code: "OWNER_ADMISSION_DENIED" });
  expect(dispatched).toBe(0);
});
test("denies browser navigation and simple form requests without parsing or dispatch", async () => {
  for (const method of ["GET", "POST", "DELETE"]) {
    const response = await fetch(url, { method, headers: { "sec-fetch-site": "none" } });
    expect(response.status).toBe(403);
  }
  expect(dispatched).toBe(0);
});
test("native MCP retains its separate downstream credential policy", async () => {
  const response = await fetch(`${url}?callerAgentId=agent`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  expect(response.status).toBe(200);
  expect(dispatched).toBe(1);
});
