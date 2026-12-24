// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { beforeAll, beforeEach, describe, expect, test } from "vitest";
import pino from "pino";

import { createTestAmbleDaemon } from "../test-utils/amble-daemon.js";
import { DaemonClient } from "../test-utils/daemon-client.js";
import { canRunRealProvider, createRealProviderClients } from "./real-provider-test-config.js";
import { createTempDirSync, removeTempDirSync } from "../../test-utils/temp-dir.js";

function tmpCwd(): string {
  return createTempDirSync("daemon-real-opencode-invalid-mode-", { cleanup: "manual" });
}

async function createHarness(): Promise<{
  client: DaemonClient;
  daemon: Awaited<ReturnType<typeof createTestAmbleDaemon>>;
}> {
  const logger = pino({ level: "silent" });
  const daemon = await createTestAmbleDaemon({
    agentClients: createRealProviderClients(["opencode"], logger),
    logger,
  });
  const client = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws` });
  await client.connect();
  await client.fetchAgents({ subscribe: {} });
  return { client, daemon };
}

describe("daemon E2E (real opencode) - invalid mode handling", () => {
  let canRun = false;

  beforeAll(async () => {
    canRun = await canRunRealProvider("opencode");
  });

  beforeEach((context) => {
    if (!canRun) {
      context.skip();
    }
  });

  test("initial prompt with a nonexistent OpenCode mode fails instead of hanging forever", async () => {
    const cwd = tmpCwd();
    const { client, daemon } = await createHarness();

    try {
      const agent = await client.createAgent({
        provider: "opencode",
        cwd,
        title: "OpenCode invalid mode regression",
        modeId: "definitely-not-a-real-mode",
        initialPrompt: "hello",
      });

      const finish = await client.waitForFinish(agent.id, 30_000);
      expect(finish.status).toBe("error");
      expect(finish.error).toBeTruthy();

      const snapshot = await client.fetchAgent({ agentId: agent.id });
      expect(snapshot.agent?.status).toBe("error");
    } finally {
      await client.close().catch(() => undefined);
      await daemon.close();
      removeTempDirSync(cwd);
    }
  }, 60_000);
});
