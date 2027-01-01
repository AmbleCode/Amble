import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "../support/fixtures";
import { gotoAppShell, openSettings } from "../support/helpers/app";
import { openCompactSettings } from "../support/helpers/settings";
import { expectComposerVisible } from "../support/helpers/composer";
import { buildSeededHost } from "../support/helpers/daemon-registry";
import {
  startIsolatedHostDaemon,
  type IsolatedHostDaemon,
} from "../support/helpers/isolated-host-daemon";
import { waitForTabBar } from "../support/helpers/launcher";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";
import {
  seedWorkspace,
  type SeedDaemonClient,
  type SeededWorkspace,
} from "../support/helpers/seed-client";
import { openHostSection } from "../support/helpers/settings";
import { getServerId } from "../support/helpers/server-id";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";
import { AD_CAPTURE_ENABLED, adOutputDirectory } from "./ad-recorder";

/**
 * Real Amble UI plates for the "Amble anywhere" advertisement video.
 *
 * Follows the existing capture pattern in `launch-video-capture.spec.ts`: the
 * Playwright fixture harness against an isolated daemon, a seeded mock agent
 * workspace, the dark theme, and the desktop (1440x900 @2x) plus compact
 * (390x844 @3x) form factors. Every plate is taken after entrance motion has
 * finished, so nothing shows a half-played animation.
 *
 * These are browser-viewport captures against a seeded daemon, not installed
 * desktop or physical-device recordings. CAPTURES.md records the per-surface
 * limits.
 *
 *   LYRE_AD_CAPTURE=1 E2E_WORKERS=1 npx playwright test --project=browser \
 *     e2e/browser/ad-anywhere-capture.spec.ts
 */

const SHOTS = adOutputDirectory("captures");
test.skip(!AD_CAPTURE_ENABLED, "Advertisement captures require LYRE_AD_CAPTURE=1");

const DEMO_PROJECT = "Harbor Kitchen";
const PRIMARY_COMPUTER = "Studio Mac";
const SECOND_COMPUTER = "Studio PC";

/** `desktop` or `phone`; names every plate file. */
type Form = "desktop" | "phone";

const visible = (page: Page, testId: string) =>
  page.locator(`[data-testid="${testId}"]:visible`).first();

/**
 * Dark theme plus the demo computer name, applied as an init script so both are
 * in place before first paint. The auto-seed fixture only clears the legacy
 * settings key, and writes the host registry before this script runs, so this
 * wins for the next navigation.
 */
async function applyCaptureDefaults(page: Page): Promise<void> {
  await page.addInitScript(
    ({ computer }) => {
      const key = "@amble:app-settings";
      let current: Record<string, unknown> = {};
      const raw = window.localStorage.getItem(key);
      if (raw) {
        try {
          current = JSON.parse(raw) as Record<string, unknown>;
        } catch {
          current = {};
        }
      }
      current.theme = "dark";
      current.experienceMode = "developer";
      window.localStorage.setItem(key, JSON.stringify(current));

      const registryKey = "@amble:daemon-registry";
      const registryRaw = window.localStorage.getItem(registryKey);
      if (!registryRaw) return;
      try {
        const registry = JSON.parse(registryRaw) as Array<{ label?: string }>;
        if (registry[0]) registry[0].label = computer;
        window.localStorage.setItem(registryKey, JSON.stringify(registry));
      } catch {
        // A malformed registry is the fixture's problem, not the capture's.
      }
    },
    { computer: PRIMARY_COMPUTER },
  );
}

/** The seeded temp directory is not a demo name; the project carries the ad's. */
async function nameProjectDemo(client: SeedDaemonClient, workspaceId: string): Promise<void> {
  const entries = (await client.fetchWorkspaces().catch(() => ({ entries: [] }))).entries;
  const projectId = entries.find((entry) => entry.id === workspaceId)?.projectId;
  if (projectId) await client.renameProject(projectId, DEMO_PROJECT).catch(() => undefined);
}

