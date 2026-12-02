import express from "express";
import { createServer } from "node:http";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createCorsMiddleware } from "./cors-policy.js";

const allowedOrigins = new Set<string>();
const app = express();
let authorizedRequests = 0;
app.use(createCorsMiddleware(allowedOrigins));
app.use((_req, res) => {
  authorizedRequests++;
  res.status(401).json({ error: "Unauthorized" });
});
const server = createServer(app);
let url: string;

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected TCP test listener");
  url = `http://127.0.0.1:${address.port}/api/status`;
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
  allowedOrigins.clear();
  authorizedRequests = 0;
});

test.each([
  "https://app.lyrestudio.net",
  "paseo://app",
  "http://localhost:8081",
  "http://127.0.0.1:6768",
  "http://192.168.1.20:8081",
])(
  "explicit origin %s retains credentialed access without bypassing authorization",
  async (origin) => {
    allowedOrigins.add(origin);
    const response = await fetch(url, { headers: { Origin: origin } });
    expect(response.status).toBe(401);
    expect(response.headers.get("access-control-allow-origin")).toBe(origin);
    expect(response.headers.get("access-control-allow-credentials")).toBe("true");
    expect(response.headers.get("vary")).toBe("Origin");
    expect(authorizedRequests).toBe(1);
  },
);

test.each([
  "https://untrusted.example",
  "https://app.lyrestudio.net.attacker.example",
  "http://localhost:9999",
  "*",
  "null",
])("wildcard configuration cannot grant credentialed access to %s", async (origin) => {
  allowedOrigins.add("*");
  allowedOrigins.add("null");
  allowedOrigins.add("https://app.lyrestudio.net");
  const response = await fetch(url, { headers: { Origin: origin } });
  expect(response.status).toBe(401);
  expect(response.headers.get("access-control-allow-origin")).toBeNull();
  expect(response.headers.get("access-control-allow-credentials")).toBeNull();
  expect(response.headers.get("vary")).toBe("Origin");
  expect(authorizedRequests).toBe(1);
});

test("preflight terminates before authorization and grants only an exact origin", async () => {
  allowedOrigins.add("*");
  allowedOrigins.add("paseo://app");
  for (const origin of ["paseo://app", "https://untrusted.example"]) {
    const response = await fetch(url, {
      method: "OPTIONS",
      headers: { Origin: origin, "Access-Control-Request-Method": "POST" },
    });
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect(response.headers.get("access-control-allow-origin")).toBe(
      origin === "paseo://app" ? origin : null,
    );
    expect(response.headers.get("access-control-allow-credentials")).toBe(
      origin === "paseo://app" ? "true" : null,
    );
    if (origin === "paseo://app") {
      expect(response.headers.get("access-control-allow-methods")).toBe(
        "GET, POST, DELETE, OPTIONS",
      );
      expect(response.headers.get("access-control-allow-headers")).toBe(
        "Content-Type, Authorization",
      );
    }
  }
  expect(authorizedRequests).toBe(0);
});

test("no-Origin requests retain authorization and preflight behavior without CORS credentials", async () => {
  allowedOrigins.add("*");
  const response = await fetch(url);
  expect(response.status).toBe(401);
  expect(response.headers.get("access-control-allow-origin")).toBeNull();
  expect(response.headers.get("access-control-allow-credentials")).toBeNull();
  const preflight = await fetch(url, { method: "OPTIONS" });
  expect(preflight.status).toBe(204);
  expect(preflight.headers.get("access-control-allow-credentials")).toBeNull();
  expect(authorizedRequests).toBe(1);
});

test("live configuration changes revoke the previous origin without reconstructing middleware", async () => {
  const origin = "https://app.lyrestudio.net";
  allowedOrigins.add(origin);
  const before = await fetch(url, { headers: { Origin: origin } });
  expect(before.headers.get("access-control-allow-origin")).toBe(origin);
  allowedOrigins.clear();
  allowedOrigins.add("*");
  const after = await fetch(url, { headers: { Origin: origin } });
  expect(after.headers.get("access-control-allow-origin")).toBeNull();
  expect(after.headers.get("access-control-allow-credentials")).toBeNull();
});
