import { expect, test, type Page } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { expectComposerVisible } from "../support/helpers/composer";
import { buildSeededHost } from "../support/helpers/daemon-registry";
import { startIsolatedHostDaemon } from "../support/helpers/isolated-host-daemon";
import { waitForTabBar } from "../support/helpers/launcher";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";
import {
  seedWorkspace,
  type SeedDaemonClient,
  type SeededWorkspace,
} from "../support/helpers/seed-client";
import { getServerId } from "../support/helpers/server-id";
import { AD_CAPTURE_ENABLED, AdRecorder, adOutputDirectory } from "./ad-recorder";

/**
 * Recorded harness flows for the advertisement (browser harness + isolated daemons).
 * Browser-viewport recordings, not installed-desktop or physical-device evidence.
 */
const FLOWS = adOutputDirectory("flows");
test.skip(!AD_CAPTURE_ENABLED, "Advertisement captures require AMBLE_AD_CAPTURE=1");
const visible = (page: Page, id: string) => page.locator(`[data-testid="${id}"]:visible`).first();

async function defaults(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const key = "@amble:app-settings";
    const cur = JSON.parse(window.localStorage.getItem(key) ?? "{}") as Record<string, unknown>;
    cur.theme = "dark";
    cur.experienceMode = "developer";
    window.localStorage.setItem(key, JSON.stringify(cur));
    const reg = window.localStorage.getItem("@amble:daemon-registry");
    if (!reg) return;
    try {
      const r = JSON.parse(reg) as Array<{ label?: string }>;
      if (r[0]) r[0].label = "Studio Mac";
      window.localStorage.setItem("@amble:daemon-registry", JSON.stringify(r));
    } catch {
      /* fixture-owned */
    }
  });
}

async function nameProject(
  client: SeedDaemonClient,
  workspaceId: string,
  name: string,
): Promise<void> {
  const entries = (await client.fetchWorkspaces().catch(() => ({ entries: [] }))).entries;
  const projectId = entries.find((e: { id: string }) => e.id === workspaceId)?.projectId;
  if (projectId) await client.renameProject(projectId, name).catch(() => undefined);
}

/** Synthetic target/invitation presentation; no host invitation is created or redeemed. */
async function shareBridge(page: Page, workspaceId: string): Promise<void> {
  await page.addInitScript(
    ({ serverId, targetWorkspaceId }) => {
      const offer = {
        serverId,
        daemonPublicKeyB64: "ad-capture-fixture-daemon-public-key",
        relayEndpoint: "relay.lyrestudio.net:443",
        relayUseTls: true,
      };
      (window as unknown as { ambleDesktop: unknown }).ambleDesktop = {
        platform: "darwin",
        invoke: async (command: string) => {
          if (command === "desktop_daemon_status")
            return {
              serverId,
              status: "running",
              listen: null,
              hostname: null,
              pid: null,
              home: "",
              version: null,
              desktopManaged: true,
              error: null,
            };
          if (command === "get_desktop_settings")
            return {
              releaseChannel: "stable",
              daemon: { manageBuiltInDaemon: false, keepRunningAfterQuit: true },
            };
          return null;
        },
        getPendingOpenProject: async () => null,
        events: { on: async () => () => undefined },
        clientPreview: {
          hostState: async () => ({
            targets: [
              { workspaceId: targetWorkspaceId, scriptName: "web", title: "Harbor Kitchen" },
            ],
            devices: [],
          }),
          approve: async () => ({ code: "ad-capture-invitation", offer }),
        },
      };
    },
    { serverId: getServerId(), targetWorkspaceId: workspaceId },
  );
}