/**
 * The desktop host bridge the Share app sheet requires. Sharing is gated on the
 * install that owns the built-in host, so a plain browser harness has to stand
 * one up: this synthetic bridge reports a fixture app and returns a fixture
 * invitation for the sheet's link and QR. It proves rendering, not invitation
 * creation, redemption, access or installed host behavior.
 */
async function installShareAppHostBridge(page: Page, workspaceId: string): Promise<void> {
  await page.addInitScript(
    ({ serverId, targetWorkspaceId }) => {
      const offer = {
        serverId,
        daemonPublicKeyB64: "ad-capture-fixture-daemon-public-key",
        relayEndpoint: "relay.lyrestudio.net:443",
        relayUseTls: true,
      };
      (window as unknown as { paseoDesktop: unknown }).paseoDesktop = {
        platform: "darwin",
        invoke: async (command: string) => {
          if (command === "desktop_daemon_status") {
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
          }
          if (command === "get_desktop_settings") {
            return {
              releaseChannel: "stable",
              daemon: { manageBuiltInDaemon: false, keepRunningAfterQuit: true },
            };
          }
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
          connections: async () => [],
        },
      };
    },
    { serverId: getServerId(), targetWorkspaceId: workspaceId },
  );
}

/** Wait for entrance motion to finish, so a plate is not a half-played animation. */
async function waitForMotionToSettle(page: Page): Promise<void> {
  await page
    .waitForFunction(
      () =>
        document.getAnimations().filter((animation) => animation.playState === "running").length ===
        0,
      undefined,
      { timeout: 20_000 },
    )
    .catch(() => undefined);
  await page.waitForTimeout(500);
}

async function shoot(page: Page, name: string): Promise<void> {
  await waitForMotionToSettle(page);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

// ── Surfaces ────────────────────────────────────────────────────────────────

async function captureShareApp(page: Page, form: Form): Promise<void> {
  const agent = await seedMockAgentWorkspace({
    repoPrefix: `amble-ad-share-${form}-`,
    title: "Kitchen checkout",
    initialPrompt: "add a test for the cart total",
  });
  try {
    await nameProjectDemo(agent.client, agent.workspaceId);
    await applyCaptureDefaults(page);
    await installShareAppHostBridge(page, agent.workspaceId);
    await openAgentRoute(page, { workspaceId: agent.workspaceId, agentId: agent.agentId });
    await waitForTabBar(page);

    if (form === "desktop") {
      const shareButton = visible(page, "workspace-share-app-button");
      await expect(shareButton).toBeVisible({ timeout: 90_000 });
      await shareButton.click();
    } else {
      await visible(page, "workspace-header-menu-trigger").click();
      await visible(page, "workspace-header-share-app").click();
    }

    await expect(visible(page, "workspace-share-app-sheet")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("workspace-share-app-target")).toContainText(DEMO_PROJECT, {
      timeout: 30_000,
    });
    await expect(page.getByText("App-only access", { exact: true })).toBeVisible();
    await shoot(page, `share-app-${form}`);

    await page.getByLabel("Person or device name, required").fill("Studio tablet");
    await visible(page, "workspace-share-app-create").click();
    await expect(page.getByTestId("workspace-share-app-qr")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("workspace-share-app-link")).toBeVisible();
    // The result is appended below the fold; scroll it up so the QR, the link
    // and the copy action are all in one plate.
    await page.getByTestId("workspace-share-app-copy").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("workspace-share-app-copy")).toBeInViewport();
    await shoot(page, `share-app-invitation-${form}`);
  } finally {
    await agent.cleanup();
  }
}

