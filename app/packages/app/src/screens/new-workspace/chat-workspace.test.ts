import { expect, it, vi } from "vitest";
import {
  WORKSPACE_REQUEST_KEY_CONFLICT,
  WorkspaceRequestKeyConflictError,
} from "@/composer/draft/creation-retry";
import { createChatWorkspace } from "./chat-workspace";

it("denies missing session capability before requesting host allocation", async () => {
  const createWorkspace = vi.fn();
  await expect(
    createChatWorkspace({ supported: false, createWorkspace, request: {} }),
  ).rejects.toThrow("CHAT_WORKSPACE_UNAVAILABLE");
  expect(createWorkspace).not.toHaveBeenCalled();
});

it("requests host-managed chat allocation without any caller-selected path or project", async () => {
  const createWorkspace = vi.fn().mockResolvedValue({
    workspace: { id: "chat-workspace" },
    agent: { id: "agent" },
    error: null,
  });
  const firstAgentContext = { prompt: "Help me explore an idea", attachments: [] };
  const onEvent = vi.fn();
  const agent = {
    config: { provider: "codex" as const, cwd: "" },
    initialPrompt: "Help me explore an idea",
  };
  const result = await createChatWorkspace({
    supported: true,
    createWorkspace,
    request: {
      idempotencyKey: "draft-id",
      agent,
      onEvent,
      firstAgentContext,
    },
  });
  expect(createWorkspace).toHaveBeenCalledExactlyOnceWith({
    source: { kind: "chat" },
    idempotencyKey: "draft-id",
    agent,
    onEvent,
    firstAgentContext,
  });
  expect(result).toEqual({ workspace: { id: "chat-workspace" }, agent: { id: "agent" } });
});

it("keeps raw host allocation failures out of the displayed error", async () => {
  const createWorkspace = vi
    .fn()
    .mockResolvedValue({ workspace: null, error: "private host path" });
  await expect(
    createChatWorkspace({ supported: true, createWorkspace, request: {} }),
  ).rejects.toThrow("CHAT_WORKSPACE_CREATE_FAILED: Couldn't prepare this chat. Try again.");
});

it("retries a request-key conflict once with a fresh key", async () => {
  const createWorkspace = vi
    .fn()
    .mockRejectedValueOnce(new Error(WORKSPACE_REQUEST_KEY_CONFLICT))
    .mockResolvedValueOnce({
      workspace: { id: "chat-workspace" },
      agent: { id: "new-agent" },
      error: null,
    });
  const onRequestKeyConflict = vi.fn(() => "fresh-request");

  await expect(
    createChatWorkspace({
      supported: true,
      createWorkspace,
      request: {
        idempotencyKey: "stale-request",
        agent: { config: { provider: "codex" as const, cwd: "" }, initialPrompt: "Fix this" },
      },
      onRequestKeyConflict,
    }),
  ).resolves.toEqual({
    workspace: { id: "chat-workspace" },
    agent: { id: "new-agent" },
  });
  expect(onRequestKeyConflict).toHaveBeenCalledExactlyOnceWith();
  expect(createWorkspace).toHaveBeenNthCalledWith(
    1,
    expect.objectContaining({ idempotencyKey: "stale-request" }),
  );
  expect(createWorkspace).toHaveBeenNthCalledWith(
    2,
    expect.objectContaining({ idempotencyKey: "fresh-request" }),
  );
});

it("explains an unrecovered request-key conflict without exposing the protocol code", async () => {
  await expect(
    createChatWorkspace({
      supported: true,
      createWorkspace: vi.fn().mockResolvedValue({
        workspace: null,
        error: WORKSPACE_REQUEST_KEY_CONFLICT,
      }),
      request: {},
    }),
  ).rejects.toMatchObject({
    name: "WorkspaceRequestKeyConflictError",
    code: WORKSPACE_REQUEST_KEY_CONFLICT,
    message: expect.not.stringContaining(WORKSPACE_REQUEST_KEY_CONFLICT),
  } satisfies Partial<WorkspaceRequestKeyConflictError>);
});
