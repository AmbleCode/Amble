import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, it } from "vitest";
import { createTestPaseoDaemon } from "../../../server/test-utils/paseo-daemon.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
import { ambleGatesOff } from "./store.js";

// Through the daemon's own wiring: the draft once counted every agent as a Bot here.
it("reaches the owner's agent on a running host, until someone else steers it", async () => {
  const root = await createTempDir("amble-permissions-daemon-", { cleanup: "manual" });
  const cwd = await createTempDir("amble-permissions-work-", { cleanup: "manual" });
  await mkdir(path.join(root, ".paseo"), { recursive: true });
  await writeFile(path.join(root, ".paseo", "amble-permissions.json"), '{"on":false}');
  const host = await createTestPaseoDaemon({ paseoHomeRoot: root, cleanup: false });
  try {
    const { agentManager } = host.daemon;
    const agent = await agentManager.createAgent({ provider: "codex", cwd }, undefined, {
      workspaceId: undefined,
    });
    expect(await ambleGatesOff(agent.id)).toBe(true);
    for await (const _event of agentManager.streamAgent(agent.id, "hello", {
      clientMessageId: "channel-event-1",
    })) {
      // Only the turn's origin matters here.
    }
    expect(await ambleGatesOff(agent.id)).toBe(false);
  } finally {
    await host.close();
    await removeTempDir(root);
    await removeTempDir(cwd);
  }
});