async function captureLocalModels(page: Page, form: Form): Promise<void> {
  await applyCaptureDefaults(page);
  await gotoAppShell(page);
  // Settings is a full screen on compact and a sidebar beside the app on desktop.
  // The compact shell is whatever route it opened on; settings is reached
  // through its own menu there rather than the desktop sidebar row.
  if (form === "phone") {
    await openCompactSettings(page, new URL(page.url()).pathname);
  } else {
    await openSettings(page);
  }
  // The providers owner lives behind the consolidated AI & agents destination.
  await openHostSection(page, getServerId(), "providers");
  const chooser = page.getByTestId("ai-agents-page-chooser");
  if (await chooser.isVisible().catch(() => false)) {
    await chooser.click();
    await page.getByTestId("ai-agents-chooser-agentSoftware").click();
  } else {
    await page.getByTestId("ai-agents-tab-agentSoftware").click();
  }
  const addProvider = visible(page, "browse-agent-catalog");
  await expect(addProvider).toBeVisible({ timeout: 90_000 });
  if (form === "desktop") await shoot(page, "local-models-settings-desktop");

  await addProvider.click();
  await visible(page, "add-provider-kind-local").click();
  await expect(visible(page, "local-models-sheet")).toBeVisible({ timeout: 30_000 });
  // Discovery, the saved list, or the honest empty state — whichever the
  // connected host actually answers with.
  await expect(
    page.getByText(/models found|No local models found|Ready to use/).first(),
  ).toBeVisible({ timeout: 90_000 });
  await shoot(page, `local-models-${form}`);
}

/**
 * The chooser's availability card is a live host query, so its first paint is a
 * transitional message. Wait for the text to repeat before capturing, so the
 * plate shows a settled state rather than a mid-query string.
 */
async function expectStableStatusText(page: Page): Promise<void> {
  const status = page
    .getByTestId(/^remote-desktop-/)
    .filter({ visible: true })
    .first();
  let previous: string | null = null;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const text = ((await status.textContent().catch(() => "")) ?? "").trim();
    if (text.length > 0 && text === previous) return;
    previous = text;
    await page.waitForTimeout(1000);
  }
}

async function captureRemoteDesktop(page: Page, form: Form): Promise<void> {
  await applyCaptureDefaults(page);
  await gotoAppShell(page);
  await page.goto(`/remote-desktop?serverId=${encodeURIComponent(getServerId())}`);
  await expect(visible(page, "desktop-source-chooser")).toBeVisible({ timeout: 90_000 });
  await expectStableStatusText(page);
  await shoot(page, `remote-desktop-start-${form}`);

  await page.goto(buildSettingsHostSectionRoute(getServerId(), "remote-desktop"));
  await expect(visible(page, "remote-desktop-summary")).toBeVisible({ timeout: 90_000 });
  await expectStableStatusText(page);
  await shoot(page, `remote-desktop-settings-${form}`);
}

async function captureActivity(page: Page, form: Form): Promise<void> {
  // A finished mock turn leaves the agent awaiting review (Ready to review); an
  // open turn is Working. No paid provider.
  const finished = await seedMockAgentWorkspace({
    repoPrefix: `amble-ad-ready-${form}-`,
    title: "Checkout totals",
    model: "ten-second-stream",
    initialPrompt: "review the checkout totals",
  });
  // A long stream keeps one agent genuinely Working at capture time, and the
  // mock provider's synthetic question turn leaves a real pending permission, so
  // Needs your input is populated from real state rather than a fixture.
  const working = await seedMockAgentWorkspace({
    repoPrefix: `amble-ad-working-${form}-`,
    title: "Kitchen menu copy",
    model: "thirty-minute-stream",
    initialPrompt: "rewrite the kitchen menu copy",
  });
  const asking = await seedMockAgentWorkspace({
    repoPrefix: `amble-ad-asking-${form}-`,
    title: "Menu rollout",
    model: "ten-second-stream",
    initialPrompt: "emit synthetic questions",
  });
  try {
    await nameProjectDemo(finished.client, finished.workspaceId);
    await nameProjectDemo(working.client, working.workspaceId);
    await nameProjectDemo(asking.client, asking.workspaceId);
    await applyCaptureDefaults(page);
    await finished.client.waitForFinish(finished.agentId, 60_000);
    await gotoAppShell(page);
    await page.goto(`/activity?serverId=${encodeURIComponent(getServerId())}`);
    await expect(visible(page, "activity-screen")).toBeVisible({ timeout: 90_000 });
    // All three groups, each from a real agent state rather than seeded UI.
    await expect(page.getByTestId("activity-row").first()).toBeVisible({ timeout: 90_000 });
    await expect(page.getByText("Needs your input").first()).toBeVisible({ timeout: 90_000 });
    await expect(page.getByText("Ready to review").first()).toBeVisible({ timeout: 90_000 });
    await expect(page.getByText("Working").first()).toBeVisible({ timeout: 90_000 });
    await shoot(page, `activity-${form}`);
  } finally {
    await finished.cleanup();
    await working.cleanup();
    await asking.cleanup();
  }
}

