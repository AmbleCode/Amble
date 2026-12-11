import { afterEach, expect, test, vi } from "vitest";
import { createTestPaseoDaemon } from "./test-utils/paseo-daemon.js";

afterEach(() => vi.unstubAllEnvs());

function createDaemon() {
  vi.stubEnv("PASEO_SUPERVISED", "0");
  return createTestPaseoDaemon({
    mcpEnabled: false,
    pluginsEnabled: false,
    openai: { stt: { apiKey: "fixture" }, tts: { apiKey: "fixture" } },
    speech: {
      providers: {
        dictationStt: { provider: "openai", explicit: true },
        voiceStt: { provider: "openai", explicit: true },
        voiceTts: { provider: "openai", explicit: true },
      },
    },
  });
}

test("account owner routes reject TCP before parsing JSON while ordinary health remains usable", async () => {
  const daemon = await createDaemon();
  try {
    const base = `http://127.0.0.1:${daemon.port}`;
    for (const route of ["challenge", "bind", "clear"]) {
      const response = await fetch(`${base}/api/account-access/${route}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{invalid-json",
      });
      expect(response.status).toBe(403);
      expect(response.headers.get("content-type")).toContain("application/json");
      expect(await response.json()).toEqual({ code: "PREVIEW_LOCAL_OWNER_REQUIRED" });
    }
    expect((await fetch(`${base}/api/account-access`)).status).toBe(403);
    expect((await fetch(`${base}/api/health`)).status).toBe(200);
  } finally {
    await daemon.close();
  }
});

test("web-access owner route rejects TCP before parsing JSON", async () => {
  const daemon = await createDaemon();
  try {
    const base = `http://127.0.0.1:${daemon.port}`;

    // GET must be denied at the pre-parser local-owner gate.
    const get = await fetch(`${base}/api/web-access`);
    expect(get.status).toBe(403);
    expect(get.headers.get("content-type")).toContain("application/json");
    expect(await get.json()).toEqual({ code: "PREVIEW_LOCAL_OWNER_REQUIRED" });

    // A malformed POST must be denied by the owner gate, not fail in express.json().
    const post = await fetch(`${base}/api/web-access`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{invalid-json",
    });
    expect(post.status).toBe(403);
    expect(post.headers.get("content-type")).toContain("application/json");
    expect(await post.json()).toEqual({ code: "PREVIEW_LOCAL_OWNER_REQUIRED" });
  } finally {
    await daemon.close();
  }
});

test("app-access owner routes are refused on TCP by the daemon itself", async () => {
  const daemon = await createDaemon();
  try {
    const base = `http://127.0.0.1:${daemon.port}/api/client-preview`;
    for (const route of ["", "/viewer-apps", "/stream-sources", "/lan", "/native-preview-grants"]) {
      const response = await fetch(`${base}${route}`);
      expect([route, response.status]).toEqual([route, 403]);
      expect(await response.json()).toEqual({ code: "PREVIEW_LOCAL_OWNER_REQUIRED" });
    }
    for (const route of [
      "approve",
      "revoke",
      "desktop-access",
      "viewer-apps",
      "lan",
      "entitlement",
      "teams/create",
      "teams/invitation",
      "teams/members",
      "teams/delete",
      "native-preview-grants",
    ]) {
      const response = await fetch(`${base}/${route}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      expect([route, response.status]).toEqual([route, 403]);
    }
  } finally {
    await daemon.close();
  }
});
