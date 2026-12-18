// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { test } from "../support/fixtures";
import { installHostClientsScenario, readHost } from "../support/helpers/plugin-hosts";

test("plugin discovers offline hosts and borrows another host without installing there", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const hosts = await installHostClientsScenario(page);
  try {
    await hosts.expectOnline();
    await readHost(page, "selected", "selected:secondary=false");
    await readHost(page, "Secondary", `${hosts.serverId}:secondary=true`);
    await hosts.disposeSecondaryAndExpectObservationReleased();
    await readHost(page, "Secondary", `${hosts.serverId}:secondary=true`);
    await readHost(page, "missing", "Unknown Amble host: missing");
    await hosts.reloadAndExpectObservationReleased();
    await readHost(page, "Secondary", `${hosts.serverId}:secondary=true`);
    await page.screenshot({ path: test.info().outputPath("two-hosts.png") });
    await hosts.restartSecondary();
    await hosts.expectOnline();
    await readHost(page, "Secondary", `${hosts.serverId}:secondary=true`);
    await hosts.useCompactLayout();
    await readHost(page, "Secondary", `${hosts.serverId}:secondary=true`);
    await page.screenshot({ path: test.info().outputPath("two-hosts-compact.png") });
    await hosts.disconnectSecondary();
    await readHost(page, "Secondary", `Amble host is disconnected: ${hosts.serverId}`);
    await readHost(page, "selected", "selected:secondary=false");
  } finally {
    await hosts.close();
  }
});
