import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "../support/fixtures";
import { expectComposerVisible } from "../support/helpers/composer";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";
import { waitForTabBar } from "../support/helpers/launcher";
import { AD_CAPTURE_ENABLED, AdRecorder, adOutputDirectory } from "./ad-recorder";
import { gotoAppShell } from "../support/helpers/app";
import { addConnectedHostAndReload, waitForConnectedHost } from "../support/helpers/hosts";
import {
  startIsolatedHostDaemon,
  type IsolatedHostDaemon,
} from "../support/helpers/isolated-host-daemon";
import { seedWorkspace, type SeededWorkspace } from "../support/helpers/seed-client";

const visible = (page: Page, testId: string) =>
  page.locator(`[data-testid="${testId}"]:visible`).first();

const DEMO_PROJECT = "Harbor Kitchen";
const PRIMARY_COMPUTER = "Studio Mac";
const SECOND_COMPUTER = "Studio PC";

/** The seeded temp directory is not a demo name; the project carries the ad's. */
async function nameProjectDemo(
  client: SeededWorkspace["client"],
  workspaceId: string,
): Promise<void> {
  const entries = (await client.fetchWorkspaces().catch(() => ({ entries: [] }))).entries;
  const projectId = entries.find((entry) => entry.id === workspaceId)?.projectId;
  if (projectId) await client.renameProject(projectId, DEMO_PROJECT).catch(() => undefined);
}

/** The operator prepares CORS and chooses a disposable loopback host separately. */
async function connectDemoHost(
  page: Page,
  demo: { serverId: string; label: string; port: number },
): Promise<void> {
  await gotoAppShell(page);
  await addConnectedHostAndReload(page, { ...demo, primaryLabel: "Studio PC" });
  await waitForConnectedHost(page, { serverId: demo.serverId, endpoint: `127.0.0.1:${demo.port}` });
}

/**
 * Recorded, cursor-driven flows for the "Amble anywhere" advertisement.
 * Each test writes a frame sequence + events.json under FLOWS/<name>.
 * Browser-harness recordings against an isolated daemon with a mock agent;
 * not installed-desktop or physical-device evidence.
 */
const FLOWS = adOutputDirectory("flows");
test.skip(!AD_CAPTURE_ENABLED, "Advertisement captures require AMBLE_AD_CAPTURE=1");

async function applyDarkTheme(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const key = "@amble:app-settings";
    let current: Record<string, unknown> = {};
    try {
      current = JSON.parse(window.localStorage.getItem(key) ?? "{}") as Record<string, unknown>;
    } catch {
      current = {};
    }
    current.theme = "dark";
    current.experienceMode = "developer";
    window.localStorage.setItem(key, JSON.stringify(current));
  });
}

async function settle(page: Page): Promise<void> {
  await page
    .waitForFunction(
      () => document.getAnimations().filter((a) => a.playState === "running").length === 0,
      undefined,
      { timeout: 15_000 },
    )
    .catch(() => undefined);
  await page.waitForTimeout(400);
}

