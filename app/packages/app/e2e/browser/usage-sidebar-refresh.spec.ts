import path from "node:path";
import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { seedSidebarFooterPreferences } from "../support/helpers/sidebar-nav-settings";
import { installUsageReportsFixture } from "../support/helpers/usage-reports";
import {
  claudeAndCodexReports,
  closeUsage,
  openCompactSidebar,
  openUsageAccounts,
  openUsageFromIcon,
  usageItem,
  usageModal,
} from "../support/helpers/usage-sidebar-item";

for (const compact of [false, true]) {
  test(`sidebar refreshes usage after five minutes (${compact ? "compact" : "desktop"})`, async ({
    page,
  }) => {
    await page.setViewportSize(
      compact ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    );
    await page.clock.install();
    let usedPct = 20;
    const fixture = await installUsageReportsFixture(page, {
      lists: [
        () => {
          const reports = claudeAndCodexReports();
          for (const entry of reports) {
            if (entry.report.status !== "available") continue;
            for (const window of entry.report.windows) window.usedPct = usedPct;
          }
          return reports;
        },
      ],
    });
    await seedSidebarFooterPreferences(page, [{ key: "usage", visible: true }]);
    await gotoAppShell(page);
    // The phone sidebar has no usage summary to poll, so its reading is in Usage, under More. That
    // modal loads when it opens: five minutes on, reopening it reads the host again.
    let reading = usageItem(page).getByTestId("sidebar-usage-pinned-window").first();
    const readUsageOnPhone = async () => {
      if (!(await page.getByTestId("sidebar-more").filter({ visible: true }).count())) {
        await openCompactSidebar(page);
      }
      await openUsageFromIcon(page);
      await openUsageAccounts(usageModal(page));
      return usageModal(page)
        .getByText(/^\d+% used/)
        .first();
    };
    if (compact) {
      reading = await readUsageOnPhone();
    } else {
      await expect(usageItem(page).getByTestId("sidebar-usage-pinned-window")).toHaveCount(4);
    }
    await expect(reading).toContainText("20%");
    if (compact) await closeUsage(page);
    // Pause after startup so the five-minute boundary has a fixed origin.
    await page.clock.pauseAt(new Date(Date.now() + 1000));
    const initialReads = fixture.listRequests().length;
    usedPct = 65;
    await page.clock.fastForward(5 * 60_000);
    // Deliver query notifications scheduled after the asynchronous WebSocket response.
    await page.clock.resume();
    if (compact) reading = await readUsageOnPhone();
    await expect(reading).toContainText("65%");
    expect(fixture.listRequests().length).toBeGreaterThan(initialReads);
    expect(fixture.listRequests().every((request) => !request.forceRefresh)).toBe(true);
    const directory = process.env.PASEO_QA_SCREENSHOT_DIR;
    if (directory) {
      await page.screenshot({
        path: path.join(directory, `sidebar-refresh-${compact ? "compact" : "desktop"}.png`),
      });
    }
  });
}
