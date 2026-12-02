import { describe, expect, it, vi } from "vitest";
import type { LocalModelCatalogResult } from "@getpaseo/protocol/local-model-catalog";
import { createModelDiscoveryModel, type ModelServerDiscoveryPayload } from "./model";

const candidate = {
  id: "http://192.168.1.20:11434",
  address: "http://192.168.1.20:11434",
  baseUrl: "http://192.168.1.20:11434/v1",
  host: "192.168.1.20",
  port: 11434,
  provider: "ollama" as const,
  location: "network" as const,
  source: "lan" as const,
  status: "reachable" as const,
  modelCount: 1,
  modelIds: ["llama3"],
};
const payload = (
  candidates: ModelServerDiscoveryPayload["candidates"] = [candidate],
): ModelServerDiscoveryPayload => ({
  requestId: "req",
  candidates,
  diagnostics: [],
  truncated: false,
  deadlineReached: false,
  scannedHosts: 2,
});
const catalog = (models: LocalModelCatalogResult["models"] = []): LocalModelCatalogResult => ({
  models,
  servers: [],
});

describe("model discovery app controller", () => {
  it("lists candidates and bounds from a scan", async () => {
    const discovery = { discoverModelServers: vi.fn().mockResolvedValue(payload()) };
    const localModels = vi.fn().mockResolvedValue(catalog());
    const model = createModelDiscoveryModel({ discovery, localModels: { localModels } });
    await model.scan({ lan: true });
    expect(model.getSnapshot()).toMatchObject({
      phase: "ready",
      candidates: [candidate],
      truncated: false,
      deadlineReached: false,
      scannedHosts: 2,
    });
    expect(discovery.discoverModelServers).toHaveBeenCalledWith({ lan: true });
  });

  it("surfaces bounded timeout and truncation state", async () => {
    const discovery = {
      discoverModelServers: vi.fn().mockResolvedValue({
        ...payload([]),
        truncated: true,
        deadlineReached: true,
        scannedHosts: 12,
      }),
    };
    const model = createModelDiscoveryModel({
      discovery,
      localModels: { localModels: vi.fn() },
    });
    await model.scan({ mdns: true });
    expect(model.getSnapshot()).toMatchObject({
      phase: "ready",
      candidates: [],
      truncated: true,
      deadlineReached: true,
      scannedHosts: 12,
    });
  });

  it("invalidates a stale scan", async () => {
    let resolveFirst!: (value: ModelServerDiscoveryPayload) => void;
    const first = new Promise<ModelServerDiscoveryPayload>((resolve) => {
      resolveFirst = resolve;
    });
    const discovery = {
      discoverModelServers: vi.fn().mockReturnValueOnce(first).mockResolvedValueOnce(payload([])),
    };
    const model = createModelDiscoveryModel({ discovery, localModels: { localModels: vi.fn() } });
    const pending = model.scan();
    await model.scan();
    resolveFirst(payload([candidate]));
    await pending;
    expect(model.getSnapshot().candidates).toEqual([]);
  });

  it("hands a candidate to the connect path only, never saving", async () => {
    const localModels = vi.fn().mockResolvedValue(catalog());
    const model = createModelDiscoveryModel({
      discovery: { discoverModelServers: vi.fn() },
      localModels: { localModels },
    });
    await model.connect(candidate);
    expect(localModels).toHaveBeenCalledTimes(1);
    expect(localModels).toHaveBeenCalledWith({
      operation: "connect",
      connection: { address: candidate.address, provider: "ollama" },
    });
    expect(model.getSnapshot().selected).toEqual(candidate);
    expect(model.getSnapshot().saved).toBeUndefined();
  });

  it("saves only through the explicit add operation", async () => {
    const saved = {
      key: "k",
      modelId: "llama3",
      displayName: "Llama 3",
      provider: "ollama" as const,
      baseUrl: "http://192.168.1.20:11434/v1",
      location: "network" as const,
      capabilities: {},
      status: "ready" as const,
      providerId: "local-1",
    };
    const localModels = vi.fn().mockResolvedValue(catalog([saved]));
    const model = createModelDiscoveryModel({
      discovery: { discoverModelServers: vi.fn() },
      localModels: { localModels },
    });
    await model.add(candidate, "llama3");
    expect(localModels).toHaveBeenCalledWith({
      operation: "add",
      modelId: "llama3",
      connection: { address: candidate.address, provider: "ollama" },
    });
    expect(model.getSnapshot().saved).toEqual(saved);
  });

  it("reports a host diagnostic when discovery fails", async () => {
    const model = createModelDiscoveryModel({
      discovery: { discoverModelServers: vi.fn().mockRejectedValue(new Error("host detail")) },
      localModels: { localModels: vi.fn() },
    });
    await model.scan();
    expect(model.getSnapshot().phase).toBe("error");
    expect(model.getSnapshot().diagnostic?.code).toBe("MODEL_DISCOVERY_HOST_UNAVAILABLE");
  });
});
