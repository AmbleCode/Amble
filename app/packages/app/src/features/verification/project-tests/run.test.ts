import { describe, expect, it, vi } from "vitest";
import { detectTestCommand } from "./detect";
import { PROJECT_TESTS_TERMINAL_NAME, runProjectTests } from "./run";

const declared = detectTestCommand('{"scripts":{"test":"vitest run"}}')!;

describe("runProjectTests", () => {
  it("opens the Tests terminal with the declared command in the workspace", async () => {
    const terminal = { id: "terminal-1" };
    const createTerminal = vi.fn().mockResolvedValue({ terminal });
    await expect(
      runProjectTests({
        client: { createTerminal },
        cwd: "/project",
        workspaceId: "workspace-1",
        declared,
      }),
    ).resolves.toBe(terminal);
    expect(createTerminal).toHaveBeenCalledExactlyOnceWith(
      "/project",
      PROJECT_TESTS_TERMINAL_NAME,
      undefined,
      { command: "npm", args: ["test"], workspaceId: "workspace-1" },
    );
  });

  it("surfaces the daemon refusal instead of a synthetic terminal", async () => {
    const createTerminal = vi.fn().mockResolvedValue({ error: "TERMINAL_LIMIT" });
    await expect(
      runProjectTests({
        client: { createTerminal },
        cwd: "/project",
        workspaceId: "workspace-1",
        declared,
      }),
    ).rejects.toThrow("TERMINAL_LIMIT");
  });

  it("rejects an empty response with a stable code", async () => {
    const createTerminal = vi.fn().mockResolvedValue({});
    await expect(
      runProjectTests({
        client: { createTerminal },
        cwd: "/project",
        workspaceId: "workspace-1",
        declared,
      }),
    ).rejects.toThrow("PROJECT_TESTS_TERMINAL_UNAVAILABLE");
  });
});
