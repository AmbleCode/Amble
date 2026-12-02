import { test, expect } from "../support/fixtures";
import { openAddProjectFlow } from "../support/helpers/add-project-flow";
import { gotoAppShell } from "../support/helpers/app";
import { addConnectedHostAndReload, waitForConnectedHost } from "../support/helpers/hosts";
import {
  startIsolatedHostDaemon,
  type IsolatedHostDaemon,
} from "../support/helpers/isolated-host-daemon";
import { getServerId } from "../support/helpers/server-id";

const SECONDARY_HOST_ID = "import-conversation-secondary";
const SECONDARY_HOST_LABEL = "Conversation Mac";
const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
];

test.describe("Add Project conversation import", () => {
  test.describe.configure({ timeout: 120_000 });

  for (const viewport of VIEWPORTS) {
    test(`opens immediately with one device at ${viewport.width}px`, async ({ page }, testInfo) => {
      await gotoAppShell(page);
      await openAddProjectFlow(page);
      await page.setViewportSize(viewport);
      await page.getByTestId("add-project-flow-method-import-session").click();

      await expect(page.getByTestId("add-project-flow")).toHaveCount(0);
      await expect(page.getByTestId("host-chooser")).toHaveCount(0);
      await expect(page.getByTestId("import-session-sheet")).toBeVisible();
      await expect(page.getByTestId("import-session-scope")).toHaveText("Sessions on localhost");
      await expect(page.getByTestId("import-session-provider-tab")).toBeVisible();
      // Locator screenshots wait for the sheet header to stop moving before capturing the page.
      await page.getByTestId("import-session-scope").screenshot();
      await page.screenshot({ path: testInfo.outputPath("import-conversation.png") });

      await page.getByRole("button", { name: "Close", exact: true }).click();
      await expect(page.getByTestId("import-session-sheet")).not.toBeVisible();
    });
  }

  test.describe("with two connected devices", () => {
    let secondaryHost: IsolatedHostDaemon;

    test.beforeAll(async () => {
      secondaryHost = await startIsolatedHostDaemon(SECONDARY_HOST_ID);
    });

    test.afterAll(async () => {
      await secondaryHost?.close();
    });

    for (const viewport of VIEWPORTS) {
      test(`opens for the chosen device and survives cancellation at ${viewport.width}px`, async ({
        page,
      }, testInfo) => {
        await gotoAppShell(page);
        await addConnectedHostAndReload(page, {
          serverId: secondaryHost.serverId,
          label: SECONDARY_HOST_LABEL,
          port: secondaryHost.port,
        });
        await waitForConnectedHost(page, {
          serverId: SECONDARY_HOST_ID,
          endpoint: `localhost:${secondaryHost.port}`,
        });

        await openAddProjectFlow(page);
        await page.setViewportSize(viewport);
        await page.getByTestId("add-project-flow-method-import-session").click();
        await expect(page.getByTestId("add-project-flow")).toHaveCount(0);
        await expect(page.getByTestId("host-chooser")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByTestId("host-chooser")).toHaveCount(0);
        await expect(page.getByTestId("import-session-sheet")).not.toBeVisible();

        for (const host of [
          { serverId: secondaryHost.serverId, label: SECONDARY_HOST_LABEL },
          { serverId: getServerId(), label: "localhost" },
        ]) {
          // Open through the desktop sidebar, then exercise the real compact presentation too.
          await page.setViewportSize(VIEWPORTS[0]);
          await openAddProjectFlow(page);
          await page.setViewportSize(viewport);
          await page.getByTestId("add-project-flow-method-import-session").click();
          await page.getByTestId(`host-chooser-row-${host.serverId}`).click();

          await expect(page.getByTestId("host-chooser")).toHaveCount(0);
          await expect(page.getByTestId("import-session-sheet")).toBeVisible();
          await expect(page.getByTestId("import-session-scope")).toHaveText(
            `Sessions on ${host.label}`,
          );
          await expect(page.getByTestId("import-session-provider-tab")).toBeVisible();
          await page.getByTestId("import-session-scope").screenshot();
          await page.screenshot({ path: testInfo.outputPath(`import-${host.serverId}.png`) });

          await page.getByRole("button", { name: "Close", exact: true }).click();
          await expect(page.getByTestId("import-session-sheet")).not.toBeVisible();
        }
      });
    }
  });
});