test.describe("ad flows desktop", () => {
  test.describe.configure({ timeout: 360_000 });
  test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

  test("desktop-ask: type a request, send, watch the agent work", async ({ page }) => {
    const rec = new AdRecorder(page, `${FLOWS}/desktop-ask`, "mouse");
    await rec.install();
    await applyDarkTheme(page);
    const agent = await seedMockAgentWorkspace({
      repoPrefix: "amble-ad-ask-",
      title: "Chat scroll fix",
      model: "ten-second-stream",
    });
    try {
      await openAgentRoute(page, { workspaceId: agent.workspaceId, agentId: agent.agentId });
      await waitForTabBar(page);
      await expectComposerVisible(page);
      await settle(page);

      await rec.start();
      await rec.moveToPoint(900, 520, 10);
      await rec.pause(600);
      const input = page.getByRole("textbox", { name: "Message agent..." }).first();
      await rec.type(
        input,
        "The chat list jumps while replies stream in. Find the cause and fix it.",
        {
          delay: 38,
        },
      );
      await rec.pause(500);
      await rec.press("Enter", "send");
      await rec.moveToPoint(1180, 640, 900);
      await rec.pause(11_000);
      await settle(page);
      await rec.pause(1500);
      await rec.stop();
    } finally {
      try {
        await rec.stop();
      } finally {
        await agent.cleanup();
      }
    }
  });

  test.describe("external demo host", () => {
    test.skip(
      process.env.AMBLE_AD_PROBE_EXTERNAL_HOST !== "1",
      "External host probing requires a separate explicit opt-in",
    );
    test("probe-demo-host", async ({ page }) => {
      const serverId = process.env.AMBLE_AD_PROBE_SERVER_ID?.trim();
      const port = Number(process.env.AMBLE_AD_PROBE_PORT);
      if (!serverId || !Number.isInteger(port) || port < 1 || port > 65535)
        throw new Error(
          "Set AMBLE_AD_PROBE_SERVER_ID and AMBLE_AD_PROBE_PORT for a prepared disposable loopback host",
        );
      await mkdir(FLOWS, { recursive: true });
      await applyDarkTheme(page);
      await connectDemoHost(page, {
        serverId,
        port,
        label: process.env.AMBLE_AD_PROBE_LABEL ?? "Demo computer",
      });
      await page.goto("/library");
      await page.waitForTimeout(6000);
      await page.screenshot({ path: `${FLOWS}/probe-library.png` });
    });
  });

  test("H2-orchestrate", async ({ page }) => {
    test.setTimeout(420_000);
    const rec = new AdRecorder(page, `${FLOWS}/H2-orchestrate`, "mouse");
    await rec.install();
    await applyDarkTheme(page);
    const secondary: IsolatedHostDaemon = await startIsolatedHostDaemon("amble-ad-h2-studio-pc");
    let other: SeededWorkspace | null = null;
    try {
      other = await seedWorkspace({
        repoPrefix: "amble-ad-h2-pc-",
        title: "Harbor Kitchen kitchen",
        port: secondary.port,
      });
      await gotoAppShell(page);
      await addConnectedHostAndReload(page, {
        serverId: secondary.serverId,
        label: SECOND_COMPUTER,
        port: secondary.port,
        primaryLabel: PRIMARY_COMPUTER,
      });
      await waitForConnectedHost(page, {
        serverId: secondary.serverId,
        endpoint: `localhost:${secondary.port}`,
      });

      const agent = await seedMockAgentWorkspace({
        repoPrefix: "amble-ad-h2-orch-",
        title: "Split the menu work",
      });
      try {
        await nameProjectDemo(agent.client, agent.workspaceId);
        await nameProjectDemo(other.client, other.workspaceId);
        await openAgentRoute(page, { workspaceId: agent.workspaceId, agentId: agent.agentId });
        await waitForTabBar(page);
        await expectComposerVisible(page);
        await expect(visible(page, "task-mode-control")).toBeVisible({ timeout: 60_000 });
        await settle(page);

        await rec.start();
        await rec.moveToPoint(700, 780, 10);
        await rec.pause(1000);
        rec.mark("composer");

        await rec.click(visible(page, "task-mode-control"), { label: "task-mode" });
        await page.getByRole("menuitem", { name: "Orchestrate", exact: true }).waitFor({
          timeout: 15_000,
        });
        await rec.pause(900);
        rec.mark("orchestrate-option");
        await rec.click(page.getByRole("menuitem", { name: "Orchestrate", exact: true }), {
          label: "orchestrate",
        });
        await expect(visible(page, "orchestrate-body")).toBeVisible({ timeout: 30_000 });
        await settle(page);
        rec.mark("orchestrate-panel");
        await rec.pause(1500);

        await rec.click(visible(page, "orchestrate-mode-local"), { label: "on-this-computer" });
        await expect(visible(page, "orchestrate-mode-local")).toHaveAttribute(
          "aria-checked",
          "true",
        );
        await rec.pause(1200);

        await rec.click(visible(page, "orchestrate-mode-cross-host"), {
          label: "across-computers",
        });
        await expect(visible(page, "orchestrate-mode-cross-host")).toHaveAttribute(
          "aria-checked",
          "true",
        );
        // The computer list hydrates from the second host's connection and its
        // access policy. The Orchestrate panel is modal, so the check reads the
        // panel itself; when the second daemon has not registered, the take
        // still records the cross-computer panel and says so.
        try {
          await expect(page.getByText(SECOND_COMPUTER).first()).toBeVisible({ timeout: 25_000 });
        } catch {
          console.log("second computer not listed in the panel");
          rec.mark("second-computer-missing");
        }
        await page.waitForTimeout(1500);
        await settle(page);
        rec.mark("computers-list");
        await rec.pause(1800);

        await rec.type(
          visible(page, "orchestrate-task-input"),
          "Split the menu rewrite across both computers.",
          {
            delay: 45,
            label: "task",
          },
        );
        await rec.pause(1600);
        rec.mark("task-typed");
        await rec.moveToPoint(820, 640, 900);
        await rec.pause(1200);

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
});
