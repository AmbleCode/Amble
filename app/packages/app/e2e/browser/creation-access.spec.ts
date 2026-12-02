import { test, expect } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { openMobileAgentSidebar } from "../support/helpers/sidebar";
import { getServerId } from "../support/helpers/server-id";
import {
  addProjectFlow,
  chooseAddProjectTab,
  expectAddProjectTab,
} from "../support/helpers/add-project-flow";

for (const mode of ["guided", "developer"] as const) {
  for (const width of [1440, 390]) {
    test(`${mode} creation access at ${width}px survives reload`, async ({
      page,
      withWorkspace,
    }, testInfo) => {
      test.setTimeout(180_000);
      const workspace = await withWorkspace({ prefix: "Creation-access-" });
      await page.addInitScript((experienceMode) => {
        if (localStorage.getItem("creation-access-seeded")) return;
        const key = "@paseo:app-settings";
        const settings = JSON.parse(localStorage.getItem(key) ?? "{}");
        localStorage.setItem(key, JSON.stringify({ ...settings, experienceMode }));
        localStorage.setItem("creation-access-seeded", "1");
      }, mode);
      await page.setViewportSize({ width, height: 900 });
      await gotoAppShell(page);
      await workspace.navigateTo();
      if (width === 390) await openMobileAgentSidebar(page);

      if (mode === "guided") {
        await page.getByTestId(width === 390 ? "sidebar-nav-overflow" : "sidebar-more").click();
        await expect(page.getByTestId("sidebar-more-new-workspace")).toBeVisible();
        await page.screenshot({ path: testInfo.outputPath(`guided-more-${width}.png`) });
        await page.getByTestId("sidebar-more-new-workspace").click();
        await expect(page).toHaveURL(/\/new\?/);
        const route = new URL(page.url());
        expect(route.searchParams.get("serverId")).toBe(getServerId());
        expect(route.searchParams.get("dir")).toBe(workspace.repoPath);
        expect(route.searchParams.get("projectId")).toBeTruthy();
        await expect(page.getByRole("button", { name: "Workspace project" })).toContainText(
          "Creation-access-",
        );
        await expect(page.getByTestId("sidebar-more-new-workspace")).toBeHidden();
        if (width === 390) await openMobileAgentSidebar(page);
      }

      await page.getByTestId("sidebar-add-project").click();
      await expect(addProjectFlow(page)).toBeVisible();
      await expectAddProjectTab(page, "existing");
      await page.screenshot({ path: testInfo.outputPath(`project-first-${mode}-${width}.png`) });
      await chooseAddProjectTab(page, "new-folder");
      await expectAddProjectTab(page, "new-folder");
      await chooseAddProjectTab(page, "clone");
      await expectAddProjectTab(page, "clone");
      await page.keyboard.press("Escape");
      await expect(addProjectFlow(page)).toBeHidden();

      await page.reload();
      await expect
        .poll(() =>
          page.evaluate(
            () => JSON.parse(localStorage.getItem("@paseo:app-settings") ?? "{}").experienceMode,
          ),
        )
        .toBe(mode);
      if (width === 390) await openMobileAgentSidebar(page);
      await page.getByTestId("sidebar-add-project").click();
      await expectAddProjectTab(page, "existing");
    });
  }
}
