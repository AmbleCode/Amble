import { expect, test } from "vitest";
import { ProviderSnapshotManager } from "../../../../server/agent/provider-snapshot-manager.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";

test("resolved managed remote adapter alone advertises experiment support; native remote OpenCode stays unsupported", () => {
  const remoteModels = [{ sourceServerId: "source", provider: "ollama", model: "fixture-model" }];
  const manager = new ProviderSnapshotManager({
    logger: createTestLogger(),
    // Registry inspection creates no context or native provider session.
    remoteContextAuthority: new Proxy(
      {},
      {
        get: () => {
          throw new Error("capability inspection cannot execute");
        },
      },
    ) as never,
    providerOverrides: {
      "remote-managed": {
        extends: "remote",
        label: "Managed remote",
        enabled: false,
        remoteModels,
      },
      "remote-native": {
        extends: "remote",
        label: "Native remote",
        enabled: false,
        remoteModels,
        params: { ambleRemoteExecutor: "opencode" },
      },
    },
  });
  try {
    const { providerDefinitions } = manager.getAgentManagerProviderState();
    expect(providerDefinitions["remote-managed"]).toMatchObject({
      isRemoteModel: true,
      supportsHarnessExperiments: true,
    });
    expect(providerDefinitions["remote-native"]?.isRemoteModel).toBe(true);
    expect(providerDefinitions["remote-native"]?.supportsHarnessExperiments).not.toBe(true);
  } finally {
    manager.destroy();
  }
});
