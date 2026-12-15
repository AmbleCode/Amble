import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  DEFAULT_SANDBOX_TOOLS_CONFIG,
  SANDBOX_TOOLS_FILE,
  SandboxToolsConfigSchema,
  readSandboxToolsConfig,
  saveSandboxToolsConfig,
} from "./config.js";
import { sandboxScopeKey, shouldSandbox } from "./decision.js";

const homes: string[] = [];
function home(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "amble-sandbox-cfg-"));
  homes.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of homes.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("sandbox tools config", () => {
  it("is off with no network and no workspace by default", () => {
    expect(DEFAULT_SANDBOX_TOOLS_CONFIG).toMatchObject({
      mode: "off",
      scope: "agent",
      workspaceAccess: "none",
      network: "none",
      extraFolders: [],
    });
  });

  it("treats a missing file as the default", () => {
    const read = readSandboxToolsConfig(home());
    expect(read).toMatchObject({ ok: true, fileState: "missing" });
    expect(read.config.mode).toBe("off");
  });

  it("joins a setup command given as lines", () => {
    const parsed = SandboxToolsConfigSchema.parse({
      setupCommand: ["apt-get update", "apt-get i x"],
    });
    expect(parsed.setupCommand).toBe("apt-get update\napt-get i x");
  });

  it("refuses host networking, namespace joins and relative folders", () => {
    expect(SandboxToolsConfigSchema.safeParse({ network: "host" }).success).toBe(false);
    expect(SandboxToolsConfigSchema.safeParse({ network: "container:abc" }).success).toBe(false);
    expect(
      SandboxToolsConfigSchema.safeParse({ extraFolders: [{ hostPath: "relative/dir" }] }).success,
    ).toBe(false);
    expect(
      SandboxToolsConfigSchema.safeParse({ extraFolders: [{ hostPath: "C:\\data" }] }).success,
    ).toBe(true);
  });

  it("keeps the sandbox off and says why when the file is invalid", () => {
    const dir = home();
    writeFileSync(path.join(dir, SANDBOX_TOOLS_FILE), '{"mode":"sometimes"}');
    const read = readSandboxToolsConfig(dir);
    expect(read.ok).toBe(false);
    expect(read.config.mode).toBe("off");
    writeFileSync(path.join(dir, SANDBOX_TOOLS_FILE), "{nope");
    expect(readSandboxToolsConfig(dir)).toMatchObject({ ok: false, fileState: "invalid" });
  });

  it("saves and reads back", async () => {
    const dir = home();
    const saved = await saveSandboxToolsConfig(dir, { mode: "all", scope: "session" });
    expect(saved.ok).toBe(true);
    expect(readSandboxToolsConfig(dir).config).toMatchObject({ mode: "all", scope: "session" });
    expect((await saveSandboxToolsConfig(dir, { mode: "x" })).ok).toBe(false);
  });
});

describe("sandbox decision", () => {
  it("applies the mode to main and non-main sessions", () => {
    expect(shouldSandbox({ enabled: true, mode: "off" }, { isMain: false })).toBe(false);
    expect(shouldSandbox({ enabled: true, mode: "non-main" }, { isMain: true })).toBe(false);
    expect(shouldSandbox({ enabled: true, mode: "non-main" }, { isMain: false })).toBe(true);
    expect(shouldSandbox({ enabled: true, mode: "all" }, { isMain: true })).toBe(true);
  });

  it("does nothing while the Alpha switch is off", () => {
    expect(shouldSandbox({ enabled: false, mode: "all" }, { isMain: false })).toBe(false);
  });

  it("keys containers by scope", () => {
    const session = { agentId: "a1", sessionId: "s1" };
    expect(sandboxScopeKey({ scope: "agent" }, session)).toBe("agent-a1");
    expect(sandboxScopeKey({ scope: "session" }, session)).toBe("session-s1");
    expect(sandboxScopeKey({ scope: "shared" }, session)).toBe("shared");
  });
});
