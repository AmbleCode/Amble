import { expect, test } from "vitest";

import { DaemonClient } from "../test-utils/daemon-client.js";
import { createTestPaseoDaemon } from "../test-utils/paseo-daemon.js";
import { getFullAccessConfig } from "./agent-configs.js";
import { createTempDirSync, removeTempDir } from "../../test-utils/temp-dir.js";

// A throwaway daemon with a fake provider: no saved history is read.
test("searches saved messages of open and archived chats", async () => {
  const cwd = createTempDirSync("transcript-search-cwd-");
  const daemon = await createTestPaseoDaemon();
  const client = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws` });
  try {
    await client.connect();
    expect(client.getLastServerInfoMessage()?.features?.transcriptSearch).toBe(true);
    const agent = await client.createAgent({ ...getFullAccessConfig("codex"), cwd });
    await client.sendMessage(agent.id, "Remember the word periwinkle for the release notes");
    await client.waitForFinish(agent.id, 30_000);

    const search = () => client.searchTranscripts({ query: "periwin", mode: "words" });
    const open = await search();
    expect(open.error).toBeNull();
    expect(open.results.map((result) => result.agentId)).toEqual([agent.id]);
    expect(open.coverage).toMatchObject({ chats: 1, searched: 1, pending: 0 });

    await client.archiveAgent(agent.id);
    const archived = await search();
    expect(archived.results[0]?.archivedAt).toEqual(expect.any(String));

    await client.deleteAgent(agent.id);
    expect((await search()).results).toEqual([]);
  } finally {
    await client.close();
    await daemon.close();
    await removeTempDir(cwd);
  }
}, 120_000);
