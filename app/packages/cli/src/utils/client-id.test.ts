import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, vi } from "vitest";

test("CLI identity persists only in the selected daemon home", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "amble-cli-identity-"));
  vi.stubEnv("PASEO_HOME", directory);
  vi.resetModules();
  try {
    const { getOrCreateCliClientId } = await import("./client-id.js");
    const id = await getOrCreateCliClientId(directory);
    expect(id).toMatch(/^cid_[a-f0-9]{32}$/);
    expect(await readFile(path.join(directory, "cli-client-id"), "utf8")).toBe(id);
    expect(await getOrCreateCliClientId(directory)).toBe(id);
    const secondHome = path.join(directory, "second-home");
    const secondId = await getOrCreateCliClientId(secondHome);
    expect(secondId).not.toBe(id);
    expect(await getOrCreateCliClientId(directory)).toBe(id);
    expect(await readFile(path.join(secondHome, "cli-client-id"), "utf8")).toBe(secondId);
    vi.resetModules();
    const reloaded = await import("./client-id.js");
    expect(await reloaded.getOrCreateCliClientId(directory)).toBe(id);
  } finally {
    vi.unstubAllEnvs();
    vi.resetModules();
    await rm(directory, { recursive: true, force: true });
  }
});
