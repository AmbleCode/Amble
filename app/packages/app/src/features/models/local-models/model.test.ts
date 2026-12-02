import { describe, expect, it, vi } from "vitest";
import { createLocalModelsModel } from "./model";
import type {
  LocalModelCatalogResult,
  LocalModelEntry,
} from "@getpaseo/protocol/local-model-catalog";

const entry = (
  key: string,
  providerId = "p1",
  status: LocalModelEntry["status"] = "ready",
): LocalModelEntry => ({
  key,
  modelId: "llama3",
  displayName: "Llama 3",
  provider: "ollama",
  baseUrl: "http://localhost:11434",
  location: "computer",
  capabilities: {},
  status,
  providerId,
  inferenceModelId: "llama3",
});
const result = (models: LocalModelEntry[]): LocalModelCatalogResult => ({ models, servers: [] });

describe("local model catalog model", () => {
  it("lists and automatically keeps discovered results separate", async () => {
    const localModels = vi
      .fn()
      .mockResolvedValueOnce(result([]))
      .mockResolvedValueOnce(result([entry("d")]));
    const model = createLocalModelsModel({ localModels });
    await model.start();
    expect(model.getSnapshot().models).toEqual([]);
    expect(model.getSnapshot().discovered).toHaveLength(1);
    expect(localModels).toHaveBeenLastCalledWith({ operation: "discover" });
  });

  it("invalidates stale responses after a newer request", async () => {
    let resolveFirst!: (value: LocalModelCatalogResult) => void;
    const first = new Promise<LocalModelCatalogResult>((resolve) => {
      resolveFirst = resolve;
    });
    const localModels = vi
      .fn()
      .mockReturnValueOnce(first)
      .mockResolvedValueOnce(result([entry("new")]));
    const model = createLocalModelsModel({ localModels });
    const pending = model.list();
    await model.discover();
    resolveFirst(result([entry("old")]));
    await pending;
    expect(model.getSnapshot().discovered[0]?.key).toBe("new");
  });

  it("removes by provider id and updates tested saved status", async () => {
    const localModels = vi
      .fn()
      .mockResolvedValueOnce(result([entry("s", "provider-1", "offline")]))
      .mockResolvedValueOnce(result([entry("s", "provider-1", "ready")]));
    const model = createLocalModelsModel({ localModels });
    await model.list();
    await model.test("provider-1");
    expect(localModels).toHaveBeenLastCalledWith({ operation: "test", providerId: "provider-1" });
  });

  it("does not save failed additions and publishes a diagnostic", async () => {
    const localModels = vi.fn().mockRejectedValue(new Error("host detail"));
    const model = createLocalModelsModel({ localModels });
    await model.add("llama3");
    expect(model.getSnapshot().models).toEqual([]);
    expect(model.getSnapshot().diagnostic?.code).toBe("LOCAL_MODEL_HOST_UNAVAILABLE");
  });

  it("resets inferred provider when the manual address changes", () => {
    const model = createLocalModelsModel({ localModels: vi.fn() });
    model.manual(entry("saved", "ollama-provider"));
    expect(model.getSnapshot().provider).toBe("ollama");
    model.setField("address", "http://other-computer:1234");
    expect(model.getSnapshot().provider).toBeUndefined();
  });

  it("retains an authentication key for manual add", async () => {
    const localModels = vi.fn().mockResolvedValue(result([entry("manual", "provider-manual")]));
    const model = createLocalModelsModel({ localModels });
    model.manual();
    model.setField("address", "http://secure-host:1234");
    model.setField("apiKey", "secret");
    model.setField("modelId", "manual");
    await model.addManual();
    expect(localModels).toHaveBeenCalledWith(
      expect.objectContaining({
        operation: "add",
        connection: expect.objectContaining({ apiKey: "secret" }),
      }),
    );
  });

  it("retires a pending discovery when switching to a manual address", async () => {
    let resolve!: (value: LocalModelCatalogResult) => void;
    const localModels = vi.fn().mockReturnValue(
      new Promise<LocalModelCatalogResult>((done) => {
        resolve = done;
      }),
    );
    const model = createLocalModelsModel({ localModels });
    const pending = model.discover();
    model.manual();
    resolve(result([entry("stale")]));
    await pending;
    expect(model.getSnapshot().discovered).toEqual([]);
    expect(model.getSnapshot().phase).toBe("ready");
  });
});
