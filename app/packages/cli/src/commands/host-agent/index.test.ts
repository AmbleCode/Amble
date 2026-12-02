import { afterEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
vi.mock("./owner-request.js", () => ({
  requestCrossHostAgent: vi.fn(async (_home, request) => ({
    ...request,
    status: "ok",
    createdWorkspaceId: "fresh",
  })),
  postCrossHostAgentOwner: vi.fn(),
}));
import { createHostAgentCommand } from "./index.js";
import { requestCrossHostAgent } from "./owner-request.js";

afterEach(() => vi.restoreAllMocks());
describe("host-agent workspace provisioning", () => {
  it("sends one exact native response and preserves the explicit outer retry UUID", async () => {
    vi.spyOn(process.stdout, "write").mockReturnValue(true);
    const requestId = randomUUID();
    const response = { behavior: "allow", updatedInput: { answers: { "Question 1": "Continue" } } };
    await createHostAgentCommand()
      .exitOverride()
      .parseAsync(
        [
          "respond",
          "worker",
          "permission-1",
          "--server",
          "mac",
          "--project",
          "project",
          "--workspace",
          "anchor",
          "--response",
          JSON.stringify(response),
          "--request-id",
          requestId,
          "--home",
          process.cwd(),
          "--json",
        ],
        { from: "user" },
      );
    expect(requestCrossHostAgent).toHaveBeenLastCalledWith(process.cwd(), {
      requestId,
      operation: "respond",
      serverId: "mac",
      projectId: "project",
      workspaceId: "anchor",
      agentId: "worker",
      permissionRequestId: "permission-1",
      response,
    });
  });
  it("requires an exact pending request argument and an explicit response instead of an all-requests action", () => {
    const root = createHostAgentCommand();
    const command = root.commands.find((child) => child.name() === "respond")!;
    command.exitOverride().configureOutput({ writeErr: () => undefined });
    expect(() =>
      command.parse(
        [
          "worker",
          "--server",
          "mac",
          "--project",
          "project",
          "--workspace",
          "anchor",
          "--response",
          '{"behavior":"deny"}',
        ],
        { from: "user" },
      ),
    ).toThrow("missing required argument");
    expect(command.options.some((option) => option.long === "--all")).toBe(false);
    expect(command.registeredArguments).toHaveLength(2);
  });
  it("reads pending request details only with the explicit inspect flag", async () => {
    vi.spyOn(process.stdout, "write").mockReturnValue(true);
    const args = [
      "inspect",
      "worker",
      "--server",
      "mac",
      "--project",
      "project",
      "--workspace",
      "anchor",
      "--home",
      process.cwd(),
      "--json",
    ];
    await createHostAgentCommand().exitOverride().parseAsync(args, { from: "user" });
    expect(vi.mocked(requestCrossHostAgent).mock.lastCall?.[1]).not.toHaveProperty(
      "includePendingRequests",
    );
    await createHostAgentCommand()
      .exitOverride()
      .parseAsync([...args, "--include-pending-requests"], { from: "user" });
    expect(requestCrossHostAgent).toHaveBeenLastCalledWith(
      process.cwd(),
      expect.objectContaining({
        operation: "inspect",
        agentId: "worker",
        includePendingRequests: true,
      }),
    );
  });
  it("preserves explicitly empty filters and send behavior for rejection by the request validator", async () => {
    vi.spyOn(process.stdout, "write").mockReturnValue(true);
    await createHostAgentCommand()
      .exitOverride()
      .parseAsync(["discover", "--server", "", "--home", process.cwd(), "--json"], {
        from: "user",
      });
    expect(requestCrossHostAgent).toHaveBeenLastCalledWith(
      process.cwd(),
      expect.objectContaining({ serverId: "" }),
    );
    await createHostAgentCommand()
      .exitOverride()
      .parseAsync(
        [
          "send",
          "worker",
          "Follow up",
          "--server",
          "mac",
          "--project",
          "project",
          "--workspace",
          "anchor",
          "--active-turn-behavior",
          "",
          "--home",
          process.cwd(),
          "--json",
        ],
        { from: "user" },
      );
    expect(requestCrossHostAgent).toHaveBeenLastCalledWith(
      process.cwd(),
      expect.objectContaining({ activeTurnBehavior: "" }),
    );
  });
  it("discovers without requiring the user to name a host, project or agent", async () => {
    vi.spyOn(process.stdout, "write").mockReturnValue(true);
    await createHostAgentCommand()
      .exitOverride()
      .parseAsync(["discover", "--home", process.cwd(), "--json"], { from: "user" });
    expect(requestCrossHostAgent).toHaveBeenLastCalledWith(process.cwd(), {
      requestId: expect.any(String),
      operation: "discover",
    });
  });
  it("passes explicit runtime preferences when creating a remote agent", async () => {
    vi.spyOn(process.stdout, "write").mockReturnValue(true);
    await createHostAgentCommand()
      .exitOverride()
      .parseAsync(
        [
          "create",
          "Fix native input",
          "--server",
          "mac",
          "--project",
          "project",
          "--workspace",
          "anchor",
          "--provider",
          "codex",
          "--model",
          "gpt-6.1-sol",
          "--mode",
          "full-access",
          "--thinking",
          "xhigh",
          "--title",
          "Native input",
          "--home",
          process.cwd(),
          "--json",
        ],
        { from: "user" },
      );
    expect(requestCrossHostAgent).toHaveBeenLastCalledWith(
      process.cwd(),
      expect.objectContaining({
        operation: "create",
        title: "Native input",
        settings: { model: "gpt-6.1-sol", modeId: "full-access", thinkingOptionId: "xhigh" },
      }),
    );
  });
  it("dispatches a fresh workspace without an existing agent or a caller-selected path", async () => {
    vi.spyOn(process.stdout, "write").mockReturnValue(true);
    const requestId = randomUUID();
    const command = createHostAgentCommand().exitOverride();
    await command.parseAsync(
      [
        "create-workspace",
        "--server",
        "mac",
        "--project",
        "project",
        "--workspace",
        "anchor",
        "--title",
        "Native input check",
        "--new-branch",
        "checks/input",
        "--base",
        "main",
        "--request-id",
        requestId,
        "--home",
        process.cwd(),
        "--json",
      ],
      { from: "user" },
    );
    expect(requestCrossHostAgent).toHaveBeenLastCalledWith(process.cwd(), {
      requestId,
      operation: "create_workspace",
      serverId: "mac",
      projectId: "project",
      workspaceId: "anchor",
      workspaceOptions: {
        title: "Native input check",
        branchName: "checks/input",
        baseBranch: "main",
      },
    });
  });
  it("keeps existing agent commands and requires a project workspace for provisioning", () => {
    const command = createHostAgentCommand();
    expect(command.commands.map((child) => child.name())).toEqual(
      expect.arrayContaining(["inspect", "send", "create", "wait", "cancel", "create-workspace"]),
    );
    const create = command.commands.find((child) => child.name() === "create-workspace")!;
    create.exitOverride().configureOutput({ writeErr: () => undefined });
    expect(() => create.parse([], { from: "user" })).toThrow("required option");
    expect(create.registeredArguments).toHaveLength(0);
    expect(create.options.some((option) => option.long === "--path")).toBe(false);
  });
});
