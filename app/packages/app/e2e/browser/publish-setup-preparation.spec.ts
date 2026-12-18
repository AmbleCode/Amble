import { writeFileSync } from "node:fs";
import path from "node:path";
import { test, expect } from "../support/fixtures";
import { daemonWsRoutePattern } from "../support/helpers/daemon-port";

test("prepared Publish setup stays visible while the real host refreshes it", async ({
  page,
  withWorkspace,
}) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => {
    localStorage.setItem(
      "@paseo:app-settings",
      JSON.stringify({ experienceMode: "developer", theme: "dark" }),
    );
  });
  const workspace = await withWorkspace({ prefix: "publish-prepared-long-project-name-" });
  let responses = 0;
  let hold = false;
  const pending: Array<() => void> = [];
  const requests: Array<{ type?: string; allowProjectCode?: boolean }> = [];
  await page.routeWebSocket(daemonWsRoutePattern(), (browser) => {
    const server = browser.connectToServer();
    browser.onMessage((message) => {
      if (typeof message === "string") {
        const envelope = JSON.parse(message) as { message?: (typeof requests)[number] };
        if (envelope.message?.type?.startsWith("publish.store.")) requests.push(envelope.message);
      }
      server.send(message);
    });
    server.onMessage((message) => {
      if (typeof message === "string") {
        const envelope = JSON.parse(message) as { message?: { type?: string } };
        if (envelope.message?.type === "publish.store.inspect.response") {
          responses++;
          if (hold) {
            pending.push(browser.send.bind(browser, message));
            return;
          }
        }
      }
      browser.send(message);
    });
  });
  await workspace.navigateTo();
  // Opening a workspace inspects nothing; the first check runs when Publish is opened.
  await expect(page.getByTestId("workspace-explorer-toggle").first()).toBeVisible();
  expect(requests).toEqual([]);
  await page.getByTestId("workspace-explorer-toggle").first().click();
  await page.getByTestId("workspace-tab-publish").filter({ visible: true }).click();
  await expect.poll(() => responses, { timeout: 60_000 }).toBeGreaterThan(0);
  await expect(page.getByTestId("store-publish-identity-input")).toBeVisible();
  expect(requests.filter((request) => request.allowProjectCode)).toEqual([]);
  await page.getByTestId("workspace-tab-files").filter({ visible: true }).click();
  await expect(page.getByTestId("store-publish-panel").filter({ visible: true })).toHaveCount(0);

  // Change actual setup after that inspection. Delay only its next reply,
  // retaining the real application, theme, project boundary and host inspection.
  writeFileSync(
    path.join(workspace.repoPath, "app.json"),
    JSON.stringify({ expo: { android: { package: "net.example.prepared" } } }),
  );
  hold = true;
  await page.getByTestId("workspace-tab-publish").filter({ visible: true }).click();
  const sheet = page.getByTestId("store-publish-panel");
  const identity = page.getByTestId("store-publish-identity-input");
  await expect(identity).toBeVisible();
  await expect(page.getByTestId("store-publish-setup-loading")).toHaveCount(0);
  await expect(
    sheet.getByText("Showing the last check while Amble checks for changes."),
  ).toBeVisible();
  await expect(page.getByTestId("store-publish-review")).toBeDisabled();
  await identity.fill("com.example.retained");
  await expect.poll(() => pending.length, { timeout: 60_000 }).toBe(1);
  await page.screenshot({
    path: "../../../output/publish-setup-preparation-20261005/refresh-1280.png",
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(identity).toHaveValue("com.example.retained");
  await expect(page.getByTestId("store-publish-setup-loading")).toHaveCount(0);
  await page.screenshot({
    path: "../../../output/publish-setup-preparation-20261005/refresh-390.png",
  });
  hold = false;
  pending.splice(0).forEach((release) => release());
  await expect(identity).toHaveCount(0);
  // The Explorer starts closed on a phone, so open it to read the refreshed panel.
  await page.getByTestId("workspace-explorer-toggle").filter({ visible: true }).click();
  await expect(sheet.getByText(/Finish setup/)).toBeVisible();
  await page.screenshot({
    path: "../../../output/publish-setup-preparation-20261005/updated-390.png",
  });
  const readOnlyTypes = new Set([
    "publish.store.inspect.request",
    "publish.store.actions.list.request",
  ]);
  expect(requests.filter((request) => !readOnlyTypes.has(request.type ?? ""))).toEqual([]);
});
