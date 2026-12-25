import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test as base, expect, type Page } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import {
  createFakeStoreToolchain,
  type FakeStoreToolchain,
} from "../support/helpers/fake-store-toolchain";

/**
 * Settled real-theme Publish states on the real app shell (real Metro + real unistyles).
 *
 * The daemon's store inspection is filesystem/env detection, so a seeded temp repo settles
 * without any live provider, store, credential or deploy call. `fastlane`/`java`/`vercel` are
 * local stubs that record a marker only for a real (non `--version`) invocation, so each test
 * can prove the release command owner was never invoked during setup/review.
 *
 * The mock-payload vitest browser project is NOT this: it aliases unistyles to a light test
 * theme and must stay labelled as logic evidence, never actual-theme acceptance.
 */

const SHOTS = "../../../output/ui-main-20260921/publish-deploy-round-3/current";

// One owned, worker-scoped toolchain: created before the daemon starts and torn down after the
// worker finishes, and injected into the daemon env so the daemon and the marker assertions
// share the same fixture.
const test = base.extend<
  Record<never, never>,
  { fakeStoreToolchain: FakeStoreToolchain; e2eDaemonEnvironment: Record<string, string> }
>({
  fakeStoreToolchain: [
    // eslint-disable-next-line no-empty-pattern -- Playwright parses the first parameter by destructuring.
    async ({}, runFixture) => {
      const toolchain = createFakeStoreToolchain();
      try {
        await runFixture(toolchain);
      } finally {
        toolchain.dispose();
      }
    },
    { scope: "worker" },
  ],
  e2eDaemonEnvironment: [
    async ({ fakeStoreToolchain }, runFixture) => {
      await runFixture({
        PATH: fakeStoreToolchain.pathValue,
        ANDROID_HOME: fakeStoreToolchain.androidHome,
        // resolveFastlane returns the bundled copy when AMBLE_TOOLCHAIN_DIR is truthy, so an
        // inherited override must be neutralized or the PATH stub is ignored.
        AMBLE_TOOLCHAIN_DIR: "",
      });
    },
    { scope: "worker" },
  ],
});

test.beforeEach(({ fakeStoreToolchain }) => {
  fakeStoreToolchain.reset();
});

async function openPublish(page: Page) {
  await gotoAppShell(page);
  await page.getByTestId("workspace-explorer-toggle").first().click();
  await page.getByTestId("workspace-tab-publish").filter({ visible: true }).click();
  const panel = page.getByTestId("store-publish-panel");
  await expect(panel).toBeVisible({ timeout: 30_000 });
  return panel;
}

// Narrowing to a phone closes the desktop Explorer; a person opens it again there.
async function showOnPhone(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId("workspace-explorer-toggle").filter({ visible: true }).first().click();
  await page.getByTestId("workspace-tab-publish").filter({ visible: true }).click();
}

