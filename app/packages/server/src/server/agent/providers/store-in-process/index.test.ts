import { readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { RemoteContextStore } from "../../../../features/models/remote-models/index.js";
import type { AgentStreamEvent } from "../../agent-sdk-types.js";
import {
  StoreInProcessAgentClient,
  resolveStoreInferenceEndpoint,
  type StoreInProcessRuntime,
  type StoreRecipient,
} from "./index.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const roots: string[] = [];
const clients: StoreInProcessAgentClient[] = [];
afterEach(async () => {
  await Promise.all(clients.splice(0).map((agentClient) => agentClient.shutdown()));
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});
async function project() {
  const root = await createTempDir("amble-store-provider-", { cleanup: "manual" });
  roots.push(root);
  await writeFile(join(root, "main.ts"), "export const value = 1;\n");
  return root;
}

function stream(text: string, calls: Array<{ name: string; input: Record<string, unknown> }> = []) {
  const delta = {
    content: text,
    ...(calls.length
      ? {
          tool_calls: calls.map((call, index) => ({
            index,
            id: `vendor-${index}`,
            type: "function",
            function: { name: call.name, arguments: JSON.stringify(call.input) },
          })),
        }
      : {}),
  };
  return new Response(
    `data: ${JSON.stringify({ choices: [{ delta, finish_reason: calls.length ? "tool_calls" : "stop" }] })}\n\ndata: [DONE]\n\n`,
    { headers: { "Content-Type": "text/event-stream" } },
  );
}

function consent() {
  let active = true;
  const controller = new AbortController();
  const close = vi.fn();
  const openRecipientScope = vi.fn(async (_input: StoreRecipient) => {
    if (!active) throw new Error("MAC_APP_STORE_RECIPIENT_CONSENT_REQUIRED");
    return {
      signal: controller.signal,
      assertActive: async () => {
        if (!active) throw new Error("MAC_APP_STORE_RECIPIENT_CONSENT_REQUIRED");
      },
      close,
    };
  });
  return {
    runtime: { openRecipientScope } satisfies StoreInProcessRuntime,
    openRecipientScope,
    close,
    revoke() {
      active = false;
      controller.abort();
    },
  };
}

function client(options: Partial<ConstructorParameters<typeof StoreInProcessAgentClient>[0]> = {}) {
  const allowed = consent();
  const fetcher = vi.fn<typeof fetch>(async () => stream("done"));
  const value = new StoreInProcessAgentClient({
    provider: "local-fixture",
    label: "Local fixture",
    endpoint: {
      kind: "compatible",
      baseUrl: "http://127.0.0.1:11434/v1",
      modelPrefix: "local",
      local: { modelId: "fixture", provider: "ollama", contextLength: 8192 },
    },
    runtime: allowed.runtime,
    fetcher,
    ...options,
  });
  clients.push(value);
  return { client: value, fetcher, ...allowed };
}

test("account-free local inference runs the actual read/approval/edit/create loop through the gateway", async () => {
  const root = await project();
  const h = client();
  h.fetcher
    .mockResolvedValueOnce(stream("", [{ name: "read_file", input: { path: "main.ts" } }]))
    .mockResolvedValueOnce(
      stream("", [
        {
          name: "edit_file",
          input: { path: "main.ts", old_string: "value = 1", new_string: "value = 2" },
        },
      ]),
    )
    .mockResolvedValueOnce(
      stream("", [
        {
          name: "write_file",
          input: { path: "new.ts", content: "export const created = true;\n" },
        },
      ]),
    )
    .mockResolvedValueOnce(stream("finished"));
  const session = await h.client.createSession({
    provider: h.client.provider,
    cwd: root,
    modeId: "build",
  });
  let approvals = 0;
  const events: AgentStreamEvent[] = [];
  session.subscribe((event) => {
    events.push(event);
    if (event.type === "permission_requested") {
      approvals++;
      void session.respondToPermission(event.request.id, { behavior: "allow" });
    }
  });
  expect((await session.run("inspect and change this project")).finalText).toBe("finished");
  expect(await readFile(join(root, "main.ts"), "utf8")).toContain("value = 2");
  expect(await readFile(join(root, "new.ts"), "utf8")).toContain("created = true");
  expect(approvals).toBe(2);
  const lastBody = JSON.parse(String(h.fetcher.mock.calls.at(-1)?.[1]?.body));
  expect(
    lastBody.messages.some(
      (message: { role: string; content: string }) =>
        message.role === "tool" && message.content.includes("value = 1"),
    ),
  ).toBe(true);
  expect(lastBody.model).toBe("fixture");
  expect(new Headers(h.fetcher.mock.calls[0][1]?.headers).has("Authorization")).toBe(false);
  expect(events.some((event) => event.type === "turn_completed")).toBe(true);
  expect(h.close).toHaveBeenCalledTimes(h.openRecipientScope.mock.calls.length);
});

test.each(["plan", "build"])(
  "%s mode retains edit denial without changing the project",
  async (modeId) => {
    const root = await project();
    const h = client();
    h.fetcher
      .mockResolvedValueOnce(
        stream("", [
          { name: "edit_file", input: { path: "main.ts", old_string: "1", new_string: "2" } },
        ]),
      )
      .mockResolvedValueOnce(stream("denied"));
    const session = await h.client.createSession({
      provider: h.client.provider,
      cwd: root,
      modeId,
    });
    session.subscribe((event) => {
      if (event.type === "permission_requested")
        void session.respondToPermission(event.request.id, { behavior: "deny" });
    });
    await session.run("change value");
    expect(await readFile(join(root, "main.ts"), "utf8")).toContain("value = 1");
  },
);

test("tools deny traversal, a symlink to another approved root, secrets and shell execution", async () => {
  const root = await project();
  const outside = await project();
  await writeFile(join(outside, "outside.ts"), "PRIVATE_OUTSIDE_CONTENT");
  await writeFile(join(root, ".env"), "PRIVATE_KEY_CONTENT");
  await symlink(outside, join(root, "linked"), process.platform === "win32" ? "junction" : "dir");
  const h = client();
  h.fetcher
    .mockResolvedValueOnce(
      stream("", [
        { name: "read_file", input: { path: "../outside.ts" } },
        { name: "read_file", input: { path: "linked/outside.ts" } },
        { name: "read_file", input: { path: ".env" } },
        { name: "bash", input: { command: "write-outside-project" } },
        {
          name: "edit_file",
          input: { path: "linked/outside.ts", old_string: "PRIVATE", new_string: "changed" },
        },
      ]),
    )
    .mockResolvedValueOnce(stream("access denied"));
  const session = await h.client.createSession({
    provider: h.client.provider,
    cwd: root,
    modeId: "auto",
  });
  await session.run("try denied actions");
  expect(String(h.fetcher.mock.calls[1][1]?.body)).not.toContain("PRIVATE_OUTSIDE_CONTENT");
  expect(String(h.fetcher.mock.calls[1][1]?.body)).not.toContain("PRIVATE_KEY_CONTENT");
  expect(await readFile(join(outside, "outside.ts"), "utf8")).toBe("PRIVATE_OUTSIDE_CONTENT");
});

test("missing recipient permission prevents every network call", async () => {
  const root = await project();
  const h = client();
  h.revoke();
  const session = await h.client.createSession({ provider: h.client.provider, cwd: root });
  await expect(session.run("read the project")).rejects.toThrow();
  expect(h.fetcher).not.toHaveBeenCalled();
});

test("a rejected initial scope check closes the acquired recipient without network", async () => {
  const root = await project();
  const close = vi.fn();
  const h = client({
    runtime: {
      openRecipientScope: async () => ({
        signal: new AbortController().signal,
        close,
        assertActive: async () => {
          throw new Error("MAC_APP_STORE_RECIPIENT_CONSENT_REQUIRED");
        },
      }),
    },
  });
  const session = await h.client.createSession({ provider: h.client.provider, cwd: root });
  await expect(session.run("inspect")).rejects.toThrow("MAC_APP_STORE_RECIPIENT_CONSENT_REQUIRED");
  expect(close).toHaveBeenCalledOnce();
  expect(h.fetcher).not.toHaveBeenCalled();
});

test("a catalog-only grant cannot authorize completion even when the returned model is the sentinel", async () => {
  const root = await project();
  const openRecipientScope = vi.fn(async (input: StoreRecipient) => {
    if (input.purpose !== "catalog") throw new Error("MAC_APP_STORE_RECIPIENT_CONSENT_REQUIRED");
    return {
      signal: new AbortController().signal,
      assertActive: async () => undefined,
      close() {},
    };
  });
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ data: [{ id: "*" }] }));
  const h = client({
    provider: "direct-key-groq",
    endpoint: {
      kind: "compatible",
      modelPrefix: "groq",
      baseUrl: "https://api.groq.com/openai/v1",
      apiKey: "saved",
      catalog: "models",
    },
    models: [],
    runtime: { openRecipientScope },
    fetcher,
  });
  await h.client.fetchCatalog({ scope: "global", force: false });
  const session = await h.client.createSession({
    provider: h.client.provider,
    cwd: root,
    model: "groq/*",
  });
  await expect(session.run("inspect")).rejects.toThrow("MAC_APP_STORE_RECIPIENT_CONSENT_REQUIRED");
  expect(openRecipientScope.mock.calls.map(([input]) => input.purpose)).toEqual([
    "catalog",
    "completion",
  ]);
  expect(fetcher).toHaveBeenCalledOnce();
});