test.describe("ad harness flows", () => {
  test.describe.configure({ timeout: 420_000 });
  test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

  test("H1-share", async ({ page }) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    const agent = await seedMockAgentWorkspace({
      repoPrefix: "harbor-kitchen-",
      title: "Menu polish",
    });
    const rec = new AdRecorder(page, `${FLOWS}/H1-share`, "mouse");
    try {
      await nameProject(agent.client, agent.workspaceId, "Harbor Kitchen");
      await rec.install();
      await defaults(page);
      await shareBridge(page, agent.workspaceId);
      await openAgentRoute(page, { workspaceId: agent.workspaceId, agentId: agent.agentId });
      await waitForTabBar(page);
      const share = visible(page, "workspace-share-app-button");
      await expect(share).toBeVisible({ timeout: 90_000 });
      await page.waitForTimeout(1500);

      await rec.start();
      await rec.moveToPoint(820, 460, 10);
      await rec.pause(700);
      rec.mark("open");
      await rec.click(share, { label: "Share app" });
      await expect(page.getByTestId("workspace-share-app-target")).toContainText("Harbor Kitchen", {
        timeout: 30_000,
      });
      await rec.pause(1800);
      rec.mark("name");
      await rec.type(page.getByLabel("Person or device name, required"), "Sam's phone", {
        delay: 70,
      });
      await rec.pause(700);
      rec.mark("create");
      await rec.click(visible(page, "workspace-share-app-create"), { label: "Create invitation" });
      await expect(page.getByTestId("workspace-share-app-qr")).toBeVisible({ timeout: 30_000 });
      await rec.pause(2000);
      rec.mark("copy");
      const copy = page.getByRole("button", { name: /copy link/i }).first();
      if (await copy.isVisible().catch(() => false)) {
        await rec.click(copy, { label: "Copy link" });
        await rec.pause(1800);
      }
      await rec.pause(800);
      await rec.stop();
    } finally {
      try {
        await rec.stop();
      } finally {
        await agent.cleanup();
      }
    }
  });

  test("H2-orchestrate", async ({ page }) => {
    await defaults(page);
    const secondary = await startIsolatedHostDaemon("amble-ad-studio-pc");
    let other: SeededWorkspace | null = null;
    const rec = new AdRecorder(page, `${FLOWS}/H2-orchestrate`, "mouse");
    try {
      other = await seedWorkspace({
        repoPrefix: "harbor-kitchen-pc-",
        title: "Harbor Kitchen",
        port: secondary.port,
      });
      await rec.install();
      await gotoAppShell(page);
      await page.evaluate(
        ({ host }) => window.localStorage.setItem("@amble:e2e-extra-hosts", JSON.stringify([host])),
        {
          host: buildSeededHost({
            serverId: secondary.serverId,
            label: "Studio PC",
            endpoint: `127.0.0.1:${secondary.port}`,
            nowIso: new Date().toISOString(),
          }),
        },
      );
      await page.reload();
      const agent = await seedMockAgentWorkspace({
        repoPrefix: "harbor-kitchen-",
        title: "Menu rewrite",
      });
      try {
        await nameProject(agent.client, agent.workspaceId, "Harbor Kitchen");
        await nameProject(other.client, other.workspaceId, "Harbor Kitchen");
        await openAgentRoute(page, { workspaceId: agent.workspaceId, agentId: agent.agentId });
        await expectComposerVisible(page);
        await page.waitForTimeout(2500);

        await rec.start();
        await rec.moveToPoint(760, 420, 10);
        await rec.pause(700);
        rec.mark("mode");
        await rec.click(visible(page, "task-mode-control"), { label: "Task mode" });
        await rec.pause(1200);
        await rec.click(page.getByRole("menuitem", { name: "Orchestrate", exact: true }), {
          label: "Orchestrate",
        });
        await expect(visible(page, "orchestrate-body")).toBeVisible({ timeout: 30_000 });
        await rec.pause(1500);
        rec.mark("cross");
        await rec.click(visible(page, "orchestrate-mode-cross-host"), {
          label: "Across computers",
        });
        await expect(page.getByText("Studio PC").first()).toBeVisible({ timeout: 60_000 });
        await rec.pause(1500);
        const delegate = page.getByRole("switch", { name: "Delegate to Studio PC" });
        await expect(delegate).toBeVisible({ timeout: 30_000 });
        rec.mark("computers");
        await rec.moveTo(delegate, 800);
        await rec.pause(1800);
        const task = visible(page, "orchestrate-body").getByRole("textbox").first();
        if (await task.isVisible().catch(() => false)) {
          rec.mark("task");
          await rec.type(
            task,
            "Rewrite the menu page and add tests. Split it across both computers.",
            { delay: 32 },
          );
          await rec.pause(1800);
        }
        await rec.stop();
      } finally {
        try {
          await rec.stop();
        } finally {
          await agent.cleanup();
        }
      }
    } finally {
      try {
        await rec.stop();
      } finally {
        try {
          await other?.cleanup();
        } finally {
          await secondary.close();
        }
      }
    }
  });

  test("H3-activity", async ({ page }) => {
    const finished = await seedMockAgentWorkspace({
      repoPrefix: "harbor-kitchen-",
      title: "Checkout totals",
      model: "ten-second-stream",
      initialPrompt: "review the checkout totals",
    });
    const working = await seedMockAgentWorkspace({
      repoPrefix: "orbit-run-",
      title: "Level two layout",
      model: "thirty-minute-stream",
      initialPrompt: "rewrite the kitchen menu copy",
    });
    const asking = await seedMockAgentWorkspace({
      repoPrefix: "token-lab-",
      title: "Pricing page",
      model: "ten-second-stream",
      initialPrompt: "emit synthetic questions",
    });
    const rec = new AdRecorder(page, `${FLOWS}/H3-activity`, "mouse");
    try {
      await nameProject(finished.client, finished.workspaceId, "Harbor Kitchen");
      await nameProject(working.client, working.workspaceId, "Orbit Run");
      await nameProject(asking.client, asking.workspaceId, "Token Lab");
      await rec.install();
      await defaults(page);
      await finished.client.waitForFinish(finished.agentId, 60_000);
      await gotoAppShell(page);
      await page.goto(`/activity?serverId=${encodeURIComponent(getServerId())}`);
      await expect(visible(page, "activity-screen")).toBeVisible({ timeout: 90_000 });
      await expect(page.getByText("Needs your input").first()).toBeVisible({ timeout: 90_000 });
      await expect(page.getByText("Ready to review").first()).toBeVisible({ timeout: 90_000 });
      await page.waitForTimeout(2000);

      await rec.start();
      await rec.moveToPoint(900, 300, 10);
      await rec.pause(2200);
      rec.mark("rows");
      const row = page.getByTestId("activity-row").first();
      await rec.moveTo(row, 800);
      await rec.pause(900);
      rec.mark("open");
      await rec.click(row, { label: "Open" });
      await rec.pause(3500);
      await rec.stop();
    } finally {
      try {
        await rec.stop();
      } finally {
        await Promise.all([finished.cleanup(), working.cleanup(), asking.cleanup()]);
      }
    }
  });
});