function seedAndroidReview(repoPath: string): void {
  mkdirSync(path.join(repoPath, "android/app/build/outputs/bundle/release"), { recursive: true });
  mkdirSync(path.join(repoPath, ".amble/store"), { recursive: true });
  writeFileSync(
    path.join(repoPath, "app.json"),
    JSON.stringify({ expo: { android: { package: "net.example.app" } } }),
  );
  writeFileSync(path.join(repoPath, "android/gradlew"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  writeFileSync(
    path.join(repoPath, "android/app/build.gradle"),
    [
      "android {",
      "  signingConfigs {",
      "    release {",
      "      storeFile file('upload.keystore')",
      "    }",
      "  }",
      "}",
      "",
    ].join("\n"),
  );
  // inspect only checks that the host-local credential file exists.
  writeFileSync(path.join(repoPath, ".amble/store/play-service-account.json"), "{}");
  writeFileSync(
    path.join(repoPath, "android/app/build/outputs/bundle/release/app-release.aab"),
    "",
  );
}

function seedWebReady(repoPath: string): void {
  mkdirSync(path.join(repoPath, ".amble/store"), { recursive: true });
  mkdirSync(path.join(repoPath, ".vercel"), { recursive: true });
  writeFileSync(path.join(repoPath, "vercel.json"), "{}\n");
  writeFileSync(path.join(repoPath, ".vercel/project.json"), JSON.stringify({ projectId: "p" }));
  writeFileSync(path.join(repoPath, ".amble/store/web-vercel-token"), "fixture-token\n");
}

function seedDesktop(repoPath: string): void {
  writeFileSync(
    path.join(repoPath, "package.json"),
    JSON.stringify({ name: "fixture", version: "1.0.0" }),
  );
  writeFileSync(path.join(repoPath, "electron-builder.yml"), "appId: net.example.fixture\n");
}

test.describe("Publish settled states (real theme)", () => {
  test("missing Mobile setup settles to the blocked checklist", async ({
    page,
    withWorkspace,
    fakeStoreToolchain,
  }) => {
    test.setTimeout(180_000);
    const workspace = await withWorkspace({ prefix: "publish-missing-" });
    await workspace.navigateTo();
    await openPublish(page);

    await expect(page.getByText(/Finish setup/)).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("store-publish-recheck")).toBeVisible();
    expect(fakeStoreToolchain.actionMarkers()).toEqual([]);

    await page.screenshot({ path: `${SHOTS}/publish-missing-setup-1280.png` });
    await showOnPhone(page);
    await expect(page.getByText(/Finish setup/)).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/publish-missing-setup-390.png` });
  });

  test("seeded Android review shows effect and acknowledgement controls without running", async ({
    page,
    withWorkspace,
    fakeStoreToolchain,
  }) => {
    test.setTimeout(180_000);
    const workspace = await withWorkspace({ prefix: "publish-review-" });
    seedAndroidReview(workspace.repoPath);
    await workspace.navigateTo();
    await openPublish(page);

    const review = page.getByTestId("store-publish-review");
    await expect(review).toBeVisible({ timeout: 60_000 });
    await review.click();

    await expect(page.getByTestId("store-publish-release-review")).toBeVisible();
    await expect(page.getByTestId("store-publish-status-draft")).toBeVisible();
    // Effect-named default: an internal draft upload, no public acknowledgement.
    await expect(page.getByTestId("store-publish-confirm")).toHaveText(/Upload draft/);
    await expect(page.getByTestId("store-publish-public-ack")).toHaveCount(0);

    await page.getByTestId("store-publish-track-production").click();
    await page.getByTestId("store-publish-status-completed").click();
    await expect(page.getByTestId("store-publish-public-ack")).toBeVisible();
    await expect(page.getByTestId("store-publish-confirm")).toHaveText(/Submit production release/);
    expect(fakeStoreToolchain.actionMarkers()).toEqual([]);

    await page.screenshot({ path: `${SHOTS}/publish-android-review-1280.png` });
    await showOnPhone(page);
    await expect(page.getByTestId("store-publish-public-ack")).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/publish-android-review-390.png` });
  });

  test("Web target shows provider setup states", async ({
    page,
    withWorkspace,
    fakeStoreToolchain,
  }) => {
    test.setTimeout(180_000);
    const workspace = await withWorkspace({ prefix: "publish-web-setup-" });
    await workspace.navigateTo();
    const panel = await openPublish(page);

    await panel.getByTestId("store-publish-target-web").filter({ visible: true }).click();
    await expect(page.getByTestId("store-publish-web")).toBeVisible({ timeout: 60_000 });
    // The Vercel CLI is installed but signed out. Netlify and Railway fail their version probes.
    const providerSelect = panel.getByTestId("store-publish-web-provider-select");
    await providerSelect.click();
    const vercel = page.getByTestId("store-publish-web-provider-vercel");
    await expect(vercel.getByText("Sign in needed", { exact: true })).toBeVisible();
    for (const provider of ["netlify", "railway"]) {
      await expect(
        page
          .getByTestId(`store-publish-web-provider-${provider}`)
          .getByText("CLI needed", { exact: true }),
      ).toBeVisible();
    }
    await vercel.click();
    expect(fakeStoreToolchain.actionMarkers()).toEqual([]);

    await page.screenshot({ path: `${SHOTS}/publish-web-setup-1280.png` });
    await showOnPhone(page);
    await expect(providerSelect).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/publish-web-setup-390.png` });
  });

  test("seeded Web provider shows the ready-to-deploy review before Run", async ({
    page,
    withWorkspace,
    fakeStoreToolchain,
  }) => {
    test.setTimeout(180_000);
    const workspace = await withWorkspace({ prefix: "publish-web-ready-" });
    seedWebReady(workspace.repoPath);
    await workspace.navigateTo();
    const panel = await openPublish(page);

    await panel.getByTestId("store-publish-target-web").filter({ visible: true }).click();
    await expect(page.getByTestId("store-publish-web")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText("Project configuration", { exact: true })).toBeVisible();
    await expect(page.getByText("Command-line tool", { exact: true })).toBeVisible();
    await expect(page.getByText("Provider account", { exact: true })).toBeVisible();
    await expect(page.getByText("Destination project", { exact: true })).toBeVisible();
    // A deployable provider is only waiting for the notice to be confirmed.
    await expect(page.getByText("Confirm the notice above to enable Deploy.")).toBeVisible();

    const run = page.getByTestId("store-publish-web-run");
    await expect(run).toBeDisabled();
    await page.getByTestId("store-publish-web-ack").click();
    await expect(run).toBeEnabled();
    // Ready-to-deploy review is captured before any Run; the command owner stays uninvoked.
    expect(fakeStoreToolchain.actionMarkers()).toEqual([]);

    await page.screenshot({ path: `${SHOTS}/publish-web-ready-1280.png` });
    await showOnPhone(page);
    await expect(page.getByTestId("store-publish-web-ack")).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/publish-web-ready-390.png` });
  });

  test("Desktop options settle with destination, signing and acknowledgement controls", async ({
    page,
    withWorkspace,
    fakeStoreToolchain,
  }) => {
    test.setTimeout(180_000);
    const workspace = await withWorkspace({ prefix: "publish-desktop-" });
    seedDesktop(workspace.repoPath);
    await workspace.navigateTo();
    const panel = await openPublish(page);

    await panel.getByTestId("store-publish-target-desktop").filter({ visible: true }).click();
    await expect(page.getByTestId("store-publish-desktop")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("store-publish-desktop-destination")).toBeVisible();
    await expect(page.getByTestId("store-publish-desktop-signing")).toBeVisible();
    await expect(page.getByTestId("store-publish-desktop-ack")).toBeVisible();
    await expect(page.getByTestId("store-publish-desktop-run")).toBeVisible();
    expect(fakeStoreToolchain.actionMarkers()).toEqual([]);

    await page.screenshot({ path: `${SHOTS}/publish-desktop-options-1280.png` });
    await showOnPhone(page);
    await expect(page.getByTestId("store-publish-desktop-ack")).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/publish-desktop-options-390.png` });
  });

  test("Release tools anchors keep an edited parameter and never run an action", async ({
    page,
    withWorkspace,
    fakeStoreToolchain,
  }) => {
    test.setTimeout(180_000);
    const workspace = await withWorkspace({ prefix: "publish-tools-" });
    // An upload shows its settings only once the project has what the upload needs.
    seedAndroidReview(workspace.repoPath);
    await workspace.navigateTo();
    await openPublish(page);

    await page.getByTestId("store-publish-tools").click();
    await expect(page.getByTestId("store-publish-tools-page")).toBeVisible({ timeout: 60_000 });

    // The track control renders below the action row; the action row itself is the Run button,
    // so this test reaches the parameter directly and never requests an action.
    const track = page.getByTestId("store-publish-parameter-android.supply-track");
    await expect(track).toBeVisible();
    await track.getByRole("button", { name: "Production" }).click();
    await expect(track.getByRole("button", { name: "Production" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    // Navigate to another category and back; the edited parameter is retained.
    await page.getByTestId("store-publish-tools-anchor-versioning").click();
    await expect(page.getByTestId("store-publish-tools-page")).toBeVisible();
    await page.getByTestId("store-publish-tools-anchor-upload").click();
    await expect(track).toBeVisible();
    await expect(track.getByRole("button", { name: "Production" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    // Opening and navigating the tools page must not run an action.
    expect(fakeStoreToolchain.actionMarkers()).toEqual([]);

    await page.screenshot({ path: `${SHOTS}/publish-tools-anchor-1280.png` });
    await showOnPhone(page);
    await expect(page.getByTestId("store-publish-tools-page")).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/publish-tools-anchor-390.png` });
  });
});
