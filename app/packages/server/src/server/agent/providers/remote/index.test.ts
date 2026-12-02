import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test, vi } from "vitest";

import type { HarnessToolDefinition } from "./harness/vendor-client.js";
import type { HarnessWorkspaceToolResult } from "./harness/workspace-tools.js";
import { RemoteAgentClient } from "./index.js";
import {
  RemoteContextStore,
  REMOTE_CONTEXT_HANDLE_KIND,
} from "../../../../features/models/remote-models/index.js";

const tool: HarnessToolDefinition = {
  name: "read_file",
  description: "read",
  parameters: { type: "object" },
};

function binding(
  overrides: Partial<ConstructorParameters<typeof RemoteAgentClient>[0]["binding"]> = {},
) {
  const result: HarnessWorkspaceToolResult = {
    content: "ok",
    detail: { type: "plain_text", text: "ok" },
  };
  return {
    assertActive: vi.fn(),
    toolDefinitions: vi.fn(() => [tool]),
    executeTool: vi.fn(async () => result),
    complete: vi.fn(async () => ({ text: "done" })),
    ...overrides,
  };
}

describe("RemoteAgentClient", () => {
  test.each(["amble_tools", "amble_call"])(
    "%s rechecks the pinned recipient after awaited native-owner authorization",
    async (name) => {
      const root = await mkdtemp(join(tmpdir(), "amble-native-recipient-"));
      let generation = 1,
        pinned = 0,
        iteration = 0;
      let release!: () => void;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      const authorizeNativeOwner = vi.fn(async () => {
        await held;
      });
      const assertRecipientActive = async () => {
        if (generation !== pinned) throw new Error("MAC_APP_STORE_RECIPIENT_CONSENT_REQUIRED");
      };
      const getTool = vi.fn(() => ({
        name: "create_agent",
        description: "Fixture",
        handler: async () => ({ content: [] }),
      }));
      const executeTool = vi.fn(async () => ({ content: [{ type: "text", text: "created" }] }));
      const source = binding({
        beginRecipientTurn: async () => {
          pinned = generation;
          iteration = 0;
          return () => {};
        },
        assertRecipientActive,
        complete: vi.fn(async () => {
          await assertRecipientActive();
          return iteration++ === 0
            ? {
                text: "",
                toolCalls: [
                  {
                    id: "native",
                    name,
                    arguments: JSON.stringify(
                      name === "amble_call"
                        ? { name: "create_agent", arguments: {} }
                        : { name: "create_agent" },
                    ),
                  },
                ],
              }
            : { text: "done" };
        }),
      });
      const client = new RemoteAgentClient({
        models: [{ id: "m", provider: "remote-agent", label: "M" }],
        binding: source,
        contextAuthority: { authorize: async () => undefined, authorizeNativeOwner },
      });
      const session = await client.createSession(
        { provider: client.provider, cwd: root, modeId: "auto" },
        {
          agentId: "native-agent",
          workspaceId: "native-workspace",
          paseoTools: { tools: new Map(), getTool, executeTool },
        },
      );
      try {
        const pending = expect(session.run("first")).rejects.toThrow(
          "MAC_APP_STORE_RECIPIENT_CONSENT_REQUIRED",
        );
        await vi.waitFor(() => expect(authorizeNativeOwner).toHaveBeenCalledOnce());
        generation += 2; // Withdraw/regrant without relying on the polling AbortSignal.
        release();
        await pending;
        expect(getTool).not.toHaveBeenCalled();
        expect(executeTool).not.toHaveBeenCalled();
        expect((await session.run("new explicit turn")).finalText).toBe("done");
        expect(getTool).toHaveBeenCalled();
        expect(executeTool).toHaveBeenCalledTimes(name === "amble_call" ? 1 : 0);
      } finally {
        release();
        await session.close();
        await rm(root, { recursive: true, force: true });
      }
    },
  );

  test.each(["create_terminal", "send_terminal_keys"])(
    "%s rechecks the pinned recipient after awaited terminal authorization",
    async (name) => {
      const root = await mkdtemp(join(tmpdir(), "amble-terminal-recipient-"));
      let generation = 1,
        pinned = 0,
        iteration = 0,
        holdNext = false,
        waiting = false;
      let requested = "create_terminal";
      let release!: () => void;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      const assertRecipientActive = async () => {
        if (generation !== pinned) throw new Error("MAC_APP_STORE_RECIPIENT_CONSENT_REQUIRED");
      };
      const send = vi.fn();
      const terminal = {
        id: "owned",
        workspaceId: "workspace",
        cwd: root,
        name: "Work",
        send,
        getReplayPreamble: () => "",
      };
      const createTerminal = vi.fn(async () => terminal);
      const source = binding({
        beginRecipientTurn: async () => {
          pinned = generation;
          iteration = 0;
          return () => {};
        },
        assertRecipientActive,
        complete: vi.fn(async () => {
          await assertRecipientActive();
          return iteration++ === 0
            ? {
                text: "",
                toolCalls: [
                  {
                    id: "terminal",
                    name: requested,
                    arguments: JSON.stringify(
                      requested === "send_terminal_keys"
                        ? { terminalId: "owned", keys: "hello", literal: true }
                        : {},
                    ),
                  },
                ],
              }
            : { text: "done" };
        }),
      });
      const client = new RemoteAgentClient({
        models: [{ id: "m", provider: "remote-agent", label: "M" }],
        binding: source,
        terminalHost: {
          async authorize() {
            if (holdNext) {
              holdNext = false;
              waiting = true;
              await held;
            }
          },
          manager: {
            createTerminal,
            getTerminal: () => terminal,
            getTerminals: async () => [terminal],
            captureTerminal: async () => ({ lines: [], totalLines: 0 }),
            killTerminalAndWait: async () => undefined,
          } as never,
          registerAgentSession: () => () => {},
          revokeAgent: async () => undefined,
        },
      });
      const session = await client.createSession(
        { provider: client.provider, cwd: root, modeId: "auto" },
        { agentId: "agent", workspaceId: "workspace" },
      );
      try {
        if (name === "send_terminal_keys") await session.run("prepare an owned terminal");
        createTerminal.mockClear();
        requested = name;
        holdNext = true;
        const pending = expect(session.run("first")).rejects.toThrow(
          "MAC_APP_STORE_RECIPIENT_CONSENT_REQUIRED",
        );
        await vi.waitFor(() => expect(waiting).toBe(true));
        generation += 2;
        release();
        await pending;
        expect(createTerminal).not.toHaveBeenCalled();
        expect(send).not.toHaveBeenCalled();
        expect((await session.run("new explicit turn")).finalText).toBe("done");
        expect(createTerminal).toHaveBeenCalledTimes(name === "create_terminal" ? 1 : 0);
        expect(send).toHaveBeenCalledTimes(name === "send_terminal_keys" ? 1 : 0);
      } finally {
        release();
        await session.close();
        await rm(root, { recursive: true, force: true });
      }
    },
  );

  test("async recipient withdrawal suppresses final output after completion", async () => {
    const source = binding({
      complete: vi.fn(async () => ({ text: "PRIVATE_WITHDRAWN_REPLY" })),
      assertRecipientActive: async () => {
        throw new Error("MAC_APP_STORE_RECIPIENT_CONSENT_REQUIRED");
      },
    });
    const client = new RemoteAgentClient({
      models: [{ id: "m", provider: "remote-agent", label: "M" }],
      binding: source,
    });
    const session = await client.createSession({ provider: client.provider, model: "m", cwd: "/" });
    const events: unknown[] = [];
    session.subscribe((event) => events.push(event));
    await expect(session.run("inspect")).rejects.toThrow(
      "MAC_APP_STORE_RECIPIENT_CONSENT_REQUIRED",
    );
    expect(JSON.stringify(events)).not.toContain("PRIVATE_WITHDRAWN_REPLY");
    expect(events).not.toContainEqual(expect.objectContaining({ type: "turn_completed" }));
    await session.close();
  });
  test("feeds an unsupported unadvertised tool back without ending the turn", async () => {
    const source = binding({
      complete: vi
        .fn()
        .mockResolvedValueOnce({
          text: "",
          toolCalls: [{ id: "invented", name: "line_from_file", arguments: "{}" }],
        })
        .mockResolvedValueOnce({ text: "recovered", toolCalls: [] }),
      executeTool: vi.fn(async () => {
        throw new Error("REMOTE_TOOL_UNSUPPORTED");
      }),
    });
    const client = new RemoteAgentClient({
      models: [{ id: "m", provider: "remote-agent", label: "M" }],
      binding: source,
    });
    const session = await client.createSession({ provider: "remote-agent", model: "m", cwd: "/" });
    expect((await session.run("read the file")).finalText).toBe("recovered");
    const messages = source.complete.mock.calls[1]?.[0].messages;
    expect(messages).toContainEqual({
      role: "tool",
      content: "REMOTE_TOOL_UNSUPPORTED",
      toolCallId: expect.any(String),
    });
    expect(JSON.stringify(messages)).not.toContain("vendorToolCallId");
    expect(JSON.stringify(messages)).not.toContain("vendorId");
    expect(messages?.find((message) => message.role === "assistant")?.toolCalls?.[0]?.id).toBe(
      messages?.find((message) => message.role === "tool")?.toolCallId,
    );
    expect(source.executeTool).toHaveBeenCalledOnce();
    await session.close();
  });

  test("reopens completed context with a stable handle, fresh instructions and no tool replay", async () => {
    const root = await mkdtemp(join(tmpdir(), "amble-remote-resume-"));
    try {
      const provider = "remote-1234567890abcdef12345678";
      const launchContext = {
        agentId: "agent-1",
        workspaceId: "workspace-1",
        owner: { kind: "device" as const, principalId: "principal-1" },
      };
      const contextStore = new RemoteContextStore(root);
      const contextAuthority = { authorize: vi.fn(async () => undefined) };
      const source = binding({
        complete: vi
          .fn()
          .mockResolvedValueOnce({
            text: "",
            toolCalls: [{ id: "source-call-1", name: "read_file", arguments: "{}" }],
          })
          .mockResolvedValueOnce({ text: "first answer" })
          .mockResolvedValueOnce({ text: "second answer" }),
      });
      const client = new RemoteAgentClient({
        provider,
        models: [{ id: "m", provider, label: "M" }],
        binding: source,
        contextStore,
        contextAuthority,
      });
      const first = await client.createSession(
        { provider, cwd: root, model: "m", modeId: "plan", systemPrompt: "old instructions" },
        launchContext,
      );
      expect((await first.run("inspect")).finalText).toBe("first answer");
      const handle = first.describePersistence();
      expect(handle).toMatchObject({ provider, sessionId: expect.any(String) });
      await first.close();

      const restarted = new RemoteAgentClient({
        provider,
        models: [{ id: "m", provider, label: "M" }],
        binding: source,
        contextStore: new RemoteContextStore(root),
        contextAuthority,
      });
      const second = await restarted.resumeSession(
        handle!,
        { cwd: root, model: "m", modeId: "plan", systemPrompt: "current instructions" },
        launchContext,
      );
      expect(second.id).toBe(first.id);
      const restored = [];
      for await (const event of second.streamHistory()) restored.push(event);
      expect(
        restored.some((event) => event.type === "timeline" && event.item.type === "user_message"),
      ).toBe(true);
      expect((await second.run("continue")).finalText).toBe("second answer");
      const messages = source.complete.mock.calls[2][0].messages;
      expect(messages[0]).toEqual({
        role: "system",
        content: expect.stringMatching(/\n\ncurrent instructions$/),
      });
      expect(messages[0].content).toContain("Tool availability is not permission");
      expect(JSON.stringify(messages)).not.toContain("old instructions");
      const assistantCall = messages.find(
        (message: { role: string; toolCalls?: unknown[] }) =>
          message.role === "assistant" && message.toolCalls?.length,
      )?.toolCalls?.[0];
      const toolResult = messages.find((message: { role: string }) => message.role === "tool");
      expect(toolResult?.toolCallId).toBe(assistantCall?.id);
      expect(source.executeTool).toHaveBeenCalledTimes(1);
      await second.close();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("an uncertain tool turn prompts inspection and is never replayed automatically", async () => {
    const root = await mkdtemp(join(tmpdir(), "amble-remote-interrupted-"));
    try {
      const provider = "remote-1234567890abcdef12345678";
      const contextStore = new RemoteContextStore(root);
      const identity = {
        agentId: "agent-2",
        provider,
        cwd: root,
        workspaceId: "workspace-2",
        owner: null,
      };
      const checkpoint = await contextStore.create(identity);
      await checkpoint.beginTurn("edit a file");
      await checkpoint.beforeTool({ callId: "pending-call", name: "edit_file" });
      const source = binding();
      const client = new RemoteAgentClient({
        provider,
        models: [{ id: "m", provider, label: "M" }],
        binding: source,
        contextStore,
        contextAuthority: { authorize: async () => undefined },
      });
      const session = await client.resumeSession(
        { provider, sessionId: checkpoint.sessionId, nativeHandle: REMOTE_CONTEXT_HANDLE_KIND },
        { cwd: root, model: "m" },
        { agentId: identity.agentId, workspaceId: identity.workspaceId },
      );
      expect(source.complete).not.toHaveBeenCalled();
      expect(source.executeTool).not.toHaveBeenCalled();
      await session.run("inspect the current state");
      const messages = source.complete.mock.calls[0][0].messages;
      expect(
        messages.some(
          (message: { role: string; content: string }) =>
            message.role === "system" &&
            message.content.includes("A tool may have changed the project"),
        ),
      ).toBe(true);
      expect(
        messages.some(
          (message: { role: string; content: string }) =>
            message.role === "user" && message.content === "edit a file",
        ),
      ).toBe(false);
      expect(source.executeTool).not.toHaveBeenCalled();
      await session.close();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("a completed edit remains visibly completed when later inference fails, without replaying it", async () => {
    const root = await mkdtemp(join(tmpdir(), "amble-remote-partial-"));
    try {
      const provider = "remote-computer";
      const contextStore = new RemoteContextStore(root);
      const source = binding({
        complete: vi
          .fn()
          .mockResolvedValueOnce({
            text: "",
            toolCalls: [{ id: "source-1", name: "edit_file", arguments: "{}" }],
          })
          .mockRejectedValueOnce(new Error("source failed"))
          .mockResolvedValueOnce({ text: "inspected" }),
      });
      const client = new RemoteAgentClient({
        provider,
        models: [{ id: "m", provider, label: "M" }],
        binding: source,
        contextStore,
        contextAuthority: { authorize: async () => undefined },
      });
      const launchContext = { agentId: "agent-partial", workspaceId: "workspace-partial" };
      const first = await client.createSession(
        { provider, cwd: root, model: "m", modeId: "auto" },
        launchContext,
      );
      await expect(first.run("edit then answer")).rejects.toThrow("source failed");
      expect(source.executeTool).toHaveBeenCalledTimes(1);
      const handle = first.describePersistence()!;
      await first.close();
      const second = await client.resumeSession(
        handle,
        { cwd: root, model: "m", modeId: "auto" },
        launchContext,
      );
      const replay = [];
      for await (const event of second.streamHistory()) replay.push(event);
      expect(replay).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            item: expect.objectContaining({
              type: "tool_call",
              status: "completed",
              detail: expect.objectContaining({ text: "ok" }),
            }),
          }),
          expect.objectContaining({
            item: expect.objectContaining({ type: "notification", level: "warning" }),
          }),
        ]),
      );
      await second.run("inspect current state");
      const resumedMessages = source.complete.mock.calls[2][0].messages;
      expect(
        resumedMessages.some(
          (message: { role: string; content: string }) =>
            message.role === "user" && message.content === "edit then answer",
        ),
      ).toBe(false);
      expect(JSON.stringify(resumedMessages)).toContain("may have changed the project");
      expect(source.executeTool).toHaveBeenCalledTimes(1);
      await second.close();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("reopened history keeps a failed tool failed after the assistant's successful conclusion", async () => {
    const root = await mkdtemp(join(tmpdir(), "amble-remote-failed-tool-"));
    try {
      const provider = "remote-computer";
      const source = binding({
        complete: vi
          .fn()
          .mockResolvedValueOnce({
            text: "",
            toolCalls: [{ id: "source-1", name: "read_file", arguments: "{}" }],
          })
          .mockResolvedValueOnce({ text: "The read failed; please check the path." }),
        executeTool: vi.fn(async () => {
          throw new Error("FILE_MISSING");
        }),
      });
      const client = new RemoteAgentClient({
        provider,
        models: [{ id: "m", provider, label: "M" }],
        binding: source,
        contextStore: new RemoteContextStore(root),
        contextAuthority: { authorize: async () => undefined },
      });
      const launchContext = { agentId: "agent-failed-tool", workspaceId: "workspace-1" };
      const first = await client.createSession(
        { provider, cwd: root, model: "m", modeId: "plan" },
        launchContext,
      );
      await first.run("read missing file");
      const handle = first.describePersistence()!;
      await first.close();
      const second = await client.resumeSession(handle, { cwd: root, model: "m" }, launchContext);
      const items = [];
      for await (const event of second.streamHistory())
        if (event.type === "timeline") items.push(event.item);
      expect(items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: "tool_call",
            status: "failed",
            error: "FILE_MISSING",
            detail: expect.objectContaining({ text: "FILE_MISSING" }),
          }),
          expect.objectContaining({
            type: "assistant_message",
            text: "The read failed; please check the path.",
          }),
        ]),
      );
      await second.close();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("archived history reopens without a live source route or executable tools", async () => {
    const root = await mkdtemp(join(tmpdir(), "amble-remote-archive-"));
    try {
      const provider = "remote-computer";
      const identity = {
        agentId: "agent-archived",
        provider,
        cwd: root,
        workspaceId: "workspace-archived",
        owner: null,
      };
      const store = new RemoteContextStore(root);
      const saved = await store.create(identity);
      await saved.beginTurn("what changed?");
      await saved.completeTurn(
        [
          { role: "user", content: "what changed?" },
          { role: "assistant", content: "A file changed." },
        ],
        [
          { type: "user_message", text: "what changed?" },
          { type: "assistant_message", text: "A file changed." },
        ],
      );
      const source = binding({
        assertActive: vi.fn(() => {
          throw new Error("offline source");
        }),
      });
      const authorize = vi.fn(async (_identity, _resume, purpose) => {
        if (purpose !== "history") throw new Error("archived workspace");
      });
      const client = new RemoteAgentClient({
        provider,
        models: [{ id: "m", provider, label: "M" }],
        binding: source,
        contextStore: store,
        contextAuthority: { authorize },
      });
      const handle = {
        provider,
        sessionId: saved.sessionId,
        nativeHandle: REMOTE_CONTEXT_HANDLE_KIND,
      };
      const session = await client.resumeSession(
        handle,
        { cwd: root, model: "m" },
        {
          agentId: identity.agentId,
          workspaceId: identity.workspaceId,
        },
        { purpose: "history" },
      );
      const items = [];
      for await (const event of session.streamHistory())
        if (event.type === "timeline") items.push(event.item);
      expect(items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ type: "assistant_message", text: "A file changed." }),
        ]),
      );
      expect(source.assertActive).not.toHaveBeenCalled();
      expect(source.complete).not.toHaveBeenCalled();
      expect(source.executeTool).not.toHaveBeenCalled();
      await expect(session.run("edit it again")).rejects.toThrow("remote binding is unavailable");
      await session.close();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("refuses corrupt context and rechecks revoked execution authority before the next turn", async () => {
    const root = await mkdtemp(join(tmpdir(), "amble-remote-revoke-"));
    try {
      const provider = "remote-computer";
      const source = binding();
      let allowed = true;
      const client = new RemoteAgentClient({
        provider,
        models: [{ id: "m", provider, label: "M" }],
        binding: source,
        contextStore: new RemoteContextStore(root),
        contextAuthority: {
          authorize: async () => {
            if (!allowed) throw new Error("project grant revoked");
          },
        },
      });
      const launchContext = { agentId: "agent-revoked", workspaceId: "workspace-revoked" };
      const first = await client.createSession({ provider, cwd: root, model: "m" }, launchContext);
      await first.run("first turn");
      const handle = first.describePersistence()!;
      allowed = false;
      await expect(first.run("second turn")).rejects.toThrow("project grant revoked");
      expect(source.complete).toHaveBeenCalledTimes(1);
      await first.close();
      await expect(
        client.resumeSession(handle, { cwd: root, model: "m" }, launchContext),
      ).rejects.toThrow("project grant revoked");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("rechecks the current caller before source inference and each file action", async () => {
    const provider = "remote-computer";
    const source = binding({
      complete: vi.fn().mockResolvedValue({
        text: "",
        toolCalls: [{ id: "source-tool", name: "read_file", arguments: "{}" }],
      }),
    });
    const client = new RemoteAgentClient({
      provider,
      models: [{ id: "m", provider, label: "M" }],
      binding: source,
    });
    const session = await client.createSession({ provider, cwd: "/workspace", model: "m" });
    let granted = false;
    const assertRemoteExecutionAuthority = vi.fn(async () => {
      if (!granted) throw new Error("REMOTE_CONTEXT_UNAVAILABLE");
    });
    await expect(session.run("start", { assertRemoteExecutionAuthority })).rejects.toThrow(
      "REMOTE_CONTEXT_UNAVAILABLE",
    );
    expect(source.complete).not.toHaveBeenCalled();
    granted = true;
    // The caller stays authorized through inference (including the dispatch recheck
    // that now runs immediately before the source call) and loses it before the file action.
    assertRemoteExecutionAuthority.mockImplementation(async () => {
      if (source.complete.mock.calls.length > 0) throw new Error("REMOTE_CONTEXT_UNAVAILABLE");
    });
    await expect(session.run("read", { assertRemoteExecutionAuthority })).rejects.toThrow(
      "REMOTE_CONTEXT_UNAVAILABLE",
    );
    expect(source.complete).toHaveBeenCalledTimes(1);
    expect(source.executeTool).not.toHaveBeenCalled();
    await session.close();
  });

  test("does not commit or emit an inference result after its project grant is removed in flight", async () => {
    const provider = "remote-computer";
    let finish!: (result: { text: string }) => void;
    const source = binding({
      complete: vi.fn(
        () =>
          new Promise<{ text: string }>((resolve) => {
            finish = resolve;
          }),
      ),
    });
    const client = new RemoteAgentClient({
      provider,
      models: [{ id: "m", provider, label: "M" }],
      binding: source,
    });
    const session = await client.createSession({ provider, cwd: "/workspace", model: "m" });
    let granted = true;
    const events = [];
    session.subscribe((event) => events.push(event));
    const turn = session.run("inspect", {
      assertRemoteExecutionAuthority: async () => {
        if (!granted) throw new Error("REMOTE_CONTEXT_UNAVAILABLE");
      },
    });
    await vi.waitFor(() => expect(source.complete).toHaveBeenCalledTimes(1));
    granted = false;
    finish({ text: "late private answer" });
    await expect(turn).rejects.toThrow("REMOTE_CONTEXT_UNAVAILABLE");
    expect(
      events.some(
        (event) =>
          event.type === "timeline" &&
          event.item.type === "assistant_message" &&
          event.item.text === "late private answer",
      ),
    ).toBe(false);
    await session.close();
  });

  test("forwards the host-stamped Owner actor to execution-host terminal authorization", async () => {
    const provider = "remote-computer";
    const terminal = {
      id: "owned-terminal",
      workspaceId: "workspace-1",
      cwd: "/workspace",
      name: "Work",
    };
    const authorize = vi.fn(async () => undefined);
    const source = binding({
      complete: vi
        .fn()
        .mockResolvedValueOnce({
          text: "",
          toolCalls: [{ id: "source-1", name: "create_terminal", arguments: "{}" }],
        })
        .mockResolvedValueOnce({ text: "Terminal ready" }),
    });
    const client = new RemoteAgentClient({
      provider,
      models: [{ id: "m", provider, label: "M" }],
      binding: source,
      terminalHost: {
        authorize,
        manager: {
          createTerminal: vi.fn(async () => terminal),
          getTerminal: vi.fn(() => terminal),
          getTerminals: vi.fn(async () => [terminal]),
          captureTerminal: vi.fn(async () => ({ lines: [], totalLines: 0 })),
          killTerminalAndWait: vi.fn(async () => undefined),
        } as never,
        registerAgentSession: () => () => undefined,
        revokeAgent: async () => undefined,
      },
    });
    const session = await client.createSession(
      { provider, cwd: "/workspace", model: "m", modeId: "auto" },
      {
        agentId: "agent-1",
        workspaceId: "workspace-1",
        owner: { kind: "device", principalId: "former-developer" },
      },
    );
    expect(
      (await session.run("start a terminal", { remoteExecutionActor: { kind: "owner" } }))
        .finalText,
    ).toBe("Terminal ready");
    expect(authorize).toHaveBeenCalledWith(
      expect.objectContaining({
        agentId: "agent-1",
        workspaceId: "workspace-1",
        actor: { kind: "owner" },
      }),
    );
    await session.close();
  });

  test("a revoked caller cannot receive a late edit result, while Owner history retains its known outcome", async () => {
    const root = await mkdtemp(join(tmpdir(), "amble-remote-late-edit-"));
    try {
      const provider = "remote-computer";
      let finishEdit!: (value: HarnessWorkspaceToolResult) => void;
      const source = binding({
        complete: vi.fn(async () => ({
          text: "",
          toolCalls: [{ id: "source-edit", name: "edit_file", arguments: "{}" }],
        })),
        executeTool: vi.fn(
          () =>
            new Promise<HarnessWorkspaceToolResult>((resolve) => {
              finishEdit = resolve;
            }),
        ),
      });
      const client = new RemoteAgentClient({
        provider,
        models: [{ id: "m", provider, label: "M" }],
        binding: source,
        contextStore: new RemoteContextStore(root),
        contextAuthority: { authorize: async () => undefined },
      });
      const launchContext = { agentId: "agent-late-edit", workspaceId: "workspace-1" };
      const session = await client.createSession(
        { provider, cwd: root, model: "m", modeId: "auto" },
        launchContext,
      );
      const handle = session.describePersistence()!;
      let granted = true;
      const events = [];
      session.subscribe((event) => events.push(event));
      const turn = session.run("edit", {
        assertRemoteExecutionAuthority: async () => {
          if (!granted) throw new Error("REMOTE_CONTEXT_UNAVAILABLE");
        },
      });
      await vi.waitFor(() => expect(source.executeTool).toHaveBeenCalledTimes(1));
      granted = false;
      finishEdit({ content: "edit applied", detail: { type: "plain_text", text: "edit applied" } });
      await expect(turn).rejects.toThrow("REMOTE_CONTEXT_UNAVAILABLE");
      expect(
        events.some(
          (event) =>
            event.type === "timeline" &&
            event.item.type === "tool_call" &&
            event.item.status === "completed",
        ),
      ).toBe(false);
      await session.close();
      const reopened = await client.resumeSession(
        handle,
        { cwd: root, model: "m" },
        launchContext,
        { purpose: "history" },
      );
      const history = [];
      for await (const event of reopened.streamHistory())
        if (event.type === "timeline") history.push(event.item);
      expect(history).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: "tool_call",
            status: "completed",
            detail: expect.objectContaining({ text: "edit applied" }),
          }),
        ]),
      );
      await reopened.close();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  test("plan mode offers project search but withholds file writes", async () => {
    const grep: HarnessToolDefinition = {
      name: "grep",
      description: "Literal project search",
      parameters: { type: "object" },
    };
    const write: HarnessToolDefinition = {
      name: "write_file",
      description: "Create a file",
      parameters: { type: "object" },
    };
    const remote = binding({
      toolDefinitions: vi.fn(() => [grep, write]),
      complete: vi
        .fn()
        .mockResolvedValueOnce({
          text: "",
          toolCalls: [{ id: "search", name: "grep", arguments: '{"pattern":"needle"}' }],
        })
        .mockResolvedValueOnce({ text: "Found it", toolCalls: [] }),
    });
    const client = new RemoteAgentClient({
      models: [{ id: "m", provider: "x", label: "M" }],
      binding: remote,
    });
    const session = await client.createSession({
      provider: client.provider,
      cwd: "/workspace",
      modeId: "plan",
    });
    expect((await session.run("Search the project")).finalText).toBe("Found it");
    expect(
      remote.complete.mock.calls[0][0].tools.map((entry: HarnessToolDefinition) => entry.name),
    ).toEqual(["grep"]);
    expect(remote.executeTool).toHaveBeenCalledWith(
      "/workspace",
      "grep",
      { pattern: "needle" },
      expect.any(Function),
    );
    await session.close();
  });
  test("exposes the selected model without persistence, MCP, or credential fields", async () => {
    const remote = binding();
    const client = new RemoteAgentClient({
      models: [{ provider: "ignored", id: "remote-model", label: "Remote" }],
      binding: remote,
    });
    const catalog = await client.fetchCatalog({ scope: "global", force: false });
    expect(catalog.models[0]).toMatchObject({ provider: "remote-agent", id: "remote-model" });

    const session = await client.createSession({ provider: "remote-agent", cwd: "/workspace" });
    await session.run("hello");
    expect(remote.complete).toHaveBeenCalledWith(
      expect.objectContaining({ messages: expect.any(Array), tools: [tool] }),
      expect.any(AbortSignal),
      expect.any(Function),
    );
    expect(JSON.stringify(remote.complete.mock.calls[0])).not.toMatch(/apiKey|credential|token/i);
    expect(session.describePersistence()).toBeNull();
  });

  test("rechecks live authorization before the next tool and fails closed after revocation", async () => {
    let active = true;
    const remote = binding({
      assertActive: vi.fn(() => {
        if (!active) throw new Error("revoked");
      }),
      complete: vi
        .fn()
        .mockResolvedValueOnce({
          text: "",
          toolCalls: [{ id: "call-1", name: "read_file", arguments: "{}" }],
        })
        .mockResolvedValueOnce({ text: "done" }),
    });
    const client = new RemoteAgentClient({
      models: [{ id: "m", provider: "x", label: "M" }],
      binding: remote,
    });
    const session = await client.createSession({ provider: client.provider, cwd: "/workspace" });
    active = false;
    await expect(session.run("hello")).rejects.toThrow("revoked");
    expect(remote.executeTool).not.toHaveBeenCalled();
  });

  test("rejects concurrent turns and aborts a disposed turn", async () => {
    let resolveCompletion!: (value: { text: string }) => void;
    const remote = binding({
      complete: vi.fn(
        () => new Promise<{ text: string }>((resolve) => (resolveCompletion = resolve)),
      ),
    });
    const client = new RemoteAgentClient({
      models: [{ id: "m", provider: "x", label: "M" }],
      binding: remote,
    });
    const session = await client.createSession({ provider: client.provider, cwd: "/workspace" });
    const first = session.run("first");
    await expect(session.run("second")).rejects.toThrow("already running");
    await session.close();
    resolveCompletion({ text: "late" });
    await expect(first).rejects.toThrow();
  });

  test("does not switch routes in the middle of a turn", async () => {
    let resolveCompletion!: (value: { text: string }) => void;
    const completion = new Promise<{ text: string }>((resolve) => (resolveCompletion = resolve));
    const complete = vi.fn(() => completion);
    const createBinding = vi.fn((_config: { model?: string }) =>
      binding({
        complete,
      }),
    );
    const client = new RemoteAgentClient({
      models: [
        { id: "first", provider: "remote", label: "First" },
        { id: "second", provider: "remote", label: "Second" },
      ],
      createBinding,
    });
    const session = await client.createSession({
      provider: client.provider,
      model: "first",
      cwd: "/workspace",
    });
    const turn = session.run("hello");
    await expect(session.setModel?.("second")).rejects.toThrow("Wait for the current turn");
    expect(createBinding).toHaveBeenCalledTimes(1);
    resolveCompletion({ text: "done" });
    await turn;
    await session.setModel?.("second");
    expect(createBinding).toHaveBeenCalledTimes(2);
    await session.close();
  });
});