async function captureOrchestrate(page: Page, form: Form): Promise<void> {
  await applyCaptureDefaults(page);
  // Two real daemons so the computer list is the real cross-computer list.
  const secondary: IsolatedHostDaemon = await startIsolatedHostDaemon("amble-ad-studio-pc");
  let other: SeededWorkspace | null = null;
  try {
    other = await seedWorkspace({
      repoPrefix: `amble-ad-pc-${form}-`,
      title: "Harbor Kitchen kitchen",
      port: secondary.port,
    });
    // The auto-seed fixture rewrites the host registry on every navigation, so
    // the second computer has to be registered through the key the fixture
    // itself re-adds, not as a one-off registry write.
    await gotoAppShell(page);
    await page.evaluate(
      ({ host }) => {
        window.localStorage.setItem("@paseo:e2e-extra-hosts", JSON.stringify([host]));
      },
      {
        host: buildSeededHost({
          serverId: secondary.serverId,
          label: SECOND_COMPUTER,
          endpoint: `127.0.0.1:${secondary.port}`,
          nowIso: new Date().toISOString(),
        }),
      },
    );
    await page.reload();
    // The registry reload is asynchronous; the sheet's own computer list is the
    // proof that the second computer is really there, so wait for it there.

    const agent = await seedMockAgentWorkspace({
      repoPrefix: `amble-ad-orch-${form}-`,
      title: "Split the menu work",
    });
    try {
      await nameProjectDemo(agent.client, agent.workspaceId);
      await nameProjectDemo(other.client, other.workspaceId);
      await openAgentRoute(page, { workspaceId: agent.workspaceId, agentId: agent.agentId });
      await expectComposerVisible(page);
      await visible(page, "task-mode-control").click();
      await page.getByRole("menuitem", { name: "Orchestrate", exact: true }).click();
      await expect(visible(page, "orchestrate-body")).toBeVisible({ timeout: 30_000 });
      await visible(page, "orchestrate-mode-cross-host").click();
      // Compact collapses the mode group to a one-line summary once a mode is
      // chosen, so the selected mode is asserted where that layout puts it.
      const crossHost = visible(page, "orchestrate-mode-cross-host");
      if (await crossHost.isVisible().catch(() => false)) {
        await expect(crossHost).toHaveAttribute("aria-checked", "true");
      } else {
        await expect(page.getByTestId("orchestrate-mode-picker-change")).toContainText(
          "Across computers",
        );
      }
      // The real cross-computer list: the panel hydrates it from the second
      // host's connection and access policy, and the second computer appears as
      // a named row with its own delegate switch.
      const delegate = page.getByRole("switch", { name: `Delegate to ${SECOND_COMPUTER}` });
      await expect(page.getByText(SECOND_COMPUTER).first()).toBeVisible({ timeout: 60_000 });
      await expect(delegate).toBeVisible({ timeout: 30_000 });
      // A typed task and one delegated computer show the sheet as it is used;
      // nothing is planned or dispatched.
      const task = page.getByPlaceholder(/What should the coordinator split/).first();
      if (await task.isVisible().catch(() => false)) {
        await task.fill(
          "Ship offline mode for the menu: the Mac builds and tests iOS, the PC packages the desktop app.",
        );
      }
      await delegate.click();
      await expect(delegate).toHaveAttribute("aria-checked", "true");
      // The list sits below the fold on a phone; bring the computers into the
      // plate rather than showing only the sheet's header.
      await delegate.scrollIntoViewIfNeeded();
      await expect(delegate).toBeInViewport();
      await shoot(page, `orchestrate-${form}`);
    } finally {
      await agent.cleanup();
    }
  } finally {
    await other?.cleanup();
    await secondary.close();
  }
}