test("revocation during approval prevents the approved edit and subsequent inference", async () => {
  const root = await project();
  const h = client();
  h.fetcher.mockResolvedValueOnce(
    stream("", [
      { name: "edit_file", input: { path: "main.ts", old_string: "1", new_string: "2" } },
    ]),
  );
  const session = await h.client.createSession({
    provider: h.client.provider,
    cwd: root,
    modeId: "build",
  });
  session.subscribe((event) => {
    if (event.type === "permission_requested") {
      h.revoke();
      void session.respondToPermission(event.request.id, { behavior: "allow" });
    }
  });
  await expect(session.run("change value")).rejects.toThrow();
  expect(await readFile(join(root, "main.ts"), "utf8")).toContain("value = 1");
  expect(h.fetcher).toHaveBeenCalledTimes(1);
});

test("interrupt cancels the actual inference transport and closes the owned scope", async () => {
  const root = await project();
  const h = client();
  let transportSignal: AbortSignal | undefined;
  h.fetcher.mockImplementationOnce(async (_url, init) => {
    transportSignal = init?.signal ?? undefined;
    return new Promise<Response>((_resolve, reject) =>
      transportSignal!.addEventListener("abort", () => reject(new Error("stopped")), {
        once: true,
      }),
    );
  });
  const session = await h.client.createSession({ provider: h.client.provider, cwd: root });
  const pending = expect(session.run("wait for inference")).rejects.toThrow();
  await vi.waitFor(() => expect(h.fetcher).toHaveBeenCalledOnce());
  await session.interrupt();
  await pending;
  expect(transportSignal?.aborted).toBe(true);
  expect(h.close).toHaveBeenCalledTimes(1);
  expect((await session.run("continue after stopping")).finalText).toBe("done");
});

