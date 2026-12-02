import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { MutableDaemonConfigSchema } from "@getpaseo/protocol/messages";
import type { LocalModelEntry } from "@getpaseo/protocol/local-model-catalog";
import { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import { LocalModelCatalog, buildLocalModelProfile, parseSavedLocalModel } from "./catalog.js";

const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});
const model: LocalModelEntry = {
  key: "ollama:qwen",
  modelId: "qwen2.5-coder:14b-q4_K_M",
  displayName: "Qwen 2.5 Coder 14B",
  provider: "ollama",
  baseUrl: "http://127.0.0.1:11434/v1",
  location: "computer",
  capabilities: { text: true, tools: true },
  status: "available",
  validation: "metadata",
};

test("in-process catalog passes the host HTTP boundary to discovery, add, refresh and explicit inference", async () => {
  const h = harness();
  const fetcher = vi.fn<typeof fetch>();
  const catalog = new LocalModelCatalog({
    ...h,
    fetch: fetcher,
    runtimeAvailable: async () => true,
  });
  await catalog.execute({ operation: "discover" });
  expect(h.discover).toHaveBeenCalledWith({ fetch: fetcher });
  await catalog.execute({ operation: "connect", connection: { address: model.baseUrl } });
  expect(h.connect).toHaveBeenCalledWith({ address: model.baseUrl }, { fetch: fetcher });
  const saved = (
    await catalog.execute({
      operation: "add",
      connection: { address: model.baseUrl },
      modelId: model.modelId,
    })
  ).models[0]!;
  expect(h.inspect).toHaveBeenLastCalledWith({ address: model.baseUrl }, model.modelId, {
    inference: false,
    fetch: fetcher,
  });
  await catalog.execute({ operation: "list" });
  expect(h.connect).toHaveBeenLastCalledWith(expect.objectContaining({ address: model.baseUrl }), {
    fetch: fetcher,
  });
  await catalog.execute({ operation: "test", providerId: saved.providerId });
  expect(h.inspect).toHaveBeenLastCalledWith(
    expect.objectContaining({ address: model.baseUrl }),
    model.modelId,
    { inference: true, fetch: fetcher },
  );
});

