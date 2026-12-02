import { describe, expect, test } from "vitest";
import {
  ModelServerDiscoveryCandidateSchema,
  ModelServerDiscoveryOptionsSchema,
  ModelServerDiscoveryRequestSchema,
  ModelServerDiscoveryResponseSchema,
} from "./model-server-discovery.js";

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
  modelCount: 2,
  modelIds: ["qwen2.5-coder:7b", "llama3.2"],
};

describe("model server discovery protocol", () => {
  test("accepts a discovery request with and without options", () => {
    expect(
      ModelServerDiscoveryRequestSchema.parse({
        type: "modelserver.discovery.request",
        requestId: "r1",
      }),
    ).toMatchObject({ requestId: "r1" });
    expect(
      ModelServerDiscoveryRequestSchema.parse({
        type: "modelserver.discovery.request",
        requestId: "r2",
        options: { mdns: true, localHostnames: ["workstation.local"], ports: [11434] },
      }),
    ).toMatchObject({ options: { mdns: true } });
  });

  test("enforces bounded options", () => {
    expect(() => ModelServerDiscoveryOptionsSchema.parse({ maxHosts: 0 })).toThrow();
    expect(() => ModelServerDiscoveryOptionsSchema.parse({ concurrency: 65 })).toThrow();
    expect(() => ModelServerDiscoveryOptionsSchema.parse({ probeTimeoutMs: 100 })).toThrow();
    expect(() => ModelServerDiscoveryOptionsSchema.parse({ deadlineMs: 500 })).toThrow();
    expect(() => ModelServerDiscoveryOptionsSchema.parse({ ports: [70000] })).toThrow();
    expect(() =>
      ModelServerDiscoveryOptionsSchema.parse({ localHostnames: Array(21).fill("a.local") }),
    ).toThrow();
  });

  test("accepts a bounded candidate and response", () => {
    const parsed = ModelServerDiscoveryResponseSchema.parse({
      type: "modelserver.discovery.response",
      payload: {
        requestId: "r",
        candidates: [candidate],
        diagnostics: [],
        truncated: false,
        deadlineReached: false,
        scannedHosts: 12,
      },
    });
    expect(parsed.payload.candidates[0]?.modelIds).toHaveLength(2);
    expect(ModelServerDiscoveryCandidateSchema.safeParse({ ...candidate, port: 0 }).success).toBe(
      false,
    );
  });

  test("caps candidates and strips unexpected fields", () => {
    expect(
      ModelServerDiscoveryCandidateSchema.parse({ ...candidate, apiKey: "secret" }),
    ).not.toHaveProperty("apiKey");
    expect(() =>
      ModelServerDiscoveryResponseSchema.parse({
        type: "modelserver.discovery.response",
        payload: {
          requestId: "r",
          candidates: Array(201).fill(candidate),
          diagnostics: [],
          truncated: true,
          deadlineReached: false,
          scannedHosts: 0,
        },
      }),
    ).toThrow();
  });
});
