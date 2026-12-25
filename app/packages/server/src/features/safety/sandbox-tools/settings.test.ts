import { writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { SANDBOX_TOOLS_FILE, readSandboxToolsConfig } from "./config.js";
import { handleSandboxToolsRequest } from "./settings.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const homes: string[] = [];
afterEach(() => {
  for (const dir of homes.splice(0)) removeTempDirSync(dir);
});

function setup(canManage = true) {
  const home = createTempDirSync("amble-sandbox-set-", { cleanup: "manual" });
  homes.push(home);
  const emitted: { type: string; payload: { snapshot?: unknown; code?: string } }[] = [];
  const ports = {
    home,
    canManage: () => canManage,
    emit: (message: unknown) => {
      emitted.push(message as (typeof emitted)[number]);
    },
    detectEngine: async () => "docker" as const,
  };
  return { home, emitted, ports };
}

const settings = {
  enabled: true,
  mode: "non-main" as const,
  scope: "session" as const,
  backend: "auto" as const,
  workspaceAccess: "ro" as const,
  extraFolders: [{ hostPath: "/data/refs", readOnly: true }],
  image: "alpine:3",
  setupCommand: "echo hi",
  network: "none",
};

describe("sandbox tools settings", () => {
  it("reports off and the engine when nothing is saved", async () => {
    const { emitted, ports } = setup();
    await handleSandboxToolsRequest({ type: "sandbox.tools.get.request", requestId: "1" }, ports);
    expect(emitted[0].payload.snapshot).toMatchObject({
      fileState: "missing",
      engine: "docker",
      settings: { mode: "off", workspaceAccess: "none" },
    });
  });

  it("saves, keeps fields the screen does not edit, and clears the setup command", async () => {
    const { home, emitted, ports } = setup();
    writeFileSync(
      path.join(home, SANDBOX_TOOLS_FILE),
      JSON.stringify({ memory: "1g", idleHours: 2 }),
    );
    await handleSandboxToolsRequest(
      { type: "sandbox.tools.set.request", requestId: "2", settings },
      ports,
    );
    expect(emitted[0].type).toBe("sandbox.tools.set.response");
    expect(readSandboxToolsConfig(home).config).toMatchObject({
      mode: "non-main",
      memory: "1g",
      idleHours: 2,
      setupCommand: "echo hi",
    });
    const { setupCommand: _removed, ...without } = settings;
    await handleSandboxToolsRequest(
      { type: "sandbox.tools.set.request", requestId: "3", settings: without },
      ports,
    );
    expect(readSandboxToolsConfig(home).config.setupCommand).toBeUndefined();
  });

  it("refuses invalid settings and non-owners without writing", async () => {
    const { home, emitted, ports } = setup();
    await handleSandboxToolsRequest(
      {
        type: "sandbox.tools.set.request",
        requestId: "4",
        settings: { ...settings, network: "host" },
      },
      ports,
    );
    expect(emitted[0]).toMatchObject({
      type: "rpc_error",
      payload: { code: "SANDBOX_TOOLS_INVALID" },
    });
    expect(readSandboxToolsConfig(home).fileState).toBe("missing");
    const denied = setup(false);
    await handleSandboxToolsRequest(
      { type: "sandbox.tools.get.request", requestId: "5" },
      denied.ports,
    );
    expect(denied.emitted[0]).toMatchObject({ payload: { code: "SANDBOX_TOOLS_DENIED" } });
  });
});
