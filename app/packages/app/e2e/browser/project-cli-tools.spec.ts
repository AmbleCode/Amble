import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { openLegacyHostSectionRoute } from "../support/helpers/settings";
import { getServerId } from "../support/helpers/server-id";
import { connectDaemonClient } from "../support/helpers/daemon-client-loader";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";

test.use({ e2eDaemonConfig: { version: 1, daemon: { terminalProfiles: [] } } });

const SHOTS = "../../../output/project-cli-tools";

test("Find CLIs on the Terminals page adds a found command through the real host", async ({
  page,
}) => {
  const serverId = getServerId();
  await gotoAppShell(page);
  await openLegacyHostSectionRoute(page, serverId, "terminals");

  // A cold Metro bundle and the first daemon connection take tens of seconds on this
  // harness, and the section shows "Connect to this host" until the session is up.
  // Wait for the connected section instead of racing the default expect timeout.
  await expect(page.getByTestId("terminal-profiles-section")).toBeVisible({ timeout: 90_000 });

  const find = page.getByTestId("find-cli-button");
  await expect(find).toHaveText("Find CLIs");
  await expect(page.getByTestId("terminal-profiles-add-button")).toBeVisible();
  await expect(page.getByTestId("terminal-more-cli-connections")).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/terminals-desktop.png` });

  const lookupClient = await connectDaemonClient<DaemonClient>({
    clientIdPrefix: "cli-tools-check",
  });
  let found: { name: string; command: string } | undefined;
  try {
    found = (await lookupClient.findCliTools()).find((tool) => tool.status === "found");
  } finally {
    await lookupClient.close();
  }

  await find.click();
  const dialog = page.getByTestId("find-cli-dialog");
  // The computer running the test decides whether any known CLI is installed.
  if (!found) {
    await expect(page.getByTestId("find-cli-empty")).toBeVisible();
    return;
  }
  await expect(page.getByTestId("find-cli-results")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/find-desktop.png` });
  await dialog.getByRole("button", { name: `Add ${found.name}`, exact: true }).click();

  const form = page.getByTestId("cli-tool-form-fields");
  await expect(form.getByLabel("Name", { exact: true })).toHaveValue(found.name);
  await expect(form.getByLabel("Command prefix or executable path")).toHaveValue(found.command);
  await form.getByRole("button", { name: "Save CLI", exact: true }).click();
  await expect(form).toBeHidden();
  const saved = page.getByTestId("terminal-profiles-card").getByText(found.name, { exact: true });
  await expect(saved).toHaveCount(1);
  await page.reload();
  // The reload reconnects from scratch; the saved profile only renders once the host is back.
  await expect(page.getByTestId("terminal-profiles-section")).toBeVisible({ timeout: 90_000 });
  await expect(saved).toHaveCount(1);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(find).toBeVisible();
  await expect(find).toBeInViewport();
  await page.screenshot({ path: `${SHOTS}/terminals-compact.png` });
});
