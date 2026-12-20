import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createBrowserProfilesStore, readBrowserCookieFile } from "./storage.js";
import { MAX_COOKIE_FILE_BYTES } from "./cookies.js";

describe("browser identity metadata storage", () => {
  it("atomically persists a separate catalog and retains a malformed file for recovery", async () => {
    const root = await mkdtemp(join(tmpdir(), "amble-profile-test-"));
    // Verify the immutable task path before entering cleanup; never mask a test failure.
    if (!root.startsWith(join(tmpdir(), "amble-profile-test-"))) throw new Error("unsafe cleanup");
    try {
      const path = join(root, "identities.json");
      const store = createBrowserProfilesStore(path);
      expect(await store.load()).toBeNull();
      const metadata = {
        version: 1 as const,
        profiles: [{ id: "test", name: "Customer", color: "sky" as const }],
      };
      await store.save(metadata);
      expect(await store.load()).toEqual(metadata);
      await writeFile(path, "malformed");
      await expect(store.load()).rejects.toMatchObject({ code: "BROWSER_PROFILE_STORAGE_INVALID" });
      expect(await readFile(path, "utf8")).toBe("malformed");
      await writeFile(path, "x".repeat(MAX_COOKIE_FILE_BYTES + 1));
      await expect(readBrowserCookieFile(path)).rejects.toMatchObject({
        code: "BROWSER_PROFILE_COOKIE_TOO_LARGE",
      });
    } finally {
      // mkdtemp's verified, explicit task directory only; no account or profile storage.
      await rm(root, { recursive: true, force: true });
    }
  });
});