test("revocation rejects a late response even when the injected transport ignores cancellation", async () => {
  const root = await project();
  const h = client();
  let release!: (response: Response) => void;
  h.fetcher.mockImplementationOnce(
    () =>
      new Promise<Response>((resolve) => {
        release = resolve;
      }),
  );
  const session = await h.client.createSession({ provider: h.client.provider, cwd: root });
  const events: AgentStreamEvent[] = [];
  session.subscribe((event) => events.push(event));
  const pending = expect(session.run("wait")).rejects.toThrow();
  await vi.waitFor(() => expect(h.fetcher).toHaveBeenCalledOnce());
  h.revoke();
  release(stream("PRIVATE_LATE_RESPONSE"));
  await pending;
  expect(JSON.stringify(events)).not.toContain("PRIVATE_LATE_RESPONSE");
  expect(h.close).toHaveBeenCalledTimes(1);
});

test("BYOK history reopens through the existing context store and switching pins a new exact recipient", async () => {
  const root = await project();
  const contextRoot = await project();
  const h = client({
    provider: "direct-key-groq",
    endpoint: {
      kind: "compatible",
      modelPrefix: "groq",
      baseUrl: "https://api.groq.com/openai/v1",
      apiKey: "PRIVATE_SAVED_KEY",
    },
    models: [
      { provider: "direct-key-groq", id: "groq/one", label: "One" },
      { provider: "direct-key-groq", id: "groq/two", label: "Two" },
    ],
    contextStore: new RemoteContextStore(contextRoot),
    contextAuthority: { authorize: async () => undefined },
  });
  const launch = { agentId: "agent-1", workspaceId: "workspace-1" };
  const first = await h.client.createSession(
    { provider: h.client.provider, cwd: root, model: "groq/one" },
    launch,
  );
  await first.run("first request");
  const handle = first.describePersistence()!;
  await first.close();
  const second = await h.client.resumeSession(handle, { cwd: root, model: "groq/one" }, launch);
  await second.setModel!("groq/two");
  await second.run("continue");
  const last = JSON.parse(String(h.fetcher.mock.calls.at(-1)?.[1]?.body));
  expect(last.model).toBe("two");
  expect(JSON.stringify(last.messages)).toContain("first request");
  expect(h.openRecipientScope.mock.calls.at(-1)?.[0].model).toBe("groq/two");
  expect(JSON.stringify(handle)).not.toContain("PRIVATE_SAVED_KEY");
  expect(h.fetcher.mock.calls.every(([, init]) => init?.redirect === "error")).toBe(true);
  await expect(second.setModel!("another-vendor/model")).rejects.toThrow();
});

