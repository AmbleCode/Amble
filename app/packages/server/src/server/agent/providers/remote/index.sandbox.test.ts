import { describe, expect, test, vi } from "vitest";

import type { HarnessWorkspaceToolResult } from "./harness/workspace-tools.js";
import { RemoteAgentClient } from "./index.js";
import type { SandboxToolsHost } from "../../../../features/safety/sandbox-tools/index.js";

const hostResult: HarnessWorkspaceToolResult = {
  content: "host",
  detail: { type: "plain_text", text: "host" },
};
const boxResult: HarnessWorkspaceToolResult = {
  content: "box",
  detail: { type: "plain_text", text: "box" },
};

function setup(sandboxed: boolean) {
  const complete = vi
    .fn()
    .mockResolvedValueOnce({
      text: "",
      toolCalls: [
        { id: "1", name: "read_file", arguments: '{"path":"a"}' },
        { id: "2", name: "sandbox_exec", arguments: '{"command":"ls"}' },
      ],
    })
    .mockResolvedValueOnce({ text: "done", toolCalls: [] });
  const bindingExecute = vi.fn(async () => hostResult);
  const sandboxExecute = vi.fn(async () => boxResult);
  const forSession = vi.fn(() =>
    sandboxed
      ? {
          replacesHostTerminals: true as const,
          extraToolDefinitions: () => [
            { name: "sandbox_exec", description: "x", parameters: { type: "object" } },
          ],
          handles: (name: string) => name === "read_file" || name === "sandbox_exec",
          executeTool: sandboxExecute,
        }
      : null,
  );
  const client = new RemoteAgentClient({
    models: [{ id: "m", provider: "remote-agent", label: "M" }],
    binding: {
      assertActive: vi.fn(),
      toolDefinitions: () => [
        { name: "read_file", description: "r", parameters: { type: "object" } },
      ],
      executeTool: bindingExecute,
      complete,
    },
    sandboxTools: { forSession, manager: {} } as unknown as SandboxToolsHost,
  });
  return { client, complete, bindingExecute, sandboxExecute, forSession };
}

describe("remote harness with sandboxed tools", () => {
  test("runs file and shell tools in the container and offers the container shell", async () => {
    const { client, complete, bindingExecute, sandboxExecute, forSession } = setup(true);
    const session = await client.createSession(
      { provider: "remote-agent", model: "m", cwd: "/work", modeId: "auto" },
      { agentId: "bot-1", owner: { kind: "daemon", daemonId: "d", executionId: "e" } },
    );
    await session.run("go");
    expect(forSession).toHaveBeenCalledWith(
      expect.objectContaining({ agentId: "bot-1", isMain: false, workspaceDir: "/work" }),
    );
    expect(complete.mock.calls[0]?.[0].tools.map((t: { name: string }) => t.name)).toContain(
      "sandbox_exec",
    );
    expect(sandboxExecute).toHaveBeenCalledTimes(2);
    expect(bindingExecute).not.toHaveBeenCalled();
    await session.close();
  });

  test("leaves a session alone when the sandbox does not apply", async () => {
    const { client, bindingExecute, sandboxExecute, forSession } = setup(false);
    const session = await client.createSession(
      { provider: "remote-agent", model: "m", cwd: "/work", modeId: "auto" },
      { agentId: "me" },
    );
    await session.run("go").catch(() => undefined);
    expect(forSession).toHaveBeenCalledWith(expect.objectContaining({ isMain: true }));
    expect(sandboxExecute).not.toHaveBeenCalled();
    expect(bindingExecute).toHaveBeenCalled();
    await session.close();
  });
});