/**
 * "Models across computers" in AI & agents → Connections, with a second real
 * daemon paired so the "Use models from other computers" card and the lending
 * owner controls come from live host answers, not fixture UI.
 */
async function captureSharedModels(page: Page, form: Form): Promise<void> {
  await applyCaptureDefaults(page);
  const secondary: IsolatedHostDaemon = await startIsolatedHostDaemon("amble-ad-models-pc");
  try {
    await gotoAppShell(page);
    await page.evaluate(
      ({ host }) => {
        window.localStorage.setItem("@paseo:e2e-extra-hosts", JSON.stringify([host]));
      },
      {
        host: buildSeededHost({
          serverId: secondary.serverId,
          label: SECOND_COMPUTER,
          endpoint: `127.0.0.1:${secondary.port}`,
          nowIso: new Date().toISOString(),
        }),
      },
    );
    await page.reload();
    if (form === "phone") {
      await openCompactSettings(page, new URL(page.url()).pathname);
    } else {
      await openSettings(page);
    }
    await openHostSection(page, getServerId(), "providers");
    const chooser = page.getByTestId("ai-agents-page-chooser");
    if (await chooser.isVisible().catch(() => false)) {
      await chooser.click();
      await page.getByTestId("ai-agents-chooser-connections").click();
    } else {
      await page.getByTestId("ai-agents-tab-connections").click();
    }
    const section = visible(page, "remote-models-section");
    await expect(section).toBeVisible({ timeout: 90_000 });
    await expect(page.getByText(SECOND_COMPUTER).first()).toBeVisible({ timeout: 60_000 });
    await section.scrollIntoViewIfNeeded();
    await page
      .getByTestId("remote-models-uses-heading")
      .evaluate((node) => node.scrollIntoView({ block: "start" }));
    await shoot(page, `shared-models-${form}`);
    // Lending to people with developer access reveals the owner's real grant
    // controls. The isolated host's policy is disposable harness state.
    const sharing = page.getByTestId("remote-models-sharing-heading");
    await sharing.evaluate((node) => node.scrollIntoView({ block: "start" }));
    const developer = page.getByRole("radio", { name: /Developer/ }).first();
    if (await developer.isVisible().catch(() => false)) {
      await developer.click();
      await expect(page.getByText("Models lent to developers").first()).toBeVisible({
        timeout: 30_000,
      });
      await sharing.evaluate((node) => node.scrollIntoView({ block: "start" }));
    }
    await shoot(page, `shared-models-lending-${form}`);
  } finally {
    await secondary.close();
  }
}

// ── Form factors ────────────────────────────────────────────────────────────

test.beforeAll(async () => {
  await mkdir(SHOTS, { recursive: true });
});

test.describe("desktop 1440x900 @2x", () => {
  test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  test.describe.configure({ timeout: 420_000 });

  test("share app", async ({ page }) => captureShareApp(page, "desktop"));
  test("local models", async ({ page }) => captureLocalModels(page, "desktop"));
  test("shared models", async ({ page }) => captureSharedModels(page, "desktop"));
  test("remote desktop", async ({ page }) => captureRemoteDesktop(page, "desktop"));
  test("activity", async ({ page }) => captureActivity(page, "desktop"));
  test("orchestrate", async ({ page }) => {
    test.setTimeout(480_000);
    await captureOrchestrate(page, "desktop");
  });
});

test.describe("compact 390x844 @3x", () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
  test.describe.configure({ timeout: 420_000 });

  test("share app", async ({ page }) => captureShareApp(page, "phone"));
  test("local models", async ({ page }) => captureLocalModels(page, "phone"));
  test("shared models", async ({ page }) => captureSharedModels(page, "phone"));
  test("remote desktop", async ({ page }) => captureRemoteDesktop(page, "phone"));
  test("activity", async ({ page }) => captureActivity(page, "phone"));
  test("orchestrate", async ({ page }) => {
    test.setTimeout(480_000);
    await captureOrchestrate(page, "phone");
  });
});