test("configured profile resolution uses only the matching saved key owner and rejects unsupported executors", () => {
  expect(
    resolveStoreInferenceEndpoint({
      provider: "direct-key-groq",
      baseProvider: "pi",
      params: {
        ambleDirectKey: true,
        ambleDirectKeyProvider: "groq",
        ambleDirectModelProvider: "groq",
      },
      env: { GROQ_API_KEY: "saved" },
    }),
  ).toMatchObject({ kind: "compatible", apiKey: "saved", modelPrefix: "groq" });
  for (const entry of [
    {
      provider: "cli-account-groq",
      baseProvider: "pi",
      params: { ambleCliAccount: true },
      env: { GROQ_API_KEY: "saved" },
    },
    {
      provider: "direct-key-groq",
      baseProvider: "opencode",
      params: {
        ambleDirectKey: true,
        ambleDirectKeyProvider: "groq",
        ambleDirectModelProvider: "groq",
      },
      env: { GROQ_API_KEY: "saved" },
    },
    {
      provider: "direct-key-groq",
      baseProvider: "pi",
      params: {
        ambleDirectKey: true,
        ambleDirectKeyProvider: "groq",
        ambleDirectModelProvider: "groq",
      },
      env: {},
    },
    {
      provider: "direct-key-groq",
      baseProvider: "pi",
      params: {
        ambleDirectKey: true,
        ambleDirectKeyProvider: "groq",
        ambleDirectModelProvider: "groq",
      },
      env: { GROQ_API_KEY: "saved", OPENAI_BASE_URL: "https://undisclosed.invalid" },
    },
  ])
    expect(resolveStoreInferenceEndpoint(entry)).toBeNull();
});

