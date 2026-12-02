import { expect, test, type Page } from "../support/fixtures";
import { getE2EDaemonPort } from "../support/helpers/daemon-port";
import { loadSessionMessageReaders } from "../support/helpers/new-workspace";

test.use({
  e2eDaemonEnvironment: {
    NODE_OPTIONS: [process.env.NODE_OPTIONS, "--conditions=source"].filter(Boolean).join(" "),
  },
});

async function isolateUsage(page: Page) {
  const frames = await loadSessionMessageReaders();
  const daemonPort = getE2EDaemonPort();
  const isLoopback = (url: URL) => ["localhost", "127.0.0.1"].includes(url.hostname);
  const isFixture = (url: URL) =>
    isLoopback(url) && [daemonPort, process.env.E2E_METRO_PORT].includes(url.port);
  await page.routeWebSocket(
    (url) => !isFixture(url),
    (ws) => ws.close(),
  );
  await page.route(
    (url) => !isFixture(url),
    (route) => route.abort(),
  );
  await page.routeWebSocket(
    (url) => isLoopback(url) && url.port === daemonPort,
    (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((message) => {
        const request = frames.client(message);
        if (request?.type === "usage.list_reports.request") {
          ws.send(
            JSON.stringify({
              type: "session",
              message: {
                type: "usage.list_reports.response",
                payload: { requestId: request.requestId, reports: [] },
              },
            }),
          );
        } else if (request?.type === "provider.usage.list.request") {
          ws.send(
            JSON.stringify({
              type: "session",
              message: {
                type: "provider.usage.list.response",
                payload: {
                  requestId: request.requestId,
                  providers: [],
                  fetchedAt: "2026-10-16T00:00:00.000Z",
                },
              },
            }),
          );
        } else if (request?.type === "agent.resolve_usage_report.request") {
          ws.send(
            JSON.stringify({
              type: "session",
              message: {
                type: "rpc_error",
                payload: {
                  requestId: request.requestId,
                  requestType: request.type,
                  error: "Usage is unavailable in the notification visual fixture",
                  code: "agent_resolve_usage_report_failed",
                },
              },
            }),
          );
        } else server.send(message);
      });
      server.onMessage((message) => ws.send(message));
    },
  );
}

for (const { width, theme } of [
  { width: 390, theme: "light" },
  { width: 1100, theme: "dark" },
] as const) {
  test(`notification Settings retains choices at ${width}px in ${theme}`, async ({
    page,
  }, info) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 950 });
    await isolateUsage(page);
    await page.addInitScript((chosenTheme) => {
      localStorage.setItem("@paseo:app-settings", JSON.stringify({ theme: chosenTheme }));
      localStorage.setItem(
        "amble-notifications-v1",
        JSON.stringify({
          version: 0,
          state: {
            mode: "mine",
            workspaceMutes: {},
            completionDigest: { enabled: true, intervalMinutes: 15 },
          },
        }),
      );
    }, theme);
    await page.goto("/settings/notifications");
    const choices = page.getByRole("radiogroup", { name: "Notify me about", exact: true });
    await expect(choices).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId("ntfy-settings")).toHaveCount(0);
    await expect(page.getByRole("switch", { name: "Use ntfy", exact: true })).toHaveCount(0);
    const mine = page.getByRole("radio", { name: "My prompts only", exact: true });
    const off = page.getByRole("radio", { name: "Off", exact: true });
    await expect(mine).toHaveAttribute("aria-checked", "true");
    await off.click();
    await expect(off).toHaveAttribute("aria-checked", "true");
    await mine.click();
    await expect(mine).toHaveAttribute("aria-checked", "true");
    await expect(page.getByText("Group finished work", { exact: true })).toBeVisible();
    await expect(page.getByText("Send summary every", { exact: true })).toBeVisible();
    await expect(page.getByText("Every 15 minutes", { exact: true })).toBeVisible();
    await expect(
      page.getByText(
        "Choose what interrupts you on this device. Your other devices keep their own settings.",
        { exact: true },
      ),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
      ),
    ).toBe(true);
    await choices.scrollIntoViewIfNeeded();
    await info.attach(`notifications-${width}-${theme}`, {
      body: await page.screenshot({ path: info.outputPath(`notifications-${width}-${theme}.png`) }),
      contentType: "image/png",
    });
    // No operating-system Test action is invoked; this is renderer/choice evidence.
  });
}
