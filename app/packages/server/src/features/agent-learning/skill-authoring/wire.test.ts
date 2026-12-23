import { mkdtemp, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { DaemonClient } from "../../../server/test-utils/daemon-client.js";
import { createTestPaseoDaemon } from "../../../server/test-utils/paseo-daemon.js";
import { removeTempDir } from "../../../test-utils/temp-dir.js";

// Proves the host composes the skill-authoring service and routes the owner RPC to it. Proposals
// are created by agent tools, which a bare test daemon has none of, so this checks an empty queue
// and a not-found decision: both can only come from the live service, not from "unavailable".
test("a real daemon serves the owner skill-proposal RPC from the composed host", async () => {
  const temporaryRoot = path.resolve(os.tmpdir());
  const root = await mkdtemp(path.join(temporaryRoot, "amble-skill-proposals-wire-"));
  if (path.dirname(path.resolve(root)) !== temporaryRoot)
    throw new Error("Unsafe test cleanup target");
  const staticDir = path.join(root, "static");
  await mkdir(staticDir);
  const daemon = await createTestPaseoDaemon({
    paseoHomeRoot: path.join(root, "host"),
    staticDir,
    cleanup: false,
    mcpEnabled: false,
    pluginsEnabled: false,
    relayEnabled: false,
  });
  const client = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws` });
  try {
    await client.connect();
    expect(await client.skillProposals({ action: "list" })).toEqual({
      action: "list",
      proposals: [],
    });
    await expect(
      client.skillProposals({
        action: "approve",
        proposalId: "missing",
        reviewedDigest: "0".repeat(64),
      }),
    ).rejects.toMatchObject({ code: "SKILL_AUTHORING_NOT_FOUND" });
  } finally {
    await client.close();
    await daemon.close();
    await removeTempDir(root);
  }
}, 120_000);
