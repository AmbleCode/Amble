import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentClient, AgentSession } from "../../agent-sdk-types.js";
import { RemoteOpenCodeAgentClient } from "./open-code.js";

const clients: RemoteOpenCodeAgentClient[] = [];
afterEach(async () => {
  for (const client of clients.splice(0)) await client.shutdown();
});
const config = { provider: "remote-desktop-opencode", model: "local/qwen", cwd: "/project" };
const launch = { agentId: "agent", workspaceId: "workspace" };
function setup(
  isModelAvailable?: (modelId: string) => boolean,
  extraModels: { provider: string; id: string; label: string }[] = [],
) {
  const source = new AbortController();
  const authority = {
    authorize: vi.fn(async () => {}),
    authorizeNativeOwner: vi.fn(async () => {}),
  };
  const inner = {
    provider: "opencode",
    id: "native-session",
    capabilities: { supportsMcpServers: true },
    run: vi.fn(async () => ({ finalText: "done" })),
    startTurn: vi.fn(async () => ({ turnId: "turn" })),
    subscribe: vi.fn(() => () => {}),
    getRuntimeInfo: vi.fn(async () => ({ provider: "opencode", model: "amble-remote/borrowed" })),
    describePersistence: vi.fn(() => ({
      provider: "opencode",
      sessionId: "native-session",
      metadata: { cwd: "/project", opencodeHomeKey: "home" },
    })),
    getAvailableModes: vi.fn(async () => []),
    getCurrentMode: vi.fn(async () => "build"),
    setMode: vi.fn(async () => {}),
    getPendingPermissions: vi.fn(() => []),
    respondToPermission: vi.fn(async () => {}),
    interrupt: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
    streamHistory: async function* () {},
  } as unknown as AgentSession;
  const runtimes: { env: Record<string, string>; client: AgentClient }[] = [];
  const createClient = vi.fn((env: Record<string, string>) => {
    const native = {
      provider: "opencode",
      capabilities: inner.capabilities,
      createSession: vi.fn(async () => inner),
      resumeSession: vi.fn(async () => inner),
      shutdown: vi.fn(async () => {}),
      isAvailable: vi.fn(async () => true),
      fetchCatalog: vi.fn(async () => ({ models: [], modes: [] })),
    } satisfies AgentClient;
    runtimes.push({ env, client: native });
    return native;
  });
  const complete = vi.fn(async () => ({ text: "done" }));
  const bind = vi.fn(() => ({
    signal: source.signal,
    assertActive: () => source.signal.throwIfAborted(),
    complete,
  }));
  const client = new RemoteOpenCodeAgentClient({
    provider: config.provider,
    models: [{ provider: config.provider, id: config.model, label: "Qwen" }, ...extraModels],
    authority,
    bind,
    createClient,
    isSourceAvailable: () => !source.signal.aborted,
    isModelAvailable,
  });
  clients.push(client);
  return { client, inner, authority, runtimes, source, complete, bind };
}

