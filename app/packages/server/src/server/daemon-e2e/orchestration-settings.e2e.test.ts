import { mkdirSync, mkdtempSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { loadConfig } from "../config.js";
import { DaemonClient } from "../test-utils/daemon-client.js";
import { createTestAgentClients } from "../test-utils/fake-agent-client.js";
import { createTestPaseoDaemon } from "../test-utils/paseo-daemon.js";
import { removeTempDirSync } from "../../test-utils/temp-dir.js";

test("the model orchestration switch and choices are saved by the running computer", async () => {
  const artifactRoot = path.resolve(".artifacts");
  mkdirSync(artifactRoot, { recursive: true });
  const cwd = mkdtempSync(path.join(artifactRoot, "orchestration-"));
  let daemon: Awaited<ReturnType<typeof createTestPaseoDaemon>> | undefined;
  let client: DaemonClient | undefined;
  const chosen = {
    orchestrator: { provider: "codex", model: "gpt-5.4" },
    subAgents: [{ provider: "claude", model: "opus" }],
  };
  try {
    daemon = await createTestPaseoDaemon({
      paseoHomeRoot: path.join(cwd, "home"),
      staticDir: path.join(cwd, "static"),
      pluginsEnabled: false,
      agentClients: createTestAgentClients(),
    });
    client = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws` });
    await client.connect();
    const turnedOn = await client.patchDaemonConfig({ orchestration: { enabled: true } });
    expect(turnedOn.config.orchestration?.enabled).toBe(true);
    expect(turnedOn.config.orchestration?.workerPermissionLevel).toBeNull();
    await client.patchDaemonConfig({
      orchestration: { ...chosen, maxConcurrentWorkers: 3, workerPermissionLevel: "auto" },
    });

    const expected = {
      enabled: true,
      maxConcurrentWorkers: 3,
      workerPermissionLevel: "auto",
      ...chosen,
    };
    const { config } = await client.getDaemonConfig();
    expect(config.orchestration).toEqual(expected);
    // What the next start reads from the saved file.
    expect(loadConfig(daemon.paseoHome, { env: {} }).orchestration).toEqual(expected);
  } finally {
    await client?.close();
    await daemon?.close();
    removeTempDirSync(cwd);
  }
});
