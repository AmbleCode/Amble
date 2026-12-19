import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pino from "pino";
import { expect, test, vi } from "vitest";
import { buildProviderRegistry } from "../../../server/agent/provider-registry.js";
import { buildOpenCodePermissionRules } from "../../../server/agent/providers/opencode/options.js";
import { RemoteModelBroker } from "./broker.js";
import { completeSourceInference } from "./source.js";
import { remoteProviderId } from "./settings.js";
import type { RemoteModelInput, RemoteModelOutput } from "@getpaseo/protocol/remote-models";
import type { AgentClient, AgentSessionConfig } from "../../../server/agent/agent-sdk-types.js";
import type { TerminalManager } from "../../../terminal/terminal-manager.js";
import type { TerminalSession } from "../../../terminal/terminal.js";
import { RemoteAgentClient } from "../../../server/agent/providers/remote/index.js";

test("registered remote provider edits the execution workspace with source-native tools denied", async () => {
  const root = await mkdtemp(join(tmpdir(), "amble-remote-integration-"));
  const broker = new RemoteModelBroker<RemoteModelInput, RemoteModelOutput>();
  const ref = { sourceServerId: "desktop", provider: "opencode", model: "deepseek-v4" };
  const provider = remoteProviderId(ref.sourceServerId);
  const sourceConfigs: AgentSessionConfig[] = [];
  let turns = 0;
  const sourceClient = {
    provider: "opencode",
    createSession: async (config: AgentSessionConfig) => {
      sourceConfigs.push(config);
      return {
        subscribe: () => () => {},
        interrupt: vi.fn(async () => {}),
        close: vi.fn(async () => {}),
        run: async () => ({
          sessionId: "source",
          timeline: [],
          finalText: JSON.stringify(
            turns++ === 0
              ? {
                  text: "",
                  toolCalls: [
                    {
                      id: "edit",
                      name: "edit_file",
                      arguments: JSON.stringify({
                        path: "hello.ts",
                        old_string: "before",
                        new_string: "after",
                      }),
                    },
                  ],
                }
              : { text: "Changed hello.ts", toolCalls: [] },
          ),
        }),
      };
    },
  } as unknown as AgentClient;
  const route = broker.register(ref.sourceServerId, [ref], {
    isAuthorized: () => true,
    cancel: () => {},
    send: ({ requestId, input }) => {
      void completeSourceInference(
        { provider: ref.provider, model: ref.model, input },
        {
          getClient: () => sourceClient,
          getCatalog: async () => [{ id: ref.model, provider: ref.provider, label: "DeepSeek" }],
          getInferenceConfig: () => ({
            isolation: "opencode",
            providerOptions: { permission: "deny" },
          }),
          assertAuthorized: () => {},
        },
      ).then(
        (value) => route.receive(requestId, { value }),
        () => route.receive(requestId, { error: "REMOTE_MODEL_FAILED" }),
      );
    },
  });
  try {
    await writeFile(join(root, "hello.ts"), "before\n");
    const registry = buildProviderRegistry(pino({ enabled: false }), {
      remoteModels: broker,
      providerOverrides: {
        [provider]: { extends: "remote", label: "Studio Mac", remoteModels: [ref] },
      },
    });
    const client = registry[provider].createClient(pino({ enabled: false }));
    expect(await client.isAvailable()).toBe(true);
    const session = await client.createSession({
      provider,
      model: ref.model,
      cwd: root,
      modeId: "auto",
    });
    expect((await session.run("change before to after")).finalText).toBe("Changed hello.ts");
    expect(await readFile(join(root, "hello.ts"), "utf8")).toBe("after\n");
    expect(sourceConfigs).toHaveLength(2);
    for (const config of sourceConfigs) {
      expect(config.cwd).not.toBe(root);
      expect(config.providerOptions).toEqual({ permission: "deny" });
      expect(config.mcpServers).toEqual({});
      expect(
        buildOpenCodePermissionRules(
          config.providerOptions as { permission: "deny" },
          config.toolPolicy,
        ),
      ).toEqual([{ permission: "*", pattern: "*", action: "deny" }]);
    }
    await session.close();
  } finally {
    broker.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("a remote model can create a new file in the execution workspace", async () => {
  const root = await mkdtemp(join(tmpdir(), "amble-remote-create-integration-"));
  const broker = new RemoteModelBroker<RemoteModelInput, RemoteModelOutput>();
  const ref = { sourceServerId: "desktop", provider: "opencode", model: "deepseek-v4" };
  const provider = remoteProviderId(ref.sourceServerId);
  const offeredTools: string[] = [];
  let turns = 0;
  const sourceClient = {
    provider: "opencode",
    createSession: async () => ({
      subscribe: () => () => {},
      interrupt: vi.fn(async () => {}),
      close: vi.fn(async () => {}),
      run: async () => ({
        sessionId: "source",
        timeline: [],
        finalText: JSON.stringify(
          turns++ === 0
            ? {
                text: "",
                toolCalls: [
                  {
                    id: "create",
                    name: "write_file",
                    arguments: JSON.stringify({
                      path: "src/created.ts",
                      content: "export const created = true;\n",
                    }),
                  },
                ],
              }
            : { text: "Created src/created.ts", toolCalls: [] },
        ),
      }),
    }),
  } as unknown as AgentClient;
  const route = broker.register(ref.sourceServerId, [ref], {
    isAuthorized: () => true,
    cancel: () => {},
    send: ({ requestId, input }) => {
      offeredTools.push(...input.tools.map((tool) => tool.name));
      void completeSourceInference(
        { provider: ref.provider, model: ref.model, input },
        {
          getClient: () => sourceClient,
          getCatalog: async () => [{ id: ref.model, provider: ref.provider, label: "DeepSeek" }],
          getInferenceConfig: () => ({
            isolation: "opencode",
            providerOptions: { permission: "deny" },
          }),
          assertAuthorized: () => {},
        },
      ).then(
        (value) => route.receive(requestId, { value }),
        () => route.receive(requestId, { error: "REMOTE_MODEL_FAILED" }),
      );
    },
  });
  try {
    const registry = buildProviderRegistry(pino({ enabled: false }), {
      remoteModels: broker,
      providerOverrides: {
        [provider]: { extends: "remote", label: "Studio Mac", remoteModels: [ref] },
      },
    });
    const client = registry[provider].createClient(pino({ enabled: false }));
    const session = await client.createSession({
      provider,
      model: ref.model,
      cwd: root,
      modeId: "auto",
    });
    expect((await session.run("create src/created.ts")).finalText).toBe("Created src/created.ts");
    expect(await readFile(join(root, "src", "created.ts"), "utf8")).toBe(
      "export const created = true;\n",
    );
    // The create tool is offered under the shared write-tool name, so host plan
    // mode and the build-mode approval prompt classify it as a write.
    expect(offeredTools).toContain("write_file");
    expect(offeredTools).toContain("edit_file");
    await session.close();
  } finally {
    broker.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("remote model edits the execution project and controls only its owned terminal", async () => {
  const root = await mkdtemp(join(tmpdir(), "amble-remote-terminal-integration-"));
  const broker = new RemoteModelBroker<RemoteModelInput, RemoteModelOutput>();
  const ref = { sourceServerId: "source", provider: "opencode", model: "fixture-model" };
  const provider = remoteProviderId(ref.sourceServerId);
  const offeredTools: string[][] = [];
  const sourceInputs: RemoteModelInput[] = [];
  const sourceConfigs: AgentSessionConfig[] = [];
  const send = vi.fn();
  const terminals = new Map<string, TerminalSession>();
  const manager = {
    createTerminal: vi.fn(async (options: { cwd: string; workspaceId: string }) => {
      const terminal = {
        id: "owned-terminal",
        name: "Agent terminal",
        cwd: options.cwd,
        workspaceId: options.workspaceId,
        send,
        getReplayPreamble: () => "",
      } as unknown as TerminalSession;
      terminals.set(terminal.id, terminal);
      return terminal;
    }),
    getTerminal: vi.fn((id: string) => terminals.get(id)),
    getTerminals: vi.fn(async () => [...terminals.values()]),
    captureTerminal: vi.fn(async () => ({ lines: ["command completed"], totalLines: 1 })),
    killTerminalAndWait: vi.fn(async (id: string) => {
      terminals.delete(id);
    }),
  } as unknown as TerminalManager;
  const authorize = vi.fn(async () => {});
  const terminalSessionClosers = new Set<() => Promise<void>>();
  const responses = [
    {
      text: "",
      toolCalls: [
        {
          id: "edit",
          name: "edit_file",
          arguments: JSON.stringify({
            path: "program.ts",
            old_string: "before",
            new_string: "after",
          }),
        },
        { id: "search", name: "grep", arguments: JSON.stringify({ pattern: "after" }) },
        { id: "terminal", name: "create_terminal", arguments: "{}" },
      ],
    },
    {
      text: "",
      toolCalls: [
        {
          id: "input",
          name: "send_terminal_keys",
          arguments: JSON.stringify({
            terminalId: "owned-terminal",
            keys: "echo ready\r",
            literal: true,
          }),
        },
      ],
    },
    {
      text: "",
      toolCalls: [
        {
          id: "read",
          name: "capture_terminal",
          arguments: JSON.stringify({ terminalId: "owned-terminal" }),
        },
      ],
    },
    {
      text: "",
      toolCalls: [
        {
          id: "stop",
          name: "kill_terminal",
          arguments: JSON.stringify({ terminalId: "owned-terminal" }),
        },
      ],
    },
    { text: "Edited and ran the project", toolCalls: [] },
  ];
  let turn = 0;
  const sourceClient = {
    provider: ref.provider,
    createSession: async (config: AgentSessionConfig) => {
      sourceConfigs.push(config);
      return {
        subscribe: () => () => {},
        interrupt: vi.fn(async () => {}),
        close: vi.fn(async () => {}),
        run: async () => ({
          sessionId: "source",
          timeline: [],
          finalText: JSON.stringify(responses[turn++]),
        }),
      };
    },
  } as unknown as AgentClient;
  const route = broker.register(ref.sourceServerId, [ref], {
    isAuthorized: () => true,
    cancel: () => {},
    send: ({ requestId, input }) => {
      offeredTools.push(input.tools.map((tool) => tool.name));
      sourceInputs.push(input);
      void completeSourceInference(
        { provider: ref.provider, model: ref.model, input },
        {
          getClient: () => sourceClient,
          getCatalog: async () => [{ id: ref.model, provider: ref.provider, label: "Fixture" }],
          getInferenceConfig: () => ({
            isolation: "opencode",
            providerOptions: { permission: "deny" },
          }),
          assertAuthorized: () => {},
        },
      ).then(
        (value) => route.receive(requestId, { value }),
        () => route.receive(requestId, { error: "REMOTE_MODEL_FAILED" }),
      );
    },
  });
  try {
    await writeFile(join(root, "program.ts"), "before\n");
    const registry = buildProviderRegistry(pino({ enabled: false }), {
      remoteModels: broker,
      remoteTerminalHost: {
        manager,
        authorize,
        registerAgentSession: (_agentId, close) => {
          terminalSessionClosers.add(close);
          return () => terminalSessionClosers.delete(close);
        },
        revokeAgent: async () => {
          await Promise.all([...terminalSessionClosers].map((close) => close()));
        },
      },
      providerOverrides: {
        [provider]: { extends: "remote", label: "Source", remoteModels: [ref] },
      },
    });
    const client = registry[provider].createClient(pino({ enabled: false }));
    const session = await client.createSession(
      { provider, model: ref.model, cwd: root, modeId: "auto" },
      { agentId: "execution-agent", workspaceId: "execution-workspace" },
    );
    expect((await session.run("Edit and run the project")).finalText).toBe(
      "Edited and ran the project",
    );
    expect(await readFile(join(root, "program.ts"), "utf8")).toBe("after\n");
    expect(offeredTools[0]).toEqual(
      expect.arrayContaining([
        "edit_file",
        "grep",
        "create_terminal",
        "send_terminal_keys",
        "capture_terminal",
        "kill_terminal",
      ]),
    );
    expect(JSON.stringify(sourceInputs[1]?.messages)).toContain("program.ts:1: after");
    expect(manager.createTerminal).toHaveBeenCalledWith({
      cwd: root,
      workspaceId: "execution-workspace",
    });
    expect(send).toHaveBeenCalledWith({ type: "input", data: "echo ready\r" });
    expect(manager.captureTerminal).toHaveBeenCalled();
    expect(manager.killTerminalAndWait).toHaveBeenCalledWith("owned-terminal");
    expect(authorize).toHaveBeenCalledWith({
      agentId: "execution-agent",
      workspaceId: "execution-workspace",
      cwd: root,
      permission: "workspace.write",
    });
    for (const config of sourceConfigs) {
      expect(config.cwd).not.toBe(root);
      expect(config.mcpServers).toEqual({});
    }
    await session.close();
  } finally {
    broker.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("route retirement stops an owned terminal between remote model turns", async () => {
  const routeLifetime = new AbortController();
  const terminal = {
    id: "remote-terminal",
    name: "Remote agent",
    cwd: "/execution-project",
    workspaceId: "execution-workspace",
    send: vi.fn(),
  } as unknown as TerminalSession;
  let liveTerminal: TerminalSession | undefined;
  const manager = {
    createTerminal: vi.fn(async () => {
      liveTerminal = terminal;
      return terminal;
    }),
    getTerminal: vi.fn(() => liveTerminal),
    getTerminals: vi.fn(async () => (liveTerminal ? [liveTerminal] : [])),
    captureTerminal: vi.fn(async () => ({ lines: [], totalLines: 0 })),
    killTerminalAndWait: vi.fn(async () => {
      liveTerminal = undefined;
    }),
  } as unknown as TerminalManager;
  const closers = new Set<() => Promise<void>>();
  let turn = 0;
  const client = new RemoteAgentClient({
    models: [{ id: "fixture", provider: "remote-agent", label: "Fixture" }],
    binding: {
      signal: routeLifetime.signal,
      assertActive: () => {
        if (routeLifetime.signal.aborted) throw new Error("REMOTE_MODEL_OFFLINE");
      },
      toolDefinitions: () => [],
      executeTool: async () => {
        throw new Error("Unexpected file tool");
      },
      complete: async () =>
        turn++ === 0
          ? { text: "", toolCalls: [{ id: "start", name: "create_terminal", arguments: "{}" }] }
          : { text: "Terminal started", toolCalls: [] },
    },
    terminalHost: {
      manager,
      authorize: async () => {},
      registerAgentSession: (_agentId, close) => {
        closers.add(close);
        return () => closers.delete(close);
      },
      revokeAgent: async () => {
        await Promise.all([...closers].map((close) => close()));
      },
    },
  });
  const session = await client.createSession(
    { provider: "remote-agent", model: "fixture", cwd: "/execution-project", modeId: "auto" },
    { agentId: "agent", workspaceId: "execution-workspace" },
  );
  expect((await session.run("Start a terminal")).finalText).toBe("Terminal started");
  expect(liveTerminal).toBe(terminal);
  routeLifetime.abort();
  await vi.waitFor(() => expect(manager.killTerminalAndWait).toHaveBeenCalledWith(terminal.id));
  expect(liveTerminal).toBeUndefined();
  await session.close();
});

test("plan refuses terminal mutation and build requests host approval", async () => {
  for (const modeId of ["plan", "build"] as const) {
    const createTerminal = vi.fn(async () => {
      throw new Error("Terminal should not be created");
    });
    const offered: string[][] = [];
    let completion = 0;
    const client = new RemoteAgentClient({
      models: [{ id: "fixture", provider: "remote-agent", label: "Fixture" }],
      binding: {
        assertActive: () => {},
        toolDefinitions: () => [],
        executeTool: async () => {
          throw new Error("Unexpected file tool");
        },
        complete: async ({ tools }) => {
          offered.push(tools.map((tool) => tool.name));
          return completion++ === 0
            ? { text: "", toolCalls: [{ id: "start", name: "create_terminal", arguments: "{}" }] }
            : { text: "No terminal was started", toolCalls: [] };
        },
      },
      terminalHost: {
        manager: {
          createTerminal,
          getTerminal: () => undefined,
          getTerminals: async () => [],
          captureTerminal: async () => ({ lines: [], totalLines: 0 }),
          killTerminalAndWait: async () => {},
        },
        authorize: async () => {},
        registerAgentSession: () => () => {},
        revokeAgent: async () => {},
      },
    });
    const session = await client.createSession(
      { provider: "remote-agent", model: "fixture", cwd: "/execution-project", modeId },
      { agentId: "agent", workspaceId: "execution-workspace" },
    );
    const permissions: string[] = [];
    session.subscribe((event) => {
      if (event.type !== "permission_requested") return;
      permissions.push(event.request.description);
      void session.respondToPermission(event.request.id, { behavior: "deny" });
    });
    expect((await session.run("Try to start a terminal")).finalText).toBe(
      "No terminal was started",
    );
    expect(createTerminal).not.toHaveBeenCalled();
    if (modeId === "plan") {
      expect(offered[0]).not.toContain("create_terminal");
      expect(permissions).toEqual([]);
    } else {
      expect(offered[0]).toContain("create_terminal");
      expect(permissions).toEqual(["The agent wants to control a terminal in this workspace."]);
    }
    await session.close();
  }
});

test("a grouped remote provider lists every selected model and binds the requested one", async () => {
  const root = await mkdtemp(join(tmpdir(), "amble-remote-grouped-"));
  const broker = new RemoteModelBroker<RemoteModelInput, RemoteModelOutput>();
  const first = { sourceServerId: "studio-mac", provider: "opencode", model: "deepseek-v4" };
  const second = { sourceServerId: "studio-mac", provider: "opencode", model: "qwen3-coder" };
  const provider = remoteProviderId(first.sourceServerId);
  broker.register(first.sourceServerId, [second], {
    isAuthorized: () => true,
    send: () => {},
    cancel: () => {},
  });
  try {
    const registry = buildProviderRegistry(pino({ enabled: false }), {
      remoteModels: broker,
      providerOverrides: {
        [provider]: { extends: "remote", label: "Studio Mac", remoteModels: [first, second] },
      },
    });
    const client = registry[provider].createClient(pino({ enabled: false }));
    expect(await client.isAvailable()).toBe(true);
    const catalog = await client.fetchCatalog({ scope: "global", force: false });
    // The catalog lists only models whose source route is registered right now.
    expect(catalog.models.map((model) => model.id)).toEqual([second.model]);
    await expect(
      client.createSession({ provider, model: first.model, cwd: root }),
    ).rejects.toMatchObject({ code: "REMOTE_MODEL_OFFLINE" });
    const session = await client.createSession({ provider, model: second.model, cwd: root });
    await session.close();
  } finally {
    broker.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("switching a live remote agent routes duplicate model names to the selected source provider", async () => {
  const root = await mkdtemp(join(tmpdir(), "amble-remote-switch-"));
  const broker = new RemoteModelBroker<RemoteModelInput, RemoteModelOutput>();
  const first = { sourceServerId: "studio-mac", provider: "opencode", model: "shared" };
  const second = { sourceServerId: "studio-mac", provider: "ollama", model: "shared" };
  const provider = remoteProviderId(first.sourceServerId);
  const routed: string[] = [];
  const route = broker.register(first.sourceServerId, [first, second], {
    isAuthorized: () => true,
    cancel: () => {},
    send: ({ requestId, model }) => {
      routed.push(`${model.provider}/${model.model}`);
      route.receive(requestId, { value: { text: model.model } });
    },
  });
  try {
    const registry = buildProviderRegistry(pino({ enabled: false }), {
      remoteModels: broker,
      providerOverrides: {
        [provider]: { extends: "remote", label: "Studio Mac", remoteModels: [first, second] },
      },
    });
    const client = registry[provider].createClient(pino({ enabled: false }));
    const catalog = await client.fetchCatalog({ scope: "global", force: false });
    const [firstChoice, secondChoice] = catalog.models;
    expect(firstChoice?.id).toBe("shared");
    expect(firstChoice?.label).toBe("shared · opencode");
    expect(secondChoice?.label).toBe("shared · ollama");
    expect(firstChoice?.id).not.toBe(secondChoice?.id);
    const session = await client.createSession({ provider, model: firstChoice!.id, cwd: root });
    expect((await session.run("first")).finalText).toBe(first.model);
    await session.setModel?.(secondChoice!.id);
    expect((await session.getRuntimeInfo?.())?.model).toBe(secondChoice!.id);
    expect((await session.run("second")).finalText).toBe(second.model);
    expect(routed).toEqual(["opencode/shared", "ollama/shared"]);
    await expect(session.setModel?.("not-selected")).rejects.toThrow();
    expect((await session.getRuntimeInfo?.())?.model).toBe(secondChoice!.id);
    route.dispose();
    await expect(session.setModel?.(firstChoice!.id)).rejects.toThrow();
    expect((await session.getRuntimeInfo?.())?.model).toBe(secondChoice!.id);
    await session.close();
  } finally {
    route.dispose();
    broker.close();
    await rm(root, { recursive: true, force: true });
  }
});
