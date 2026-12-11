// The real running computer, over the Owner's own connection: sharing is wired to the real Bots
// records, so an ordinary chat can be shared and a Bot's or a service's chat cannot.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "vitest";
import { createDaemonTestContext } from "../../../server/test-utils/daemon-test-context.js";

const MANAGED = "WORKSPACE_SHARE_AGENT_MANAGED";

/** What the desktop app sends its own computer once the account is known to be paid. */
async function deliverPaidLease(daemon: { paseoHome: string; port: number }) {
  // Loaded by path so the server's type check does not pull in the desktop's sources.
  const file = path.resolve(__dirname, "../../../../../desktop/src/daemon/local-owner-http.ts");
  const { requestLocalOwnerForCapturedDaemon } = (await import(
    /* @vite-ignore */ pathToFileURL(file).href
  )) as {
    requestLocalOwnerForCapturedDaemon(
      feature: string,
      route: string,
      target: object,
      body: object,
    ): Promise<unknown>;
  };
  await requestLocalOwnerForCapturedDaemon(
    "client-preview",
    "/entitlement",
    { home: daemon.paseoHome, listen: `127.0.0.1:${daemon.port}`, desktopManaged: true },
    {
      tier: "business",
      expiresAt: new Date(Date.now() + 9 * 60_000).toISOString(),
      membershipExpiresAt: new Date(Date.now() + 24 * 60 * 60_000).toISOString(),
    },
  );
}

test("the running computer shares an ordinary chat and refuses a Bot or service chat", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "amble-share-wire-"));
  const ctx = await createDaemonTestContext({
    pluginsEnabled: false,
    mcpEnabled: false,
    relayEnabled: false,
    autoArchiveAfterMerge: false,
    desktopManaged: true,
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
    await expect(inspect(ordinary.id)).resolves.toEqual({
      eligible: false,
      code: "WORKSPACE_SHARE_PLAN_REQUIRED",
    });
    await deliverPaidLease(ctx.daemon);
    await expect(inspect(ordinary.id)).resolves.toEqual({ eligible: true, code: null });

    // A chat made a Bot's in the app is enrolled and carries no descriptor.
    const bot = await chat();
    await ctx.client.botRuntime({ action: "enroll_agent", agentId: bot.id, dotId: "dot-1" });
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
