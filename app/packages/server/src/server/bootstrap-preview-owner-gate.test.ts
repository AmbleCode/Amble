// The preview owner routes are owner authority: they read and change who may watch this computer,
// mint invitations and hand out native-preview grants. Bootstrap mounts them at
// `/api/client-preview`, so they must sit behind the local-IPC gate with the other privileged
// owner prefixes. Loopback TCP is reachable by untrusted web content and is not owner authority,
// even with the daemon bearer.
import { beforeEach, describe, expect, test, vi } from "vitest";

import { createTestPaseoDaemon } from "./test-utils/paseo-daemon.js";

const originalEnv = { ...process.env };

beforeEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  process.env = { ...originalEnv, PASEO_SUPERVISED: "0" };
});

describe("preview owner routes over TCP", () => {
  test("the owner routes refuse a TCP peer before reading owner state", async () => {
    const daemon = await createTestPaseoDaemon();
    try {
      for (const route of ["", "/stream-sources", "/lan", "/viewer-apps"]) {
        const response = await fetch(`http://127.0.0.1:${daemon.port}/api/client-preview${route}`);
        expect(response.status, route).toBe(403);
        expect(await response.json(), route).toEqual({ code: "PREVIEW_LOCAL_OWNER_REQUIRED" });
      }
    } finally {
      await daemon.close();
    }
  }, 60_000);
});
