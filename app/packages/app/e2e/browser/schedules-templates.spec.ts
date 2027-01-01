import { expect, test } from "../support/fixtures";
import { seedWorkspace } from "../support/helpers/seed-client";
import { waitForSidebarHydration } from "../support/helpers/workspace-ui";
import { expectStableHeight } from "../support/helpers/settled";
import { projectEquivalenceViewKey } from "../support/helpers/project-view-key";
import { buildSchedulesRoute } from "../../src/utils/host-routes";
import { SCHEDULE_TEMPLATES } from "../../src/schedules/schedule-templates";

for (const mode of ["developer"] as const) {
  test(`templates support review, cancellation, and explicit creation in ${mode}`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    const workspace = await seedWorkspace({ repoPrefix: "schedule-template-", git: false });
    const scheduleName = `Dependency review ${mode} ${Date.now()}`;
    const client = workspace.client as unknown as {
      scheduleList(): Promise<{
        schedules: {
          id: string;
          name: string | null;
          prompt: string;
          status: string;
          cadence: { type: "cron"; expression: string; timezone?: string };
          target: { type: string; config?: { cwd?: string } };
        }[];
        error: string | null;
      }>;
      scheduleDelete(input: { id: string }): Promise<{ error: string | null }>;
    };
    const capture = (filename: string) =>
      page.screenshot({
        path: testInfo.outputPath(filename),
        mask: [page.getByRole("button", { name: /^Usage:/ })],
      });
    try {
      await page.addInitScript((experienceMode) => {
        const key = "@amble:app-settings";
        const settings = JSON.parse(localStorage.getItem(key) ?? "{}");
        localStorage.setItem(key, JSON.stringify({ ...settings, experienceMode, theme: "dark" }));
      }, mode);
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto("/");
      await waitForSidebarHydration(page);
      await page.goto(buildSchedulesRoute());
      await expect(page.getByTestId("schedules-empty")).toBeVisible({ timeout: 30_000 });
      await expectStableHeight(page.getByTestId("schedule-templates"));
      await capture(`schedules-empty-${mode}-desktop.png`);
      const before = await client.scheduleList();
      expect(before.error).toBeNull();

      await expect(page.getByTestId("schedules-view")).toHaveCount(0);
      await expect(page.getByTestId("schedule-form-sheet")).toHaveCount(0);
      await expectStableHeight(page.getByTestId("schedule-templates"));
      await page.getByTestId("schedule-template-dependency-review").click();
      const sheet = page.getByTestId("schedule-form-sheet");
      await expect(sheet).toBeVisible();
      const template = SCHEDULE_TEMPLATES.find((item) => item.id === "dependency-review")!;
      await expect(page.getByTestId("schedule-prompt-input")).toHaveValue(template.prompt);
      await expect(page.getByTestId("schedule-cadence-preset-trigger")).toContainText("Monday");
      await expect(page.getByTestId("schedule-cadence-time")).toHaveValue("09:00");
      const timezone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
      await expect(page.getByTestId("schedule-cadence-timezone-trigger")).toContainText(timezone);
      await page.getByTestId("schedule-advanced-toggle").click();
      await expect(page.getByTestId("schedule-name-input")).toHaveValue(template.name);
      await page.getByTestId("schedule-name-input").fill("My dependency review");
      await page.getByTestId("schedule-advanced-toggle").click();
      await page.getByTestId("schedule-advanced-toggle").click();
      await expect(page.getByTestId("schedule-name-input")).toHaveValue("My dependency review");
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(sheet).toHaveCount(0);
      const after = await client.scheduleList();
      expect(after.error).toBeNull();
      expect(after.schedules.map((item) => item.id)).toEqual(
        before.schedules.map((item) => item.id),
      );

      await page.setViewportSize({ width: 390, height: 844 });
      // Only the phone layout has this button; `schedules-new` is there before the switch too.
      await expect(page.getByTestId("menu-button").filter({ visible: true })).toBeVisible();
      await expectStableHeight(page.getByTestId("schedule-templates"));
      await page.getByTestId("schedules-new").click();
      await expect(sheet).toBeVisible();
      await expect(page.getByTestId("schedule-prompt-input")).toHaveValue("");
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(sheet).toHaveCount(0);
      await expect(page.getByTestId("schedules-view")).toHaveCount(0);
      await expect(page.getByTestId("schedules-empty")).toBeVisible();
      await expectStableHeight(page.getByTestId("schedule-templates"));
      await capture(`schedules-empty-${mode}-mobile.png`);

      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.getByTestId("schedule-template-dependency-review").click();
      await expect(sheet).toBeVisible();
      await page.getByTestId("schedule-project-trigger").click();
      await page
        .getByTestId(`schedule-project-option-${projectEquivalenceViewKey(workspace.projectKey)}`)
        .click();
      await page.getByTestId("schedule-agent-workspace-toggle").click();
      await page.getByRole("button", { name: /select model/i }).click();
      const picker = page.getByTestId("combobox-desktop-container");
      await picker.getByRole("textbox").first().fill("Ten second stream");
      await picker.getByText("Ten second stream", { exact: true }).click();
      await page.getByTestId("schedule-advanced-toggle").click();
      await page.getByTestId("schedule-name-input").fill(scheduleName);
      await page.getByTestId("schedule-form-submit").click();
      await expect(sheet).toHaveCount(0, { timeout: 30_000 });
      const saved = await client.scheduleList();
      expect(saved.error).toBeNull();
      const created = saved.schedules.find((item) => item.name === scheduleName);
      expect(created).toMatchObject({
        prompt: template.prompt,
        cadence: { type: "cron", expression: template.expression, timezone },
        target: { type: "new-agent", config: { cwd: workspace.repoPath.replaceAll("\\", "/") } },
      });
      const row = page.getByTestId(`schedule-row-${created!.id}`);
      const persistedStatus = async () => {
        const list = await client.scheduleList();
        expect(list.error).toBeNull();
        return list.schedules.find((item) => item.id === created!.id)?.status;
      };
      await expect(row).toBeVisible();
      const menu = page.getByTestId(`schedule-kebab-${created!.id}`);
      await menu.click();
      await expect(page.getByTestId(`schedule-menu-run-${created!.id}`)).toBeEnabled();
      await page.getByTestId(`schedule-menu-pause-${created!.id}`).click();
      await expect(row).toContainText("Paused");
      await expect.poll(persistedStatus).toBe("paused");
      await expect(sheet).toHaveCount(0);
      await expectStableHeight(row);
      await capture(`schedules-populated-${mode}-desktop.png`);
      await page.setViewportSize({ width: 390, height: 844 });
      // A row measured before the phone layout is one line shorter than after it.
      await expect(page.getByTestId("menu-button").filter({ visible: true })).toBeVisible();
      await expectStableHeight(row);
      await capture(`schedules-populated-${mode}-mobile.png`);
      await menu.click();
      await page.getByTestId(`schedule-menu-resume-${created!.id}`).click();
      await expect(row).toContainText("Active");
      await expect.poll(persistedStatus).toBe("active");
      await menu.click();
      await page.getByTestId(`schedule-menu-pause-${created!.id}`).click();
      await expect(row).toContainText("Paused");
      await expect.poll(persistedStatus).toBe("paused");
      await menu.click();
      await Promise.all([
        page.waitForEvent("dialog").then(async (dialog) => {
          expect(dialog.message()).toContain(scheduleName);
          return dialog.dismiss();
        }),
        page.getByTestId(`schedule-menu-delete-${created!.id}`).click(),
      ]);
      await expect(row).toBeVisible();
      expect((await client.scheduleList()).schedules.some((item) => item.id === created!.id)).toBe(
        true,
      );
    } finally {
      try {
        const remaining = await client.scheduleList();
        const created = remaining.schedules.find((item) => item.name === scheduleName);
        if (created) await client.scheduleDelete({ id: created.id });
      } finally {
        await workspace.cleanup();
      }
    }
  });
}
