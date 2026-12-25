import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { PARENT_AGENT_ID_LABEL } from "@amble/protocol/agent-labels";
import { BOT_AGENT_DESCRIPTOR_LABEL } from "@amble/protocol/bot-creation";
import { AgentManager } from "./agent-manager.js";
import { HOST_METADATA_WRITE_DENIED } from "../file-explorer/host-metadata-policy.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

const botLabels = {
  [BOT_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
    version: 1,
    dotId: "dot",
    name: "Bot",
    instructions: "Help.",
    createdAt: 1,
  }),
};

let root: string;
beforeEach(async () => {
  root = await createTempDir("amble-manager-write-guard-", { cleanup: "manual" });
  await mkdir(join(root, ".amble"));
});
afterEach(async () => {
  await removeTempDir(root);
});

function manager(
  live: Record<string, Record<string, string>>,
  stored: Record<string, Record<string, string>> = {},
) {
  return Object.assign(Object.create(AgentManager.prototype), {
    agents: new Map(Object.entries(live).map(([id, labels]) => [id, { id, labels }])),
    registry: {
      get: async (id: string) => (stored[id] ? { id, labels: stored[id] } : null),
    },
  }) as AgentManager;
}

function guardFor(m: AgentManager, agentId: string) {
  return (
    m as unknown as {
      createWorkspaceWriteGuard(agentId: string, cwd: string): (target: string) => Promise<void>;
    }
  ).createWorkspaceWriteGuard(agentId, root);
}

test("the descriptor label is read per write, so a bot published after launch is guarded", async () => {
  const labels: Record<string, string> = {};
  const m = manager({ bot: labels });
  const guard = guardFor(m, "bot");
  await expect(guard(".amble/project-brief.json")).resolves.toBeUndefined();
  Object.assign(labels, botLabels);
  await expect(guard(".amble/project-brief.json")).rejects.toMatchObject({
    code: HOST_METADATA_WRITE_DENIED,
  });
  await expect(guard("notes.md")).resolves.toBeUndefined();
});

test("a descriptor-bearing bot loaded only from storage is guarded", async () => {
  const guard = guardFor(manager({}, { bot: botLabels }), "bot");
  await expect(guard(".amble/project-lessons.json")).rejects.toMatchObject({
    code: HOST_METADATA_WRITE_DENIED,
  });
});

test("an agent a bot started inherits the restriction; an unrelated agent does not", async () => {
  const m = manager({
    bot: botLabels,
    child: { [PARENT_AGENT_ID_LABEL]: "bot" },
    grandchild: { [PARENT_AGENT_ID_LABEL]: "child" },
    ordinary: {},
    ordinaryChild: { [PARENT_AGENT_ID_LABEL]: "ordinary" },
  });
  for (const id of ["child", "grandchild"])
    await expect(guardFor(m, id)(".amble/x.json")).rejects.toMatchObject({
      code: HOST_METADATA_WRITE_DENIED,
    });
  for (const id of ["ordinary", "ordinaryChild"])
    await expect(guardFor(m, id)(".amble/x.json")).resolves.toBeUndefined();
});

test("a caller with no agent record is guarded (fail closed)", async () => {
  await expect(guardFor(manager({}), "ghost")(".amble/x.json")).rejects.toMatchObject({
    code: HOST_METADATA_WRITE_DENIED,
  });
});
