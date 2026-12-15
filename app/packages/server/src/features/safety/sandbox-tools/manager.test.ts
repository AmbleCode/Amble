import { describe, expect, it } from "vitest";

import type {
  ContainerCommandResult,
  ContainerCommandRunner,
} from "../../cloud/temporary-containers/index.js";
import { SandboxToolsConfigSchema } from "./config.js";
import { SandboxManager, SandboxUnavailableError, buildSandboxContainerSpec } from "./manager.js";

const session = { agentId: "a1", sessionId: "s1", isMain: false, workspaceDir: "/work/proj" };
const ok = (stdout = ""): ContainerCommandResult => ({ stdout, stderr: "", exitCode: 0 });
const fail = (stderr = ""): ContainerCommandResult => ({ stdout: "", stderr, exitCode: 1 });

function config(overrides: Record<string, unknown> = {}) {
  return SandboxToolsConfigSchema.parse({ mode: "all", ...overrides });
}

function fakeRunner(handler: (args: readonly string[]) => ContainerCommandResult) {
  const calls: string[][] = [];
  const runner: ContainerCommandRunner = {
    async run(_command, args) {
      calls.push([...args]);
      return handler(args);
    },
  };
  return { runner, calls };
}

describe("buildSandboxContainerSpec", () => {
  it("mounts nothing from the workspace by default and has no network", () => {
    const spec = buildSandboxContainerSpec({ config: config(), session, home: "/home/.amble" });
    expect(spec.mounts).toHaveLength(1);
    expect(spec.mounts[0]).toMatchObject({ container: "/workspace", readOnly: false });
    expect(spec.mounts[0]?.host).not.toContain("proj");
    expect(spec.runArgs).toEqual(
      expect.arrayContaining(["--network", "none", "--cap-drop", "ALL"]),
    );
    expect(spec.runArgs).not.toContain("/work/proj:/workspace");
  });

  it("mounts the workspace read-only at /agent and read-write at /workspace", () => {
    const ro = buildSandboxContainerSpec({
      config: config({ workspaceAccess: "ro" }),
      session,
      home: "/h",
    });
    expect(ro.runArgs).toContain("/work/proj:/agent:ro");
    expect(ro.readOnlyWorkspace).toBe(true);
    expect(ro.workdir).toBe("/agent");
    const rw = buildSandboxContainerSpec({
      config: config({ workspaceAccess: "rw" }),
      session,
      home: "/h",
    });
    expect(rw.runArgs).toContain("/work/proj:/workspace");
    expect(rw.readOnlyWorkspace).toBe(false);
  });

  it("adds extra folders, read-only unless asked otherwise", () => {
    const spec = buildSandboxContainerSpec({
      config: config({
        extraFolders: [
          { hostPath: "/data/refs" },
          { hostPath: "/data/out", readOnly: false, containerPath: "/out" },
        ],
      }),
      session,
      home: "/h",
    });
    expect(spec.runArgs).toEqual(
      expect.arrayContaining(["/data/refs:/mnt/refs:ro", "/data/out:/out"]),
    );
    expect(spec.roots).toEqual(expect.arrayContaining(["/mnt/refs", "/out"]));
  });

  it("changes the hash when configuration changes", () => {
    const a = buildSandboxContainerSpec({ config: config(), session, home: "/h" });
    const same = buildSandboxContainerSpec({ config: config(), session, home: "/h" });
    const image = buildSandboxContainerSpec({
      config: config({ image: "alpine:3" }),
      session,
      home: "/h",
    });
    const setup = buildSandboxContainerSpec({
      config: config({ setupCommand: "echo hi" }),
      session,
      home: "/h",
    });
    expect(same.hash).toBe(a.hash);
    expect(image.hash).not.toBe(a.hash);
    expect(setup.hash).not.toBe(a.hash);
    expect(a.runArgs.filter((arg) => arg.startsWith("amble.sandbox.hash="))).toHaveLength(1);
  });

  it("scopes names by agent, session and shared", () => {
    const names = (scope: string, s = session) =>
      buildSandboxContainerSpec({ config: config({ scope }), session: s, home: "/h" }).name;
    expect(names("agent")).not.toBe(names("agent", { ...session, agentId: "a2" }));
    expect(names("agent")).toBe(names("agent", { ...session, sessionId: "other" }));
    expect(names("session")).not.toBe(names("session", { ...session, sessionId: "other" }));
    expect(names("shared")).toBe(names("shared", { ...session, agentId: "a2" }));
  });
});