test("unqualified dialects and routing gateways stay withheld without changing saved key data", () => {
  for (const [source, modelProvider, keyEnv] of [
    ["xiaomi", "xiaomi", "XIAOMI_API_KEY"],
    ["minimax", "minimax", "MINIMAX_API_KEY"],
    ["openrouter", "openrouter", "OPENROUTER_API_KEY"],
    ["vercel-ai-gateway", "vercel-ai-gateway", "AI_GATEWAY_API_KEY"],
    ["huggingface", "huggingface", "HF_TOKEN"],
  ] as const) {
    const input = {
      provider: `direct-key-${source}`,
      baseProvider: "pi",
      params: {
        ambleDirectKey: true,
        ambleDirectKeyProvider: source,
        ambleDirectModelProvider: modelProvider,
      },
      env: { [keyEnv]: "saved-private-key" },
    };
    const before = structuredClone(input);
    expect(resolveStoreInferenceEndpoint(input)).toBeNull();
    expect(input).toEqual(before);
  }
});

test.each([
  "https://openrouter.ai/api/v1",
  "https://ai-gateway.vercel.sh/v1",
  "https://router.huggingface.co/v1",
  "https://api.minimax.io/v1",
  "https://api.minimaxi.com/v1",
  "https://api.xiaomimimo.com/v1",
])("saved compatible-server profiles cannot bypass the withheld endpoint %s", (baseUrl) => {
  const input = {
    provider: "local-fixture",
    baseProvider: "opencode",
    env: { AMBLE_LOCAL_MODEL_API_KEY: "saved-private-key" },
    params: {
      localModel: {
        connection: { address: baseUrl, provider: "openai" },
        model: {
          key: "fixture",
          modelId: "fixture",
          displayName: "Fixture",
          provider: "openai",
          baseUrl,
          location: "network",
          capabilities: { text: true },
          status: "ready",
        },
      },
    },
  };
  const before = structuredClone(input);
  expect(resolveStoreInferenceEndpoint(input)).toBeNull();
  expect(input).toEqual(before);
});

test("unproven model-list APIs require configured exact models and perform no GET", async () => {
  const h = client({
    provider: "direct-key-fireworks",
    endpoint: {
      kind: "compatible",
      modelPrefix: "fireworks",
      baseUrl: "https://api.fireworks.ai/inference/v1",
      apiKey: "saved",
      catalog: "configured",
    },
    models: [],
  });
  await expect(h.client.fetchCatalog({ scope: "global", force: false })).rejects.toThrow(
    "Add an exact model",
  );
  expect(h.fetcher).not.toHaveBeenCalled();
  expect(h.openRecipientScope).not.toHaveBeenCalled();
  const configured = client({
    provider: "direct-key-fireworks",
    endpoint: {
      kind: "compatible",
      modelPrefix: "fireworks",
      baseUrl: "https://api.fireworks.ai/inference/v1",
      apiKey: "saved",
      catalog: "configured",
    },
    models: [
      {
        provider: "direct-key-fireworks",
        id: "fireworks/accounts/fireworks/models/fixture",
        label: "Fixture",
      },
    ],
  });
  expect(
    (await configured.client.fetchCatalog({ scope: "global", force: false })).models,
  ).toHaveLength(1);
  expect(configured.fetcher).not.toHaveBeenCalled();
});

