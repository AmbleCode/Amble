import { describe, expect, it } from "vitest";

import type { ContainerCommandResult } from "../../cloud/temporary-containers/index.js";
import { createSandboxToolExecutor, resolveContainerPath } from "./executor.js";
import type { SandboxContainer, SandboxManager } from "./manager.js";

const spec = {
  name: "n",
  key: "k",
  hash: "h",
  image: "i",
  workdir: "/workspace",
  roots: ["/workspace", "/mnt/refs"],
  readOnlyWorkspace: false,
  mounts: [],
  hostDirsToCreate: [],
  runArgs: [],
};
const container: SandboxContainer = { engine: { command: "docker", version: "1" }, spec };

describe("resolveContainerPath", () => {
  it("keeps paths inside the mounted folders", () => {
    expect(resolveContainerPath(spec, "a/b.txt")).toBe("/workspace/a/b.txt");
    expect(resolveContainerPath(spec, "/mnt/refs/x")).toBe("/mnt/refs/x");
    expect(() => resolveContainerPath(spec, "../etc/passwd")).toThrow(/outside/);
    expect(() => resolveContainerPath(spec, "/etc/passwd")).toThrow(/outside/);
    expect(() => resolveContainerPath(spec, "/workspace/../mnt/refsx")).toThrow(/outside/);
    expect(() => resolveContainerPath(spec, "")).toThrow(/required/);
  });
});

function fakeExecutor(
  handler: (
    script: string,
    options: { args?: readonly string[]; input?: string },
  ) => ContainerCommandResult,
  readOnlyWorkspace = false,
) {
  const calls: { script: string; args?: readonly string[]; input?: string }[] = [];
  const manager = {
    exec: async (
      _c: SandboxContainer,
      script: string,
      options: { args?: readonly string[]; input?: string },
    ) => {
      calls.push({ script, args: options.args, input: options.input });
      return handler(script, options);
    },
  } as unknown as SandboxManager;
  const executor = createSandboxToolExecutor({
    manager,
    container: async () => ({
      ...container,
      spec: {
        ...spec,
        readOnlyWorkspace,
        roots: readOnlyWorkspace ? ["/agent", "/workspace"] : spec.roots,
        workdir: readOnlyWorkspace ? "/agent" : "/workspace",
      },
    }),
  });
  return { executor, calls };
}
const out = (stdout: string, exitCode = 0): ContainerCommandResult => ({
  stdout,
  stderr: "",
  exitCode,
});

describe("sandbox tool executor", () => {
  it("reads numbered lines through the container", async () => {
    const { executor, calls } = fakeExecutor(() => out("a\nb\nc"));
    const result = await executor.execute("read_file", { path: "f.txt", offset: 2, limit: 1 });
    expect(result.content).toContain("2\tb");
    expect(calls[0]?.args?.[0]).toBe("/workspace/f.txt");
  });

  it("edits by reading, replacing and writing back with stdin", async () => {
    const { executor, calls } = fakeExecutor((script) =>
      script.startsWith("head") ? out("hello world") : out(""),
    );
    const result = await executor.execute("edit_file", {
      path: "f",
      old_string: "world",
      new_string: "there",
    });
    expect(result.content).toMatch(/1 replacement/);
    expect(calls.at(-1)?.input).toBe("hello there");
  });

  it("refuses ambiguous edits and paths outside the sandbox before running anything", async () => {
    const { executor, calls } = fakeExecutor(() => out("x x"));
    await expect(
      executor.execute("edit_file", { path: "f", old_string: "x", new_string: "y" }),
    ).rejects.toThrow(/2 times/);
    const before = calls.length;
    await expect(
      executor.execute("write_file", { path: "/etc/cron.d/x", content: "" }),
    ).rejects.toThrow(/outside/);
    expect(calls.length).toBe(before);
  });

  it("refuses writes into a read-only workspace", async () => {
    const { executor } = fakeExecutor(() => out(""), true);
    await expect(executor.execute("write_file", { path: "a.txt", content: "x" })).rejects.toThrow(
      /read-only/,
    );
    await expect(
      executor.execute("write_file", { path: "/workspace/a.txt", content: "x" }),
    ).resolves.toBeTruthy();
  });

  it("runs shell commands and reports the exit code", async () => {
    const { executor } = fakeExecutor(() => out("boom", 2));
    const result = await executor.execute("sandbox_exec", { command: "false" });
    expect(result.isError).toBe(true);
    expect(result.content).toContain("[exit code 2]");
  });

  it("rejects unknown tools", async () => {
    const { executor } = fakeExecutor(() => out(""));
    await expect(executor.execute("rm_everything", {})).rejects.toThrow(/Unknown/);
  });
});
