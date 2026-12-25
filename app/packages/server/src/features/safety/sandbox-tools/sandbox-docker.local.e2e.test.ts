import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import {
  ContainerCliRuntime,
  createContainerCommandRunner,
} from "../../cloud/temporary-containers/index.js";
import { SandboxToolsConfigSchema } from "./config.js";
import { createSandboxToolExecutor } from "./executor.js";
import { SandboxManager } from "./manager.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

/** Needs a running Docker or Podman and the alpine:3 image (pulled on first use). Skips otherwise. */
function engineAvailable(): boolean {
  for (const command of ["docker", "podman"]) {
    try {
      execFileSync(command, ["version", "--format", "{{.Server.Version}}"], {
        stdio: "ignore",
        timeout: 10_000,
      });
      return true;
    } catch {
      // try the next engine
    }
  }
  return false;
}

describe.skipIf(!engineAvailable())("sandbox tools in a real container", () => {
  const home = createTempDirSync("amble-sandbox-home-", { cleanup: "manual" });
  const workspace = createTempDirSync("amble-sandbox-ws-", { cleanup: "manual" });
  const runtime = new ContainerCliRuntime();
  const manager = new SandboxManager({
    home,
    runner: createContainerCommandRunner(),
    detectEngine: () => runtime.engine(),
    // Files created in the mounted folder belong to the person running the test.
    ...(typeof process.getuid === "function"
      ? { hostUser: `${process.getuid()}:${process.getgid?.()}` }
      : {}),
  });
  const session = {
    agentId: `t${Date.now()}`,
    sessionId: "s",
    isMain: false,
    workspaceDir: workspace,
  };

  afterAll(async () => {
    await manager.recreateAll();
    removeTempDirSync(home);
    removeTempDirSync(workspace);
  });

  it("runs commands with no network and writes through a read-write workspace", async () => {
    const config = SandboxToolsConfigSchema.parse({
      enabled: true,
      mode: "all",
      image: "alpine:3",
      workspaceAccess: "rw",
      setupCommand: "echo ready > /tmp/setup-ran",
    });
    const executor = createSandboxToolExecutor({
      manager,
      container: () => manager.ensure(config, session),
    });

    const pid = await executor.execute("sandbox_exec", { command: "cat /tmp/setup-ran; id -u" });
    expect(pid.content).toContain("ready");

    const net = await executor.execute("sandbox_exec", {
      command: "wget -T 2 -q -O- http://1.1.1.1 || echo blocked",
    });
    expect(net.content).toContain("blocked");

    await executor.execute("write_file", { path: "notes/a.txt", content: "from the box" });
    expect(readFileSync(path.join(workspace, "notes", "a.txt"), "utf8")).toBe("from the box");
    const read = await executor.execute("read_file", { path: "notes/a.txt" });
    expect(read.content).toContain("from the box");
    await expect(executor.execute("read_file", { path: "/etc/passwd" })).rejects.toThrow(/outside/);
  }, 180_000);

  it("rebuilds the container when the configuration changes", async () => {
    const base = { enabled: true, mode: "all", image: "alpine:3", workspaceAccess: "rw" } as const;
    const first = await manager.ensure(SandboxToolsConfigSchema.parse(base), session);
    const second = await manager.ensure(
      SandboxToolsConfigSchema.parse({ ...base, env: { MARK: "2" } }),
      session,
    );
    expect(second.spec.name).toBe(first.spec.name);
    expect(second.spec.hash).not.toBe(first.spec.hash);
    const result = await manager.exec(second, "echo $MARK", { timeoutMs: 30_000 });
    expect(result.stdout.trim()).toBe("2");
  }, 180_000);
});