test("off/on during a held private checkpoint denies the old turn and a later explicit turn opens a fresh scope", async () => {
  const root = await project();
  const contextStore = new RemoteContextStore(await project());
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let waiting = false;
  const createContext = contextStore.create.bind(contextStore);
  vi.spyOn(contextStore, "create").mockImplementation(async (identity) => {
    const context = await createContext(identity);
    const complete = context.completeTurn.bind(context);
    context.completeTurn = async (...args) => {
      waiting = true;
      await held;
      await complete(...args);
    };
    return context;
  });
  let generation = 1;
  const close = vi.fn();
  const openRecipientScope = vi.fn(async () => {
    const pinned = generation;
    return {
      signal: new AbortController().signal,
      close,
      assertActive: async () => {
        if (generation !== pinned) throw new Error("MAC_APP_STORE_RECIPIENT_CONSENT_REQUIRED");
      },
    };
  });
  const h = client({
    runtime: { openRecipientScope },
    contextStore,
    contextAuthority: { authorize: async () => undefined },
  });
  const session = await h.client.createSession(
    { provider: h.client.provider, cwd: root },
    { agentId: "agent", workspaceId: "workspace" },
  );
  const events: AgentStreamEvent[] = [];
  session.subscribe((event) => events.push(event));
  h.fetcher.mockResolvedValueOnce(stream("OLD_TURN_REPLY"));
  const pending = expect(session.run("first")).rejects.toThrow(
    "MAC_APP_STORE_RECIPIENT_CONSENT_REQUIRED",
  );
  await vi.waitFor(() => expect(waiting).toBe(true));
  generation += 2; // Withdrawal followed by a new grant before the old checkpoint resumes.
  release();
  await pending;
  expect(JSON.stringify(events)).not.toContain("OLD_TURN_REPLY");
  expect(openRecipientScope).toHaveBeenCalledTimes(1);
  expect(close).toHaveBeenCalledTimes(1);
  expect((await session.run("a new explicit turn")).finalText).toBe("done");
  expect(openRecipientScope).toHaveBeenCalledTimes(2);
  expect(close).toHaveBeenCalledTimes(2);
});

test("original execution authority lost during recipient preparation prevents the actual fetch", async () => {
  const root = await project();
  let authorized = true;
  let originalChecked = false;
  const runtime: StoreInProcessRuntime = {
    openRecipientScope: async () => ({
      signal: new AbortController().signal,
      close() {},
      async assertActive() {
        if (originalChecked) authorized = false;
      },
    }),
  };
  const h = client({ runtime });
  const session = await h.client.createSession({ provider: h.client.provider, cwd: root });
  await expect(
    session.run("inspect", {
      assertRemoteExecutionAuthority: async () => {
        originalChecked = true;
        if (!authorized) throw new Error("HOST_AUTHORITY_REVOKED");
      },
    }),
  ).rejects.toThrow();
  expect(h.fetcher).not.toHaveBeenCalled();
});

test("JSON tool-request data still runs the existing approved project gateway loop", async () => {
  const root = await project();
  const dataStream = (output: unknown) =>
    new Response(
      `data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(output) }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`,
    );
  const h = client({
    provider: "direct-key-google",
    endpoint: {
      kind: "compatible",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      modelPrefix: "google",
      apiKey: "saved",
      toolTransport: "json-data",
    },
    models: [{ provider: "direct-key-google", id: "google/fixture", label: "Fixture" }],
  });
  h.fetcher
    .mockResolvedValueOnce(
      dataStream({
        text: "",
        toolCalls: [
          {
            id: "call",
            name: "edit_file",
            arguments: JSON.stringify({
              path: "main.ts",
              old_string: "value = 1",
              new_string: "value = 2",
            }),
          },
        ],
      }),
    )
    .mockResolvedValueOnce(dataStream({ text: "changed", toolCalls: [] }));
  const session = await h.client.createSession({
    provider: h.client.provider,
    cwd: root,
    model: "google/fixture",
    modeId: "build",
  });
  let approvals = 0;
  session.subscribe((event) => {
    if (event.type === "permission_requested") {
      approvals++;
      void session.respondToPermission(event.request.id, { behavior: "allow" });
    }
  });
  expect((await session.run("change value")).finalText).toBe("changed");
  expect(await readFile(join(root, "main.ts"), "utf8")).toContain("value = 2");
  expect(approvals).toBe(1);
  expect(JSON.parse(String(h.fetcher.mock.calls[0][1]?.body)).tools).toBeUndefined();
});

