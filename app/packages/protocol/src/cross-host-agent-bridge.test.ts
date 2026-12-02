import { describe, expect, it } from "vitest";
import { SendAgentMessageRequestSchema } from "./messages.js";
import {
  CrossHostAgentRequestSchema,
  CrossHostAgentResultSchema,
  CrossHostAgentPermissionResponseSchema,
  CrossHostAgentGrantSchema,
} from "./cross-host-agent-bridge.js";

const request = {
  requestId: "be6e63d1-ea15-4a85-a474-088eeb2ef6c0",
  operation: "create_workspace",
  serverId: "mac",
  projectId: "project",
  workspaceId: "existing-project-workspace",
};

describe("cross-host workspace creation contract", () => {
  it("adds exact permission responses as a distinct write without changing old request serialization", () => {
    const respond = {
      ...request,
      operation: "respond",
      agentId: "worker",
      permissionRequestId: "permission-1",
      response: { behavior: "allow", updatedInput: { answers: { Target: "Mac" } } },
    };
    expect(CrossHostAgentRequestSchema.parse(respond)).toEqual(respond);
    for (const invalid of [
      { agentId: undefined },
      { permissionRequestId: undefined },
      { response: undefined },
      { operation: "inspect" },
      { operation: "send", prompt: "Continue" },
    ])
      expect(CrossHostAgentRequestSchema.safeParse({ ...respond, ...invalid }).success).toBe(false);
    expect(CrossHostAgentRequestSchema.parse(request)).toEqual(request);
    const { operation: _operation, ...scope } = request;
    expect(CrossHostAgentResultSchema.parse({ ...scope, status: "ok" })).not.toHaveProperty(
      "permissionRequestId",
    );
    expect(
      CrossHostAgentResultSchema.safeParse({
        ...scope,
        status: "ok",
        permissionRequestId: "permission-1",
      }).success,
    ).toBe(false);
    expect(
      CrossHostAgentResultSchema.parse({
        ...scope,
        status: "ok",
        agentId: "worker",
        permissionRequestId: "permission-1",
      }),
    ).toHaveProperty("permissionRequestId", "permission-1");
    expect(
      CrossHostAgentGrantSchema.parse({
        callerAgentId: "caller",
        sourceWorkspaceId: "source",
        serverId: "mac",
        projectId: "project",
        workspaceId: "workspace",
        operations: ["inspect", "wait", "send", "cancel", "create", "create_workspace", "respond"],
        expiresAt: 1,
      }).operations,
    ).toHaveLength(7);
  });
  it("bounds responses and prohibits rule patches, arbitrary input edits and malformed answers", () => {
    for (const response of [
      { behavior: "allow", updatedPermissions: [{ rule: "any" }] },
      { behavior: "allow", updatedInput: { command: "replace the command" } },
      { behavior: "allow", updatedInput: { answers: { Target: ["Mac", "Windows"] } } },
      { behavior: "allow", updatedInput: { answers: {} } },
      { behavior: "allow", updatedInput: { answers: { Target: "x".repeat(2001) } } },
      {
        behavior: "allow",
        updatedInput: {
          answers: Object.fromEntries(Array.from({ length: 33 }, (_, i) => [String(i), "answer"])),
        },
      },
      {
        behavior: "allow",
        updatedInput: {
          answers: Object.fromEntries(
            Array.from({ length: 5 }, (_, i) => [String(i), "x".repeat(2000)]),
          ),
        },
      },
      { behavior: "deny", updatedInput: { answers: { Target: "Mac" } } },
      { behavior: "allow", selectedActionId: "x".repeat(513) },
    ])
      expect(CrossHostAgentPermissionResponseSchema.safeParse(response).success).toBe(false);
    expect(CrossHostAgentPermissionResponseSchema.parse({ behavior: "deny" })).not.toHaveProperty(
      "interrupt",
    );
    expect(
      CrossHostAgentPermissionResponseSchema.parse({
        behavior: "allow",
        updatedInput: { answers: { Optional: "" } },
      }),
    ).toHaveProperty("updatedInput.answers.Optional", "");
  });
  it("opts into normalized pending requests only for exact inspect, preserving legacy requests", () => {
    const inspect = { ...request, operation: "inspect", agentId: "worker" };
    expect(CrossHostAgentRequestSchema.parse(inspect)).not.toHaveProperty("includePendingRequests");
    expect(
      CrossHostAgentRequestSchema.parse({ ...inspect, includePendingRequests: true }),
    ).toHaveProperty("includePendingRequests", true);
    for (const operation of ["send", "wait", "cancel", "create", "create_workspace", "discover"])
      expect(
        CrossHostAgentRequestSchema.safeParse({
          ...inspect,
          operation,
          includePendingRequests: true,
          prompt: "Work",
          provider: "codex",
        }).success,
      ).toBe(false);
    const { operation: _operation, ...scope } = inspect;
    const pending = {
      ...scope,
      status: "ok",
      pendingRequestCount: 1,
      pendingRequestsTruncated: false,
      pendingRequests: [
        {
          truncated: false,
          request: {
            id: "permission-async",
            provider: "codex",
            name: "request_user_input_async",
            kind: "question",
            input: {
              questions: [
                {
                  id: "0",
                  header: "Question 1",
                  question: "Which target?",
                  options: [{ label: "iPhone" }],
                },
              ],
            },
          },
        },
      ],
    };
    expect(CrossHostAgentResultSchema.parse(pending)).toEqual(pending);
    expect(
      CrossHostAgentResultSchema.safeParse({
        ...pending,
        pendingRequests: Array(17).fill(pending.pendingRequests[0]),
      }).success,
    ).toBe(false);
    expect(
      CrossHostAgentResultSchema.safeParse({ ...pending, pendingRequestCount: -1 }).success,
    ).toBe(false);
    for (const invalid of [
      { pendingRequestCount: undefined },
      { pendingRequestsTruncated: undefined },
      { pendingRequestCount: 0 },
      { pendingRequestCount: 2 },
      { status: "denied" },
      { pendingRequests: [{ ...pending.pendingRequests[0], truncated: true }] },
      {
        pendingRequests: [
          {
            ...pending.pendingRequests[0],
            request: { ...pending.pendingRequests[0].request, input: { value: "x".repeat(8_100) } },
          },
        ],
      },
    ])
      expect(CrossHostAgentResultSchema.safeParse({ ...pending, ...invalid }).success).toBe(false);
  });
  it("makes safe targeted message dispatch additive to existing send requests", () => {
    const message = {
      type: "send_agent_message_request",
      requestId: "request",
      agentId: "worker",
      text: "Follow up",
    };
    expect(SendAgentMessageRequestSchema.parse(message)).not.toHaveProperty("safeFollowup");
    expect(
      SendAgentMessageRequestSchema.parse({ ...message, safeFollowup: true }).safeFollowup,
    ).toBe(true);
    expect(
      SendAgentMessageRequestSchema.safeParse({ ...message, safeFollowup: false }).success,
    ).toBe(false);
  });
  it("discovers without target IDs while retaining exact identity requirements for existing operations", () => {
    const discover = { requestId: request.requestId, operation: "discover" };
    expect(CrossHostAgentRequestSchema.parse(discover)).toEqual(discover);
    for (const operation of ["inspect", "send", "create", "wait", "cancel", "create_workspace"])
      expect(CrossHostAgentRequestSchema.safeParse({ ...discover, operation }).success).toBe(false);
    for (const invalid of [
      { prompt: "work" },
      { provider: "codex" },
      { workspaceOptions: {} },
      { projectId: "project" },
      { agentCursor: "cursor" },
      { workspaceId: "workspace", serverId: "mac" },
      { serverId: "mac", hostOffset: 1 },
      { limit: 101 },
      { includeBackground: "yes" },
    ])
      expect(CrossHostAgentRequestSchema.safeParse({ ...discover, ...invalid }).success).toBe(
        false,
      );
  });
  it("keeps discovery responses bounded and separate from target operations", () => {
    const result = {
      requestId: request.requestId,
      operation: "discover",
      status: "ok",
      hosts: [],
      hasMoreHosts: false,
    };
    expect(CrossHostAgentResultSchema.parse(result)).toEqual(result);
    expect(CrossHostAgentResultSchema.safeParse({ ...result, operation: undefined }).success).toBe(
      false,
    );
    expect(CrossHostAgentResultSchema.safeParse({ ...result, hosts: undefined }).success).toBe(
      false,
    );
    expect(
      CrossHostAgentResultSchema.safeParse({ requestId: request.requestId, status: "ok" }).success,
    ).toBe(false);
  });
  it("carries launch preferences and explicit send behavior only on their owning operations", () => {
    const settings = { model: "gpt-6.1-sol", modeId: "full-access", thinkingOptionId: "xhigh" };
    expect(
      CrossHostAgentRequestSchema.safeParse({
        ...request,
        operation: "create",
        provider: "codex",
        prompt: "Work",
        title: "Native input",
        settings,
      }).success,
    ).toBe(true);
    expect(CrossHostAgentRequestSchema.safeParse({ ...request, settings }).success).toBe(false);
    expect(
      CrossHostAgentRequestSchema.safeParse({
        ...request,
        operation: "send",
        agentId: "worker",
        prompt: "Continue",
        activeTurnBehavior: "steer",
      }).success,
    ).toBe(true);
    expect(
      CrossHostAgentRequestSchema.safeParse({ ...request, activeTurnBehavior: "steer" }).success,
    ).toBe(false);
  });
  it("needs an approved project workspace but no existing agent", () => {
    expect(CrossHostAgentRequestSchema.parse(request)).toEqual(request);
    expect(
      CrossHostAgentRequestSchema.safeParse({ ...request, workspaceId: undefined }).success,
    ).toBe(false);
  });
  it("accepts bounded worktree choices and rejects caller-supplied filesystem paths", () => {
    expect(
      CrossHostAgentRequestSchema.safeParse({
        ...request,
        workspaceOptions: { title: "Input check", baseBranch: "refs/heads/main" },
      }).success,
    ).toBe(true);
    expect(
      CrossHostAgentRequestSchema.safeParse({
        ...request,
        workspaceOptions: { path: "/another/project" },
      }).success,
    ).toBe(false);
    expect(
      CrossHostAgentRequestSchema.safeParse({
        ...request,
        workspaceOptions: { title: "x".repeat(201) },
      }).success,
    ).toBe(false);
    expect(
      CrossHostAgentRequestSchema.safeParse({
        ...request,
        operation: "inspect",
        agentId: "agent",
        workspaceOptions: {},
      }).success,
    ).toBe(false);
  });
  it("preserves legacy agent requests and distinguishes the new workspace from its anchor", () => {
    expect(
      CrossHostAgentRequestSchema.safeParse({
        ...request,
        operation: "create",
        prompt: "Check input",
        provider: "claude/opus",
      }).success,
    ).toBe(true);
    const { operation: _operation, ...scope } = request;
    expect(
      CrossHostAgentResultSchema.parse({ ...scope, status: "ok", createdWorkspaceId: "fresh" })
        .createdWorkspaceId,
    ).toBe("fresh");
  });
});
