// The real running computer, over the Owner's own connection: sharing is wired to the real Bots
// records, so an ordinary chat can be shared and a Bot's or a service's chat cannot.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { createDaemonTestContext } from "../../../server/test-utils/daemon-test-context.js";

const MANAGED = "WORKSPACE_SHARE_AGENT_MANAGED";

test("the running computer shares an ordinary chat and refuses a Bot or service chat", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "amble-share-wire-"));
  const ctx = await createDaemonTestContext({
    pluginsEnabled: false,
    mcpEnabled: false,
    relayEnabled: false,
    autoArchiveAfterMerge: false,
  });
  try {
    const created = await ctx.client.createWorkspace({
      source: { kind: "directory", path: directory },
    });
    const workspaceId = created.workspace!.id;
    const chat = () =>
      ctx.client.createAgent({ provider: "codex", cwd: directory, workspaceId, title: "Chat" });
    const inspect = async (agentId: string) => {
      const { eligible, code } = await ctx.client.inspectWorkspaceShare(agentId);
      return { eligible, code };
    };

    // Every Bots record is read on a computer that has never had a Bot.
    const ordinary = await chat();
    await expect(inspect(ordinary.id)).resolves.toEqual({ eligible: true, code: null });

    // A chat made a Bot's in the app is enrolled and carries no descriptor.
    const bot = await chat();
    await ctx.client.songRuntime({ action: "enroll_agent", agentId: bot.id, dotId: "dot-1" });
    await expect(inspect(bot.id)).resolves.toEqual({ eligible: false, code: MANAGED });

    const service = await chat();
    await ctx.client.updateAgent(service.id, { labels: { "lyre.slack.connection": "slack-1" } });
    await expect(inspect(service.id)).resolves.toEqual({ eligible: false, code: MANAGED });

    await expect(inspect(ordinary.id)).resolves.toEqual({ eligible: true, code: null });
  } finally {
    await ctx.cleanup();
    await rm(directory, { recursive: true, force: true });
  }
}, 60_000);
