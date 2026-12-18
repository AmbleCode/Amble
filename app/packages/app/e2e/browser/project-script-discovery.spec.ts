import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "../support/fixtures";
import { seedWorkspace } from "../support/helpers/seed-client";
import { openProjectSettings, clickSaveProjectSettings } from "../support/helpers/project-settings";
import { gotoAppShell } from "../support/helpers/app";
import { getServerId } from "../support/helpers/server-id";
import { buildProjectsSettingsRoute } from "@/utils/host-routes";
import type { Locator, Page } from "@playwright/test";

async function scrollListWithWheel(page: Page, list: Locator, otherList: Locator) {
  await list.scrollIntoViewIfNeeded();
  const otherScrollTop = await otherList.evaluate((element) => element.scrollTop);
  const before = await list.evaluate((element) => element.scrollTop);
  const box = await list.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.wheel(0, 240);
  await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBeGreaterThan(before);
  expect(await otherList.evaluate((element) => element.scrollTop)).toBe(otherScrollTop);
}

for (const width of [1280, 390]) {
  test(`discovered scripts can be browsed, added and saved at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const names = [
      "dev",
      "build",
      "test",
      "lint",
      "typecheck",
      "saved",
      ...Array.from({ length: 35 }, (_, n) => `maintenance-${String(n).padStart(2, "0")}`),
    ];
    const savedScripts = {
      saved: { command: "echo saved" },
      "maintenance-00": { command: "npm run maintenance-00" },
      ...Object.fromEntries(
        Array.from({ length: 15 }, (_, n) => [
          `saved-${String(n).padStart(2, "0")}`,
          { command: "echo saved" },
        ]),
      ),
    };
    const workspace = await seedWorkspace({
      repoPrefix: "script-catalog-",
      repo: {
        paseoConfig: { customField: "preserved", scripts: savedScripts },
        files: [
          {
            path: "package.json",
            content: JSON.stringify({
              scripts: Object.fromEntries(names.map((name) => [name, "echo task"])),
            }),
          },
        ],
      },
    });
    try {
      await gotoAppShell(page);
      await page.goto(buildProjectsSettingsRoute(getServerId()));
      await openProjectSettings(page, workspace.projectDisplayName);
      const catalog = page.getByTestId("script-catalog-list");
      const scripts = page.getByTestId("scripts-list");
      // Saved scripts and automatic defaults already in the menu are unavailable.
      for (const name of ["dev", "build", "test", "lint", "typecheck", "saved", "maintenance-00"]) {
        await expect(page.getByTestId(`script-catalog-add-${name}`)).toHaveCount(0);
      }
      await scrollListWithWheel(page, scripts, catalog);
      await scrollListWithWheel(page, catalog, scripts);
      await page.getByTestId("scripts-group").scrollIntoViewIfNeeded();
      await page.screenshot({ path: test.info().outputPath(`script-panels-${width}.png`) });
      // The last catalog item remains reachable through the bounded scroll area.
      await page.getByTestId("script-catalog-add-maintenance-34").click();
      await expect(page.getByTestId("script-edit-name")).toHaveValue("maintenance-34");
      await expect(page.getByTestId("script-edit-command")).toHaveValue("npm run maintenance-34");
      await page.getByTestId("script-edit-save").click();
      await expect(page.getByTestId("script-catalog-add-maintenance-34")).toHaveCount(0);
      // Filtering follows the unsaved name, including renaming an existing draft.
      await scripts.getByText("maintenance-34", { exact: true }).click();
      await page.getByTestId("script-edit-name").fill("maintenance-custom");
      await page.getByTestId("script-edit-save").click();
      await expect(page.getByTestId("script-catalog-add-maintenance-34")).toHaveCount(1);
      await scripts.getByText("maintenance-custom", { exact: true }).click();
      await page.getByTestId("script-edit-name").fill("maintenance-34");
      await page.getByTestId("script-edit-save").click();
      await expect(page.getByTestId("script-catalog-add-maintenance-34")).toHaveCount(0);
      // Add script also exposes the catalog, while retaining manual entry fields.
      await page.getByRole("button", { name: "Add script", exact: true }).click();
      for (const name of ["dev", "saved", "maintenance-00", "maintenance-34"]) {
        await expect(page.getByTestId(`script-edit-catalog-add-${name}`)).toHaveCount(0);
      }
      await page.getByTestId("script-edit-catalog-search").fill("maintenance-12");
      await page.getByTestId("script-edit-catalog-add-maintenance-12").click();
      await expect(page.getByTestId("script-edit-name")).toHaveValue("maintenance-12");
      await expect(page.getByTestId("script-edit-command")).toHaveValue("npm run maintenance-12");
      await page.getByTestId("script-edit-save").click();
      // Catalog selection is a draft until the existing project Save succeeds.
      const configPath = path.join(workspace.repoPath, "paseo.json");
      expect(JSON.parse(await readFile(configPath, "utf8")).scripts).toEqual(savedScripts);
      const catalogBeforeSave = await page.getByTestId("script-catalog").elementHandle();
      await clickSaveProjectSettings(page);
      await expect
        .poll(async () => JSON.parse(await readFile(configPath, "utf8")))
        .toMatchObject({
          customField: "preserved",
          scripts: {
            ...savedScripts,
            "maintenance-34": { command: "npm run maintenance-34" },
            "maintenance-12": { command: "npm run maintenance-12" },
          },
        });
      // The defaults remain implicit, rather than becoming accidental saved overrides.
      expect(Object.keys(JSON.parse(await readFile(configPath, "utf8")).scripts)).toHaveLength(
        Object.keys(savedScripts).length + 2,
      );
      // The screen reloads its form from the saved file, replacing the catalog.
      await catalogBeforeSave?.waitForElementState("hidden");
      await page.getByTestId("script-catalog").scrollIntoViewIfNeeded();
      await page.screenshot({ path: test.info().outputPath(`script-catalog-${width}.png`) });
    } finally {
      await workspace.cleanup();
    }
  });
}
