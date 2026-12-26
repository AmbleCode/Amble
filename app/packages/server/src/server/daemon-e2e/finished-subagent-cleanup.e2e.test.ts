import { mkdirSync, mkdtempSync } from "node:fs";
import path from "node:path";
import { PARENT_AGENT_ID_LABEL } from "@getpaseo/protocol/agent-labels";
import { expect, test, vi } from "vitest";
import { DaemonClient } from "../test-utils/daemon-client.js";
import { createTestAgentClients } from "../test-utils/fake-agent-client.js";
import { createTestPaseoDaemon } from "../test-utils/paseo-daemon.js";
import { removeTempDirSync } from "../../test-utils/temp-dir.js";

test("the host archives a finished subagent only while the setting is on", async () => {
  const artifactRoot = path.resolve(".artifacts");
  mkdirSync(artifactRoot, { recursive: true });
  const cwd = mkdtempSync(path.join(artifactRoot, "subagent-cleanup-"));
  let daemon: Awaited<ReturnType<typeof createTestPaseoDaemon>> | undefined;
  let client: DaemonClient | undefined;
  try {
    daemon = await createTestPaseoDaemon({
      paseoHomeRoot: path.join(cwd, "home"),
      staticDir: path.join(cwd, "static"),
      pluginsEnabled: false,
      agentClients: createTestAgentClients(),
    });
    client = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws` });
    await client.connect();
    const parent = await client.createAgent({ config: { provider: "codex", cwd } });
    const runChild = async () => {
      const child = await client!.createAgent({
        config: { provider: "codex", cwd },
        workspaceId: parent.workspaceId,
        labels: { [PARENT_AGENT_ID_LABEL]: parent.id },
      });
      await client!.sendMessage(child.id, "Say done");
      await client!.waitForFinish(child.id);
      return child.id;
    };
    const archivedAt = async (agentId: string) =>
      (await client!.fetchAgent({ agentId }))?.agent.archivedAt ?? null;

    const kept = await runChild();
    await client.patchDaemonConfig({ autoArchiveFinishedSubagents: true });
    const archived = await runChild();

    await vi.waitFor(async () => expect(await archivedAt(archived)).not.toBeNull(), {
      timeout: 10_000,
    });
    expect(await archivedAt(kept)).toBeNull();
    expect(await archivedAt(parent.id)).toBeNull();
  } finally {
    await client?.close();
    await daemon?.close();
    removeTempDirSync(cwd);
  }
});
