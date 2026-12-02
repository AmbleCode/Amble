import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { getServerId } from "../support/helpers/server-id";
import { connectSeedClient } from "../support/helpers/seed-client";
import { createTempGitRepo } from "../support/helpers/workspace";
import { waitForTabBar } from "../support/helpers/launcher";
import { buildHostWorkspaceRoute, buildSettingsAddHostRoute } from "@/utils/host-routes";

/**
 * Populated real-theme Library and Connect evidence for root visual review. It seeds disposable
 * temp git repos through the existing seed client, opens the real workspace once so the Library
 * orders its project by real work activity, then captures settled desktop and 390 layouts.
 *
 * Fixture repos only; no credentials, invitations or provider inference. The Share sheet is not
 * captured (no local-owner bridge in the browser fixture).
 */

const SHOTS = "../../../output/ui-main-20260921/evidence/validation-screenshots";

test("captures a populated real-theme Library at desktop and 390px", async ({ page }) => {
  test.setTimeout(180_000);
  const repoA = await createTempGitRepo("library-populated-a");
  const repoB = await createTempGitRepo("library-populated-b-with-a-longer-name");
  const client = await connectSeedClient();
  try {
    const first = await client.createWorkspace({
      source: { kind: "directory", path: repoA.path },
    });
    await client.createWorkspace({ source: { kind: "directory", path: repoB.path } });
    if (!first.workspace) throw new Error(first.error ?? "Failed to create workspace");

    await gotoAppShell(page);
    // Open the workspace once so its project is the Library's most recently worked-on row.
    await page.goto(buildHostWorkspaceRoute(getServerId(), first.workspace.id));
    await waitForTabBar(page);

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/open-project");
    await expect(page.getByTestId("library-screen")).toBeVisible({ timeout: 30_000 });
    const rows = page.getByTestId(/^library-project-row-/);
    await expect(rows.first()).toContainText("library-populated-a");
    await page.screenshot({ path: `${SHOTS}/library-populated-desktop-1280.png`, fullPage: true });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: `${SHOTS}/library-populated-390.png`, fullPage: true });
  } finally {
    await client.close().catch(() => undefined);
    await repoA.cleanup().catch(() => undefined);
    await repoB.cleanup().catch(() => undefined);
  }
});

test("captures the real-theme Connect intent modal at desktop and 390px", async ({ page }) => {
  test.setTimeout(120_000);

  async function captureConnect(width: number, height: number, name: string) {
    // Set the viewport FIRST so the dialog mounts at that width and settles; resizing with a
    // dialog already open can dismiss it before the screenshot.
    await page.setViewportSize({ width, height });
    await gotoAppShell(page);
    await page.goto(buildSettingsAddHostRoute(`capture-${width}`));
    const modal = page.getByTestId("add-host-method-modal");
    await expect(modal).toBeVisible({ timeout: 30_000 });
    const intent = page.getByTestId("add-host-intent-my-computer");
    await expect(intent).toBeVisible();
    // The dialog itself must be settled inside the viewport, not merely attached.
    await expect(modal).toBeInViewport({ ratio: 0.9 });
    await expect(intent).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: `${SHOTS}/${name}` });
  }

  await captureConnect(1280, 900, "connect-modal-desktop-1280.png");
  await captureConnect(390, 844, "connect-modal-390.png");
});
