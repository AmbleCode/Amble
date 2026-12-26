import { expect, test, type Page } from "../support/fixtures";
import { gotoAppShell, openSettings } from "../support/helpers/app";
import { expectSettingsHeader, openHostSection } from "../support/helpers/settings";
import { getServerId } from "../support/helpers/server-id";
import { connectDaemonClient } from "../support/helpers/daemon-client-loader";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";

type ExperimentClient = Pick<
  DaemonClient,
  | "connect"
  | "close"
  | "fetchWorkspaces"
  | "getHarnessExperiment"
  | "setHarnessExperiment"
  | "getHarnessExperimentSelection"
  | "setHarnessExperimentSelection"
>;

async function enterExperiments(page: Page) {
  await openHostSection(page, getServerId(), "experiments");
  await expect(page.getByTestId("harness-experiments-settings")).toBeVisible();
}

for (const theme of ["dark", "light"] as const) {
  for (const width of [1280, 390]) {
    test(`Experiments has an Extend destination and search result (${theme}, ${width}px)`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript((colorScheme) => {
        if (localStorage.getItem("@lyre:experiments-navigation-seeded")) return;
        localStorage.setItem(
          "@paseo:app-settings",
          JSON.stringify({ experienceMode: "developer", theme: colorScheme }),
        );
        localStorage.setItem("@lyre:experiments-navigation-seeded", "true");
      }, theme);
      await page.goto("/settings");
      await page.getByTestId("settings-scope-computer").click();
      const entry = page.getByTestId("settings-host-section-experiments");
      await expect(entry).toBeVisible();
      await expect(entry.locator("../..")).toContainText("Extend");
      await entry.click();
      if (width === 390) {
        await expect(
          page.getByText("Experiments", { exact: true }).filter({ visible: true }),
        ).toBeVisible();
      } else {
        await expectSettingsHeader(page, "Experiments");
      }
      await expect(page.getByTestId("harness-experiments-settings")).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath("experiments-page.png"), fullPage: true });
      await page.goto(buildSettingsHostSectionRoute(getServerId(), "ai"));
      if (width === 390) await page.getByTestId("ai-agents-page-chooser").click();
      await expect(page.getByTestId("ai-agents-tab-experiments")).toHaveCount(0);
      await expect(page.getByTestId("ai-agents-chooser-experiments")).toHaveCount(0);
      await page.goto("/settings");
      await page.getByTestId("settings-search-input").fill("Experiments");
      await page.getByTestId("settings-search-result-host-section-experiments").click();
      await expect(page).toHaveURL(new RegExp(`/settings/hosts/${getServerId()}/experiments$`));
      await expect(page.getByTestId("harness-experiments-settings")).toBeVisible();
    });
  }
}

test("Add-ons Experiments selects one test harness per project and retains it after reload", async ({
  page,
  withWorkspace,
}, testInfo) => {
  test.setTimeout(180_000);
  const workspace = await withWorkspace({ prefix: "harness-experiment-" });
  const client = await connectDaemonClient<ExperimentClient>({
    clientIdPrefix: "harness-settings",
  });
  let projectId: string | undefined;
  try {
    const registered = (await client.fetchWorkspaces()).entries.find(
      (entry) => entry.id === workspace.workspaceId,
    );
    expect(registered).toBeTruthy();
    const registeredProjectId = registered!.projectId;
    if (!registeredProjectId) throw new Error("Test workspace has no project");
    projectId = registeredProjectId;
    expect((await client.getHarnessExperiment(registeredProjectId)).enabled).toBe(false);
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoAppShell(page);
    await openSettings(page);
    await enterExperiments(page);
    await page.getByTestId("harness-experiment-project-trigger").click();
    await page.getByTestId(`harness-project-${projectId}`).click();
    await expect(page.getByTestId(`harness-project-${projectId}`)).toBeHidden();
    const control = page.getByTestId("harness-experiment-selection-trigger");
    await expect(control).toBeEnabled();
    await expect(control).toHaveAccessibleName("Test harness (Off)");
    await page.screenshot({
      path: testInfo.outputPath("experimental-desktop-off.png"),
      fullPage: true,
    });
    await control.click();
    await page.getByTestId("harness-choice-adaptive").click();
    await expect(page.getByTestId("harness-choice-adaptive")).toHaveCount(0);
    await expect(control).toHaveAccessibleName("Test harness (Adaptive source workflow)");
    await expect
      .poll(async () => (await client.getHarnessExperiment(projectId!)).enabled)
      .toBe(true);
    await control.click();
    await page.getByTestId("harness-choice-harness2").click();
    await expect(page.getByTestId("harness-choice-harness2")).toHaveCount(0);
    await expect(control).toHaveAccessibleName("Test harness (Harness² optimization)");
    await expect
      .poll(async () => {
        const snapshot = await client.getHarnessExperimentSelection(projectId!);
        return { enabled: snapshot.enabled, harness: snapshot.harness };
      })
      .toEqual({ enabled: true, harness: "harness2" });

    await page.reload();
    await enterExperiments(page);
    await page.getByTestId("harness-experiment-project-trigger").click();
    await page.getByTestId(`harness-project-${projectId}`).click();
    await expect(page.getByTestId(`harness-project-${projectId}`)).toBeHidden();
    await expect(control).toHaveAccessibleName("Test harness (Harness² optimization)");
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(control).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath("experimental-compact-on.png"),
      fullPage: true,
    });
    await control.click();
    await page.getByTestId("harness-choice-off").click();
    await expect(page.getByTestId("harness-choice-off")).toHaveCount(0);
    await expect(control).toHaveAccessibleName("Test harness (Off)");
    await expect
      .poll(async () => (await client.getHarnessExperimentSelection(projectId!)).enabled)
      .toBe(false);
    // Opening/toggling settings must not start a proposer, solver or experiment.
    expect((await client.getHarnessExperimentSelection(projectId!)).lastReport).toBeNull();
  } finally {
    if (projectId)
      await client
        .setHarnessExperimentSelection(projectId, { enabled: false, harness: "harness2" })
        .catch(() => undefined);
    await client.close();
  }
});