test.each(["https://api.deepseek.com", "https://generativelanguage.googleapis.com/v1beta/openai"])(
  "saved compatible profile for %s uses endpoint-owned JSON tool data despite native metadata",
  async (baseUrl) => {
    const root = await project();
    const endpoint = resolveStoreInferenceEndpoint({
      provider: "local-fixture",
      baseProvider: "opencode",
      env: { AMBLE_LOCAL_MODEL_API_KEY: "saved-private-key" },
      params: {
        localModel: {
          connection: { address: baseUrl, provider: "openai" },
          model: {
            key: "fixture",
            modelId: "fixture",
            displayName: "Fixture",
            provider: "openai",
            baseUrl,
            location: "network",
            capabilities: { text: true, tools: true },
            status: "ready",
          },
        },
      },
    });
    expect(endpoint?.local?.nativeToolCalls).toBe(true);
    const h = client({ endpoint: endpoint! });
    const dataStream = (value: unknown) =>
      new Response(
        `data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(value) }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`,
      );
    h.fetcher
      .mockResolvedValueOnce(
        dataStream({
          text: "",
          toolCalls: [{ id: "read", name: "read_file", arguments: '{"path":"main.ts"}' }],
        }),
      )
      .mockResolvedValueOnce(dataStream({ text: "inspected", toolCalls: [] }));
    const session = await h.client.createSession({
      provider: h.client.provider,
      cwd: root,
      modeId: "plan",
    });
    expect((await session.run("inspect")).finalText).toBe("inspected");
    const body = JSON.parse(String(h.fetcher.mock.calls[1][1]?.body));
    expect(body.tools).toBeUndefined();
    expect(body.tool_choice).toBeUndefined();
    expect(body.messages.map((message: { role: string }) => message.role)).toEqual([
      "system",
      "user",
    ]);
    const canonical = JSON.parse(body.messages[1].content);
    expect(canonical.messages.some((message: { role: string }) => message.role === "tool")).toBe(
      true,
    );
    for (const message of body.messages) {
      expect(message.tool_calls).toBeUndefined();
      expect(message.tool_call_id).toBeUndefined();
      expect(message.reasoning_content).toBeUndefined();
      expect(message.thought_signature).toBeUndefined();
    }
  },
);

test.each(["length", "refusal", "function_call"])(
  "JSON tool data with %s cannot request approval or edit the project",
  async (failure) => {
    const root = await project();
    const h = client({
      provider: "direct-key-google",
      endpoint: {
        kind: "compatible",
        baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
        modelPrefix: "google",
        apiKey: "saved",
        toolTransport: "json-data",
      },
      models: [{ provider: "direct-key-google", id: "google/fixture", label: "Fixture" }],
    });
    const output = {
      text: "",
      toolCalls: [
        {
          id: "call",
          name: "edit_file",
          arguments: JSON.stringify({
            path: "main.ts",
            old_string: "value = 1",
            new_string: "value = 2",
          }),
        },
      ],
    };
    let extra: Record<string, unknown> = {};
    if (failure === "refusal") extra = { refusal: "I cannot comply" };
    else if (failure === "function_call")
      extra = { function_call: { name: "edit_file", arguments: output.toolCalls[0]!.arguments } };
    h.fetcher.mockResolvedValueOnce(
      new Response(
        `data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(output), ...extra }, finish_reason: failure === "length" ? "length" : "stop" }] })}\n\ndata: [DONE]\n\n`,
      ),
    );
    const session = await h.client.createSession({
      provider: h.client.provider,
      cwd: root,
      model: "google/fixture",
      modeId: "build",
    });
    const events: AgentStreamEvent[] = [];
    session.subscribe((event) => events.push(event));
    await expect(session.run("change value")).rejects.toThrow("SOURCE_FAILED");
    expect(events.some((event) => event.type === "permission_requested")).toBe(false);
    expect(await readFile(join(root, "main.ts"), "utf8")).toContain("value = 1");
  },
);