describe("SandboxManager", () => {
  const detectEngine = async () => ({ command: "docker" as const, version: "27" });

  it("creates a missing container, runs setup once, and reuses it afterwards", async () => {
    let exists = false;
    const { runner, calls } = fakeRunner((args) => {
      if (args[0] === "inspect") {
        return exists ? ok("HASH|true") : fail("no such object");
      }
      if (args[0] === "run") exists = true;
      return ok();
    });
    const manager = new SandboxManager({
      home: "/h",
      runner,
      detectEngine,
      makeDir: async () => {},
    });
    const cfg = config({ setupCommand: "echo setup" });
    const first = await manager.ensure(cfg, session);
    expect(calls.map((c) => c[0])).toEqual(["inspect", "run", "exec"]);
    expect(calls[2]).toEqual(expect.arrayContaining(["sh", "-lc", "echo setup"]));
    // Same hash on the second call: reported by inspect.
    const again = fakeRunner((args) =>
      args[0] === "inspect" ? ok(`${first.spec.hash}|true`) : ok(),
    );
    const second = new SandboxManager({
      home: "/h",
      runner: again.runner,
      detectEngine,
      makeDir: async () => {},
    });
    await second.ensure(cfg, session);
    expect(again.calls.map((c) => c[0])).toEqual(["inspect"]);
  });

  it("starts a stopped container with the same configuration", async () => {
    const hash = buildSandboxContainerSpec({ config: config(), session, home: "/h" }).hash;
    const { runner, calls } = fakeRunner((args) =>
      args[0] === "inspect" ? ok(`${hash}|false`) : ok(),
    );
    await new SandboxManager({ home: "/h", runner, detectEngine }).ensure(config(), session);
    expect(calls.map((c) => c[0])).toEqual(["inspect", "start"]);
  });

  it("recreates the container when the configuration changed", async () => {
    const { runner, calls } = fakeRunner((args) =>
      args[0] === "inspect" ? ok("old-hash|true") : ok(),
    );
    await new SandboxManager({ home: "/h", runner, detectEngine, makeDir: async () => {} }).ensure(
      config(),
      session,
    );
    expect(calls.map((c) => c[0])).toEqual(["inspect", "rm", "run"]);
  });

  it("removes a container whose setup failed and reports it", async () => {
    const { runner, calls } = fakeRunner((args) => {
      if (args[0] === "inspect") return fail();
      if (args[0] === "exec") return fail("apt: no network");
      return ok();
    });
    const manager = new SandboxManager({
      home: "/h",
      runner,
      detectEngine,
      makeDir: async () => {},
    });
    await expect(
      manager.ensure(config({ setupCommand: "apt-get install x" }), session),
    ).rejects.toThrow(/setup command failed: apt: no network/);
    expect(calls.at(-1)?.slice(0, 2)).toEqual(["rm", "-f"]);
  });

  it("fails closed when no engine is running or the wrong one is chosen", async () => {
    const { runner } = fakeRunner(() => ok());
    const none = new SandboxManager({ home: "/h", runner, detectEngine: async () => null });
    await expect(none.ensure(config(), session)).rejects.toBeInstanceOf(SandboxUnavailableError);
    const wrong = new SandboxManager({ home: "/h", runner, detectEngine });
    await expect(wrong.ensure(config({ backend: "podman" }), session)).rejects.toThrow(/podman/);
  });

  it("recreateAll removes every sandbox container", async () => {
    const { runner, calls } = fakeRunner((args) =>
      args[0] === "ps"
        ? ok("amble-sandbox-a|running|img|agent-a\namble-sandbox-b|exited|img|agent-b\n")
        : ok(),
    );
    const removed = await new SandboxManager({ home: "/h", runner, detectEngine }).recreateAll();
    expect(removed).toBe(2);
    expect(calls.filter((c) => c[0] === "rm").map((c) => c[2])).toEqual([
      "amble-sandbox-a",
      "amble-sandbox-b",
    ]);
  });
});