test("an unqualified executor preserves discovery and saved data without agent readiness or inference", async () => {
  const h = harness();
  const saved = (
    await h.catalog.execute({
      operation: "add",
      connection: { address: model.baseUrl },
      modelId: model.modelId,
    })
  ).models[0]!;
  h.inspect.mockClear();
  h.connect.mockClear();
  const catalog = new LocalModelCatalog({
    ...h,
    agentUnavailableReason: "Store executor unavailable.",
  });
  expect((await catalog.execute({ operation: "discover" })).models).toEqual([model]);
  expect((await catalog.execute({ operation: "list" })).models[0]).toMatchObject({
    providerId: saved.providerId,
    status: "error",
    diagnostic: { code: "LOCAL_MODEL_RUNTIME_REQUIRED" },
  });
  for (const operation of ["add", "test"] as const)
    await expect(
      catalog.execute({
        operation,
        providerId: saved.providerId,
        connection: { address: model.baseUrl },
        modelId: model.modelId,
      }),
    ).rejects.toThrow("Store executor unavailable.");
  expect(h.inspect).not.toHaveBeenCalled();
  expect(h.connect).not.toHaveBeenCalled();
  expect(h.store.get().providers[saved.providerId!]).toBeDefined();
  expect(
    (await catalog.execute({ operation: "remove", providerId: saved.providerId })).models,
  ).toEqual([]);
});
function harness() {
  const home = mkdtempSync(path.join(os.tmpdir(), "amble-local-model-test-"));
  homes.push(home);
  const raw = new DaemonConfigStore(
    home,
    MutableDaemonConfigSchema.parse({
      mcp: { enabled: true, injectIntoAgents: true },
      providers: { codex: { enabled: true } },
    }),
  );
  // Mirrors the Session's synchronous view: a saved model is readable in the same tick.
  const store = {
    get: () => raw.get(),
    patch: (patch: Parameters<typeof raw.patchSync>[0]) => raw.patchSync(patch),
  };
  const discover = vi.fn(async () => ({ models: [model], servers: [] }));
  const connect = vi.fn(async () => ({ models: [model], servers: [] }));
  const inspect = vi.fn(async () => model);
  return {
    store,
    discover,
    connect,
    inspect,
    catalog: new LocalModelCatalog({
      store,
      discover,
      connect,
      inspect,
    }),
  };
}
test("discovery and empty saved inventory never save or contact unconfigured network servers", async () => {
  const h = harness();
  expect((await h.catalog.execute({ operation: "list" })).models).toEqual([]);
  expect(h.connect).not.toHaveBeenCalled();
  expect((await h.catalog.execute({ operation: "discover" })).models).toEqual([model]);
  expect(h.store.get().providers).toEqual({ codex: { enabled: true } });
});
test("one add preserves exact model ID, existing providers, and secrets outside model responses", async () => {
  const h = harness();
  const result = await h.catalog.execute({
    operation: "add",
    connection: { address: model.baseUrl, apiKey: "private-test-token" },
    modelId: model.modelId,
  });
  const added = result.models[0]!;
  expect(added.inferenceModelId).toBe(`local/${model.modelId}`);
  expect(added.status).toBe("ready");
  expect(JSON.stringify(result)).not.toContain("private-test-token");
  expect(h.store.get().providers.codex).toEqual({ enabled: true });
  const profile = h.store.get().providers[added.providerId!] as ReturnType<
    typeof buildLocalModelProfile
  >;
  expect(profile.extends).toBe("opencode");
  expect(JSON.stringify(profile.params)).not.toContain("private-test-token");
  expect(JSON.parse(profile.env!.OPENCODE_CONFIG_CONTENT!).provider.local.options.baseURL).toBe(
    model.baseUrl,
  );
  expect(JSON.parse(profile.env!.OPENCODE_CONFIG_CONTENT!).enabled_providers).toEqual(["local"]);
  expect(parseSavedLocalModel(profile.params, profile.env)?.connection.apiKey).toBe(
    "private-test-token",
  );
  const repeated = await h.catalog.execute({
    operation: "add",
    connection: { address: model.baseUrl },
    modelId: model.modelId,
  });
  expect(repeated.models[0]!.providerId).toBe(added.providerId);
  expect(Object.keys(h.store.get().providers)).toHaveLength(2);
});
test("offline and embedding-only models cannot be added", async () => {
  const h = harness();
  h.inspect.mockResolvedValueOnce({ ...model, status: "offline" });
  expect(
    (
      await h.catalog.execute({
        operation: "add",
        connection: { address: model.baseUrl },
        modelId: model.modelId,
      })
    ).models[0]!.status,
  ).toBe("offline");
  h.inspect.mockResolvedValueOnce({ ...model, capabilities: { embeddings: true, text: false } });
  await expect(
    h.catalog.execute({
      operation: "add",
      connection: { address: model.baseUrl },
      modelId: model.modelId,
    }),
  ).rejects.toMatchObject({ code: "LOCAL_MODEL_NOT_CHAT" });
  expect(Object.keys(h.store.get().providers)).toEqual(["codex"]);
});
test("saved refresh reconnects and explicit test uses saved credentials", async () => {
  const h = harness();
  const added = (
    await h.catalog.execute({
      operation: "add",
      connection: { address: model.baseUrl, apiKey: "private" },
      modelId: model.modelId,
    })
  ).models[0]!;
  expect((await h.catalog.execute({ operation: "list" })).models[0]!.status).toBe("ready");
  expect(h.connect).toHaveBeenCalledWith(expect.objectContaining({ apiKey: "private" }));
  await h.catalog.execute({ operation: "test", providerId: added.providerId });
  expect(h.inspect).toHaveBeenLastCalledWith(
    expect.objectContaining({ apiKey: "private" }),
    model.modelId,
    { inference: true },
  );
});
test("remove only removes saved local model profiles", async () => {
  const h = harness();
  await expect(
    h.catalog.execute({ operation: "remove", providerId: "codex" }),
  ).rejects.toMatchObject({ code: "LOCAL_MODEL_NOT_SAVED" });
  const added = (
    await h.catalog.execute({
      operation: "add",
      connection: { address: model.baseUrl },
      modelId: model.modelId,
    })
  ).models[0]!;
  expect(
    (await h.catalog.execute({ operation: "remove", providerId: added.providerId })).models,
  ).toEqual([]);
  expect(h.store.get().providers).toEqual({ codex: { enabled: true } });
});