describe("native OpenCode borrowing", () => {
  it("advertises only currently admitted models from a mixed saved source without starting native inference", async () => {
    let permitted = new Set(["allowed/model"]);
    const s = setup(
      (id) => permitted.has(id),
      [{ provider: config.provider, id: "allowed/model", label: "Allowed model" }],
    );
    expect((await s.client.fetchCatalog()).models.map((model) => model.id)).toEqual([
      "allowed/model",
    ]);
    permitted = new Set([config.model]);
    expect((await s.client.fetchCatalog()).models.map((model) => model.id)).toEqual([config.model]);
    expect(s.complete).not.toHaveBeenCalled();
    expect(s.runtimes).toHaveLength(1);
    expect(s.runtimes[0]!.client.fetchCatalog).not.toHaveBeenCalled();
  });
  it("forwards the caller's Amble catalog and adds compact-tool guidance on create and resume", async () => {
    const s = setup();
    const ambleTools = { tools: new Map(), getTool: () => undefined, executeTool: vi.fn() };
    const context = { ...launch, ambleTools };
    const session = await s.client.createSession(config, context);
    expect(s.runtimes[1]!.client.createSession).toHaveBeenCalledWith(
      expect.objectContaining({
        systemPrompt: expect.stringContaining("amble_tools and amble_call"),
      }),
      expect.objectContaining({ ambleTools }),
      undefined,
    );
    const handle = session.describePersistence()!;
    await session.close();
    await s.client.resumeSession(handle, config, context);
    expect(s.runtimes[2]!.client.resumeSession).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ systemPrompt: expect.stringContaining("create_agents") }),
      expect.objectContaining({ ambleTools }),
      { purpose: "interactive" },
    );
  });
  it("owns a private endpoint, keeps native MCP configuration, and persists no inference capability", async () => {
    const s = setup();
    const mcpServers = { project: { type: "http" as const, url: "http://127.0.0.1:5555/mcp" } };
    const session = await s.client.createSession({ ...config, mcpServers }, launch);
    const runtime = s.runtimes[1]!;
    expect(runtime.client.createSession).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: "opencode",
        mcpServers,
        model: "amble-remote/borrowed",
        systemPrompt: expect.stringContaining("filePath"),
      }),
      expect.objectContaining({
        agentId: "agent",
        env: expect.objectContaining({
          AMBLE_REMOTE_INFERENCE_KEY: runtime.env.AMBLE_REMOTE_INFERENCE_KEY,
        }),
      }),
      undefined,
    );
    const profile = JSON.parse(runtime.env.OPENCODE_CONFIG_CONTENT!);
    expect(profile.enabled_providers).toEqual(["amble-remote"]);
    const url = profile.provider["amble-remote"].options.baseURL;
    expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/v1$/);
    const response = await fetch(`${url}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${runtime.env.AMBLE_REMOTE_INFERENCE_KEY}` },
      body: JSON.stringify({
        model: "borrowed",
        messages: [{ role: "user", content: "change my project" }],
      }),
    });
    expect(response.status).toBe(200);
    expect(s.complete).toHaveBeenCalledOnce();
    expect(await session.getRuntimeInfo()).toMatchObject({
      provider: config.provider,
      model: config.model,
    });
    const handle = session.describePersistence()!;
    expect(handle).toMatchObject({
      provider: config.provider,
      sessionId: "native-session",
      metadata: { model: config.model, ambleRemoteOpenCode: 1, opencodeHomeKey: "home" },
    });
    expect(JSON.stringify(handle)).not.toContain(runtime.env.AMBLE_REMOTE_INFERENCE_KEY);
    expect(JSON.stringify(handle)).not.toContain(url);
    await session.close();
    expect(s.inner.close).toHaveBeenCalledOnce();
    expect(runtime.client.shutdown).toHaveBeenCalledOnce();
    await expect(fetch(`${url}/models`)).rejects.toThrow();
  });
  it("requires a stamped workspace and native Owner authority before binding", async () => {
    const s = setup();
    await expect(s.client.createSession(config)).rejects.toThrow("REMOTE_CONTEXT_UNAVAILABLE");
    s.authority.authorizeNativeOwner.mockRejectedValue(new Error("REMOTE_CONTEXT_UNAVAILABLE"));
    await expect(s.client.createSession(config, launch)).rejects.toThrow(
      "REMOTE_CONTEXT_UNAVAILABLE",
    );
    expect(s.bind).not.toHaveBeenCalled();
  });
  it("disposes native runtime on source revocation and does not silently switch models", async () => {
    const s = setup();
    const session = await s.client.createSession(config, launch);
    await expect(session.setModel!("different")).rejects.toThrow("REMOTE_MODEL_DENIED");
    s.source.abort();
    await vi.waitFor(() => expect(s.runtimes[1]!.client.shutdown).toHaveBeenCalledOnce());
    await expect(session.run("edit")).rejects.toThrow();
  });
  it("resumes the same native handle and rejects managed-context or foreign handles", async () => {
    const s = setup();
    const session = await s.client.createSession(config, launch);
    const handle = session.describePersistence()!;
    await session.close();
    const resumed = await s.client.resumeSession(handle, config, launch);
    expect(s.runtimes[2]!.client.resumeSession).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: "native-session", provider: "opencode" }),
      expect.objectContaining({ provider: "opencode", model: "amble-remote/borrowed" }),
      expect.anything(),
      { purpose: "interactive" },
    );
    expect(resumed.id).toBe("native-session");
    await expect(
      s.client.resumeSession({ ...handle, metadata: { cwd: "/project" } }, config, launch),
    ).rejects.toThrow("REMOTE_CONTEXT_UNAVAILABLE");
    await expect(
      s.client.resumeSession({ ...handle, provider: "other" }, config, launch),
    ).rejects.toThrow("REMOTE_CONTEXT_UNAVAILABLE");
  });
  it("cleans up when native startup fails", async () => {
    const s = setup();
    // The first runtime is metadata-only; make the session's next runtime fail startup.
    const failure = new Error("startup failed");
    const original = s.client["options"].createClient;
    s.client["options"].createClient = (env) => {
      const native = original(env);
      vi.mocked(native.createSession).mockRejectedValue(failure);
      return native;
    };
    await expect(s.client.createSession(config, launch)).rejects.toThrow("startup failed");
    expect(s.runtimes[1]!.client.shutdown).toHaveBeenCalledOnce();
    const profile = JSON.parse(s.runtimes[1]!.env.OPENCODE_CONFIG_CONTENT!);
    await expect(
      fetch(`${profile.provider["amble-remote"].options.baseURL}/models`),
    ).rejects.toThrow();
  });
  it("keeps inference paused after interrupt until a newly admitted turn", async () => {
    const s = setup();
    const session = await s.client.createSession(config, launch);
    const runtime = s.runtimes[1]!;
    const profile = JSON.parse(runtime.env.OPENCODE_CONFIG_CONTENT!);
    const post = () =>
      fetch(`${profile.provider["amble-remote"].options.baseURL}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${runtime.env.AMBLE_REMOTE_INFERENCE_KEY}` },
        body: JSON.stringify({
          model: "borrowed",
          messages: [{ role: "user", content: "continue" }],
        }),
      });
    await session.interrupt();
    const stopped = await post();
    expect(stopped.status).toBe(502);
    expect(await stopped.text()).toContain("REMOTE_MODEL_CANCELED");
    expect(s.complete).not.toHaveBeenCalled();
    await session.run("explicit new turn", { remoteExecutionActor: { kind: "owner" } });
    expect((await post()).status).toBe(200);
    expect(s.complete).toHaveBeenCalledOnce();
  });
  it("disposes a native session that settles after source revocation during startup", async () => {
    const s = setup();
    let settle!: (session: AgentSession) => void;
    let started!: () => void;
    const ready = new Promise<void>((resolve) => {
      started = resolve;
    });
    const pending = new Promise<AgentSession>((resolve) => {
      settle = resolve;
    });
    const original = s.client["options"].createClient;
    s.client["options"].createClient = (env) => {
      const native = original(env);
      vi.mocked(native.createSession).mockImplementation(async () => {
        started();
        return pending;
      });
      return native;
    };
    const opening = s.client.createSession(config, launch);
    await ready;
    s.source.abort();
    settle(s.inner);
    await expect(opening).rejects.toThrow();
    expect(s.inner.close).toHaveBeenCalled();
    expect(s.runtimes[1]!.client.shutdown).toHaveBeenCalled();
  });
  it("refuses native mutations from history-only sessions", async () => {
    const s = setup();
    const session = await s.client.createSession(config, launch);
    const handle = session.describePersistence()!;
    await session.close();
    const history = await s.client.resumeSession(handle, config, launch, { purpose: "history" });
    await expect(history.setMode("build")).rejects.toThrow("REMOTE_CONTEXT_UNAVAILABLE");
    await expect(history.respondToPermission("id", { behavior: "allow" } as never)).rejects.toThrow(
      "REMOTE_CONTEXT_UNAVAILABLE",
    );
    await expect(history.run("edit")).rejects.toThrow("REMOTE_CONTEXT_UNAVAILABLE");
    expect(s.inner.setMode).not.toHaveBeenCalled();
  });
  it("preserves the native mode after it changes", async () => {
    const s = setup();
    const session = await s.client.createSession({ ...config, modeId: "build" }, launch);
    await session.setMode("plan");
    vi.mocked(s.inner.describePersistence).mockReturnValue({
      provider: "opencode",
      sessionId: "native-session",
      metadata: { cwd: config.cwd, modeId: "plan", thinkingOptionId: "low" },
    });
    expect(session.describePersistence()?.metadata).toMatchObject({
      modeId: "plan",
      thinkingOptionId: "low",
    });
  });
});
