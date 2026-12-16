// With the sandbox on and no Docker or Podman, every sandboxed tool refuses. None runs anywhere.
import { describe, expect, it, vi } from "vitest";
import { SandboxToolsConfigSchema } from "./config.js";
import { createSandboxToolsHost } from "./host.js";
import { SandboxManager } from "./manager.js";

describe("sandboxed tools with no container engine", () => {
  const run = vi.fn();
  const makeDir = vi.fn();
  const host = createSandboxToolsHost({
    home: "/h",
    readConfig: () => SandboxToolsConfigSchema.parse({ enabled: true, mode: "all" }),
    manager: new SandboxManager({
      home: "/h",
      runner: { run } as unknown as ConstructorParameters<typeof SandboxManager>[0]["runner"],
      detectEngine: async () => null,
      makeDir,
    }),
  });
  const session = { agentId: "a", sessionId: "a", isMain: true, workspaceDir: "/work" };

  it.each([
    ["read_file", { path: "notes.txt" }],
    ["list_files", { path: "." }],
    ["grep", { pattern: "x" }],
    ["write_file", { path: "notes.txt", content: "x" }],
    ["edit_file", { path: "notes.txt", old_string: "a", new_string: "b" }],
    ["sandbox_exec", { command: "ls" }],
  ])("%s says what is missing and runs nothing", async (name, input) => {
    const tools = host.forSession(session);
    expect(tools?.handles(name)).toBe(true);
    const outcome = await tools!.executeTool(name, input).then(
      (result) => ({ failed: result.isError === true, message: result.content }),
      (error: Error) => ({ failed: true, message: error.message }),
    );
    expect(outcome).toEqual({
      failed: true,
      message: "The sandbox needs Docker or Podman, and neither is running on this computer.",
    });
    expect(run).not.toHaveBeenCalled();
    expect(makeDir).not.toHaveBeenCalled();
  });
});
