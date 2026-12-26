import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

import { SANDBOX_TOOLS_FILE, SandboxToolsConfigSchema } from "./config.js";
import { createSandboxToolsHost } from "./host.js";
import type { SandboxManager } from "./manager.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const session = { agentId: "a", sessionId: "a", isMain: true, workspaceDir: "/w" };

describe("sandbox tools host", () => {
  it("returns nothing when the mode is off or the session is main in non-main mode", () => {
    const manager = {} as SandboxManager;
    const off = createSandboxToolsHost({
      home: "/h",
      manager,
      readConfig: () => SandboxToolsConfigSchema.parse({}),
    });
    expect(off.forSession(session)).toBeNull();
    const nonMain = createSandboxToolsHost({
      home: "/h",
      manager,
      readConfig: () => SandboxToolsConfigSchema.parse({ enabled: true, mode: "non-main" }),
    });
    expect(nonMain.forSession(session)).toBeNull();
    expect(nonMain.forSession({ ...session, isMain: false })).not.toBeNull();
  });

  it("claims the file tools and the container shell, not other tools", () => {
    const host = createSandboxToolsHost({
      home: "/h",
      manager: {} as SandboxManager,
      readConfig: () => SandboxToolsConfigSchema.parse({ enabled: true, mode: "all" }),
    });
    const tools = host.forSession(session)!;
    for (const name of [
      "read_file",
      "write_file",
      "edit_file",
      "grep",
      "list_files",
      "sandbox_exec",
    ]) {
      expect(tools.handles(name)).toBe(true);
    }
    expect(tools.handles("create_terminal")).toBe(false);
    expect(tools.extraToolDefinitions().map((t) => t.name)).toEqual(["sandbox_exec"]);
  });

  it.each([
    ["cut off", (file: string) => writeFileSync(file, '{"enabled":true,"mode":"al')],
    ["empty", (file: string) => writeFileSync(file, "")],
    ["invalid", (file: string) => writeFileSync(file, '{"enabled":true,"mode":"sometimes"}')],
    ["unreadable", (file: string) => mkdirSync(file)],
  ])("refuses every sandboxed tool when the settings file is %s", async (_name, damage) => {
    const home = createTempDirSync("amble-sandbox-host-", { cleanup: "manual" });
    try {
      damage(path.join(home, SANDBOX_TOOLS_FILE));
      const ensure = vi.fn();
      const host = createSandboxToolsHost({
        home,
        manager: { ensure } as unknown as SandboxManager,
      });
      // Not null: null is what hands the session its tools on this computer.
      const tools = host.forSession(session)!;
      expect(tools.replacesHostTerminals).toBe(true);
      for (const name of [
        "read_file",
        "list_files",
        "grep",
        "write_file",
        "edit_file",
        "sandbox_exec",
      ]) {
        expect(tools.handles(name)).toBe(true);
        const refusal =
          "Sandbox settings are damaged, so this tool won't run. Fix them in Settings > Tools.";
        await expect(tools.executeTool(name, {})).resolves.toEqual({
          isError: true,
          content: refusal,
          detail: { type: "plain_text", text: refusal },
        });
      }
      expect(ensure).not.toHaveBeenCalled();
    } finally {
      removeTempDirSync(home);
    }
  });

  it("stays off when there is no settings file", () => {
    const home = createTempDirSync("amble-sandbox-host-", { cleanup: "manual" });
    try {
      const host = createSandboxToolsHost({ home, manager: {} as SandboxManager });
      expect(host.forSession(session)).toBeNull();
    } finally {
      removeTempDirSync(home);
    }
  });

  it("does not fall back to the host when the container is unavailable", async () => {
    const ensure = vi.fn().mockRejectedValue(new Error("no engine"));
    const host = createSandboxToolsHost({
      home: "/h",
      manager: { ensure } as unknown as SandboxManager,
      readConfig: () => SandboxToolsConfigSchema.parse({ enabled: true, mode: "all" }),
    });
    await expect(host.forSession(session)!.executeTool("read_file", { path: "x" })).rejects.toThrow(
      "no engine",
    );
  });
});