test("a network server's provider is named after its computer", () => {
  const network: LocalModelEntry = {
    ...model,
    baseUrl: "http://192.168.1.50:1234/v1",
    location: "network",
  };
  expect(
    buildLocalModelProfile({ address: network.baseUrl, name: "Studio Mac" }, network).label,
  ).toBe("Studio Mac");
  expect(buildLocalModelProfile({ address: network.baseUrl }, network).label).toBe("192.168.1.50");
  expect(buildLocalModelProfile({ address: model.baseUrl }, model).label).toBe("Local · Ollama");
});

test("untrusted catalog fields cannot invoke OpenCode config interpolation", () => {
  expect(() =>
    buildLocalModelProfile(
      { address: model.baseUrl },
      { ...model, modelId: "{file:/private/file}" },
    ),
  ).toThrow("cannot be used safely");
  expect(() =>
    buildLocalModelProfile(
      { address: model.baseUrl },
      { ...model, displayName: "{env:PRIVATE_TOKEN}" },
    ),
  ).toThrow("cannot be used safely");
});

test("missing agent runtime does not save a model or claim readiness", async () => {
  const h = harness();
  const catalog = new LocalModelCatalog({
    store: h.store,
    inspect: h.inspect,
    runtimeAvailable: async () => false,
  });
  await expect(
    catalog.execute({
      operation: "add",
      connection: { address: model.baseUrl },
      modelId: model.modelId,
    }),
  ).rejects.toMatchObject({ code: "LOCAL_MODEL_RUNTIME_REQUIRED" });
  expect(h.inspect).not.toHaveBeenCalled();
  expect(Object.keys(h.store.get().providers)).toEqual(["codex"]);
});

test("saved metadata survives a sparse refresh", async () => {
  const h = harness();
  const added = (
    await h.catalog.execute({
      operation: "add",
      connection: { address: model.baseUrl },
      modelId: model.modelId,
    })
  ).models[0]!;
  h.connect.mockResolvedValueOnce({
    models: [{ ...model, capabilities: {}, contextLength: undefined, quantization: undefined }],
    servers: [
      { provider: "ollama", baseUrl: model.baseUrl, location: "computer", status: "connected" },
    ],
  });
  const refreshed = (await h.catalog.execute({ operation: "list" })).models[0]!;
  expect(refreshed.providerId).toBe(added.providerId);
  expect(refreshed.inferenceModelId).toBe(added.inferenceModelId);
  expect(refreshed.capabilities).toMatchObject({ text: true, tools: true });
});

test("saved discovery-unavailable servers use an inference inspection fallback", async () => {
  const h = harness();
  const added = (
    await h.catalog.execute({
      operation: "add",
      connection: { address: model.baseUrl },
      modelId: model.modelId,
    })
  ).models[0]!;
  h.connect.mockResolvedValueOnce({
    models: [],
    servers: [
      {
        provider: "ollama",
        baseUrl: model.baseUrl,
        location: "computer",
        status: "discovery-unavailable",
        diagnostic: { code: "LOCAL_MODEL_DISCOVERY_UNAVAILABLE", message: "Inventory unavailable" },
      },
    ],
  });
  h.inspect.mockResolvedValueOnce({ ...model, status: "ready", validation: "inference" });
  const refreshed = (await h.catalog.execute({ operation: "list" })).models[0]!;
  expect(h.inspect).toHaveBeenLastCalledWith(
    expect.objectContaining({ address: model.baseUrl }),
    model.modelId,
    { inference: true },
  );
  expect(refreshed.status).toBe("ready");
  expect(refreshed.providerId).toBe(added.providerId);
  expect(refreshed.inferenceModelId).toBe(added.inferenceModelId);
});
