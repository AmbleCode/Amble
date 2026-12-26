import { beforeEach, expect, test, vi } from "vitest";
import { connectToDaemon } from "./client.js";

const mocks = vi.hoisted(() => ({
  configs: [] as Array<Record<string, unknown>>,
  ready: vi.fn(),
  identity: vi.fn(async (home: string) => `client:${home}`),
  localCredential: vi.fn((home: string, target: string): string | null =>
    target === "127.0.0.1:4567" ? `test-local-credential:${home}` : null,
  ),
}));
vi.mock("@getpaseo/server/daemon-files", () => ({
  waitForDaemonReady: mocks.ready,
  resolvePaseoHome: () => "default-amble-home",
  readAmbleEnv: () => undefined,
  readLegacyLocalCredentialForTarget: mocks.localCredential,
}));
vi.mock("./client-id.js", () => ({ getOrCreateCliClientId: mocks.identity }));
// The command line builds its client through the lean entry point, attaching the
// Amble RPC layer on demand.
vi.mock("@getpaseo/client/node/lean", () => ({
  parseHostTarget: () => ({}),
  createLeanRpcHostClient: async (_host: string, config: Record<string, unknown>) => {
    mocks.configs.push(config);
    return { connect: async () => {}, close: async () => {} };
  },
}));
beforeEach(() => {
  vi.clearAllMocks();
  mocks.configs.length = 0;
  mocks.ready.mockResolvedValue({ pid: 123, listen: "127.0.0.1:4567" });
});

test("local selections reuse their own home identity instead of the default client identity", async () => {
  const first = await connectToDaemon({ target: { kind: "instance", home: "selected-a" } });
  const second = await connectToDaemon({ target: { kind: "instance", home: "selected-b" } });
  expect(mocks.identity.mock.calls).toEqual([["selected-a"], ["selected-b"]]);
  expect(mocks.configs.map((config) => config.clientId)).toEqual([
    "client:selected-a",
    "client:selected-b",
  ]);
  expect(mocks.localCredential.mock.calls).toEqual([
    ["selected-a", "127.0.0.1:4567"],
    ["selected-b", "127.0.0.1:4567"],
  ]);
  expect(mocks.configs.map((config) => (config.localCredential as () => string)())).toEqual([
    "test-local-credential:selected-a",
    "test-local-credential:selected-b",
  ]);
  await first.close();
  await second.close();
});

test("an explicit endpoint uses the isolated default client identity without inspecting a daemon home", async () => {
  const client = await connectToDaemon({ target: { kind: "endpoint", host: "127.0.0.1:4567" } });
  expect(mocks.ready).not.toHaveBeenCalled();
  expect(mocks.identity).toHaveBeenCalledWith("default-amble-home");
  expect(mocks.localCredential).toHaveBeenCalledWith("default-amble-home", "127.0.0.1:4567");
  await client.close();
});
