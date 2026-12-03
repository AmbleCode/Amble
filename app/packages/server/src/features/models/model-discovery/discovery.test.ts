import { expect, test, vi } from "vitest";
import type { LocalModelEntry } from "@getpaseo/protocol/local-model-catalog";
import { ModelServerDiscovery } from "./discovery.js";
import type {
  ModelServerDiscoveryEnvironment,
  ModelServerDiscoveryResult,
} from "../../../integrations/model-server-discovery/index.js";

const model = (index: number): LocalModelEntry => ({
  key: `k${index}`,
  modelId: `model-${index}`,
  displayName: `Model ${index}`,
  provider: "ollama",
  baseUrl: "http://192.168.1.20:11434/v1",
  location: "network",
  capabilities: {},
  status: "available",
});

const environment: ModelServerDiscoveryEnvironment = {
  listPrivateIpv4: () => [],
  resolveLocalHostname: async () => [],
  probe: async () => ({ models: [], servers: [] }),
};

test("maps only bounded evidence to the wire contract", async () => {
  const discover = vi.fn(
    async (): Promise<ModelServerDiscoveryResult> => ({
      candidates: [
        {
          id: "http://192.168.1.20:11434",
          address: "http://192.168.1.20:11434",
          baseUrl: "http://192.168.1.20:11434/v1",
          host: "192.168.1.20",
          port: 11434,
          provider: "ollama",
          location: "network",
          source: "lan",
          status: "reachable",
          models: Array.from({ length: 25 }, (_value, index) => model(index)),
          modelCount: 25,
        },
      ],
      diagnostics: [],
      truncated: false,
      deadlineReached: false,
      scannedHosts: 4,
    }),
  );
  const discovery = new ModelServerDiscovery({ environment, discover });
  const result = await discovery.discover({ lan: true, ports: [11434] });
  expect(discover).toHaveBeenCalledWith(environment, { lan: true, ports: [11434] });
  expect(result.candidates[0]?.modelIds).toHaveLength(20);
  expect(result.candidates[0]?.modelCount).toBe(25);
  expect(result.candidates[0]).not.toHaveProperty("models");
});

test("discovery owns no save surface", () => {
  const discovery = new ModelServerDiscovery({ environment });
  expect(Object.getOwnPropertyNames(Object.getPrototypeOf(discovery))).toEqual([
    "constructor",
    "discover",
  ]);
});
