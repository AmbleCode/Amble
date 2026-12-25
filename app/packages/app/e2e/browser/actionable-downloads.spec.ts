import type { Download } from "../../src/stores/download-store";
import { expect, test, type Page } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { getE2EDaemonPort } from "../support/helpers/daemon-port";
import { loadSessionMessageReaders } from "../support/helpers/new-workspace";

// Uses the actual app layout/toast/store, with fake local actions and no saved-file OS calls.
type FixtureWindow = Window & {
  __r?: {
    getModules(): Map<number, { publicModule?: { exports?: Record<string, unknown> } }>;
  };
  __downloadFixture?: {
    calls: Array<{ action: "open" | "reveal"; id: string }>;
    failOpen: boolean;
    pending: boolean;
    reject?: () => void;
  };
};
interface Store {
  setState(state: { downloads: Map<string, Download>; activeDownloadId: string }): void;
}

async function isolateDownloads(page: Page) {
  const daemonPort = getE2EDaemonPort();
  const metroPort = process.env.E2E_METRO_PORT;
  if (!metroPort || !/^\d+$/.test(metroPort) || metroPort === "6767" || metroPort === "6777")
    throw new Error("DOWNLOAD_E2E_REQUIRES_ISOLATED_METRO_PORT");
  const loopback = (url: URL) => ["localhost", "127.0.0.1"].includes(url.hostname);
  const fixture = (url: URL) => loopback(url) && [daemonPort, metroPort].includes(url.port);
  const forbidden: string[] = [];
  await page.route(
    (url) => !fixture(url) || url.protocol !== "http:",
    (route) => {
      forbidden.push(new URL(route.request().url()).origin);
      return route.abort();
    },
  );
  await page.routeWebSocket(
    (url) => !fixture(url) || url.protocol !== "ws:",
    (socket) => socket.close(),
  );
  const frames = await loadSessionMessageReaders();
  await page.routeWebSocket(
    (url) => loopback(url) && url.port === daemonPort && url.protocol === "ws:",
    (socket) => {
      const server = socket.connectToServer();
      socket.onMessage((message) => {
        const request = frames.client(message);
        let response: unknown;
        if (request?.type === "usage.list_reports.request")
          response = {
            type: "usage.list_reports.response",
            payload: { requestId: request.requestId, reports: [] },
          };
        else if (request?.type === "provider.usage.list.request")
          response = {
            type: "provider.usage.list.response",
            payload: {
              requestId: request.requestId,
              providers: [],
              fetchedAt: "2026-10-16T00:00:00.000Z",
            },
          };
        else if (request?.type === "agent.resolve_usage_report.request")
          response = {
            type: "rpc_error",
            payload: {
              requestId: request.requestId,
              requestType: request.type,
              code: "agent_resolve_usage_report_failed",
              error: "Usage is unavailable in the download fixture",
            },
          };
        if (response) socket.send(JSON.stringify({ type: "session", message: response }));
        else server.send(message);
      });
      server.onMessage((message) => socket.send(message));
    },
  );
  return forbidden;
}

async function seedCompleted(page: Page, pending = false) {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const modules = (window as FixtureWindow).__r?.getModules();
          return (
            modules &&
            [...modules.values()].some((record) =>
              Boolean(record.publicModule?.exports?.useDownloadStore),
            )
          );
        }),
      { timeout: 30_000 },
    )
    .toBe(true);
  await page.evaluate((actionPending) => {
    const target = window as FixtureWindow;
    const record = [...target.__r!.getModules().values()].find(
      (candidate) => candidate.publicModule?.exports?.useDownloadStore,
    );
    const store = record!.publicModule!.exports!.useDownloadStore as Store;
    const fixture = {
      calls: [] as Array<{ action: "open" | "reveal"; id: string }>,
      failOpen: true,
      pending: actionPending,
      reject: undefined as (() => void) | undefined,
    };
    target.__downloadFixture = fixture;
    target.ambleDesktop = {
      // The real preload always exposes events; app overlays subscribe as soon as it exists.
      events: { on: async () => () => {} },
      fileDownloadActions: async (input) => {
        fixture.calls.push(input);
        if (input.action === "open" && fixture.pending)
          return new Promise<void>((_done, reject) => {
            fixture.reject = () => reject(new Error("C:/private/fake-only.xlsx"));
          });
        if (input.action === "open" && fixture.failOpen) {
          fixture.failOpen = false;
          throw new Error("C:/private/fake-only.xlsx");
        }
      },
    };
    const download: Download = {
      id: "saved-download-a",
      serverId: "fake-sending-computer",
      scopeId: "fake-project",
      path: "C:/sending-computer/private/report.xlsx",
      fileName: "Amble-generated-spreadsheet-with-a-long-name-for-review.xlsx",
      startedAt: 1,
      status: "complete",
      localFileId: "opaque-local-save-a",
    };
    store.setState({
      downloads: new Map([
        [download.id, download],
        [
          "saved-download-b",
          {
            ...download,
            id: "saved-download-b",
            fileName: "second-report.xlsx",
            localFileId: "opaque-local-save-b",
          },
        ],
      ]),
      activeDownloadId: download.id,
    });
  }, pending);
}

for (const { width, theme, uiBaseFontSize } of [
  { width: 1200, theme: "dark", uiBaseFontSize: 14 },
  { width: 390, theme: "light", uiBaseFontSize: 14 },
  { width: 320, theme: "dark", uiBaseFontSize: 22 },
] as const) {
  test(`completed download actions use the real app at ${width}px in ${theme}`, async ({
    page,
  }, info) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 900 });
    const forbidden = await isolateDownloads(page);
    await page.addInitScript(
      (settings) => {
        localStorage.setItem(
          "@paseo:app-settings",
          JSON.stringify({ ...settings, language: "en", experienceMode: "developer" }),
        );
      },
      { theme, uiBaseFontSize },
    );
    await gotoAppShell(page);
    await seedCompleted(page);
    const toast = page.getByTestId("download-toast");
    await expect(toast.getByText("Download complete", { exact: true })).toBeVisible();
    const open = toast.getByRole("button", { name: "Open", exact: true });
    const reveal = toast.getByRole("button", { name: "Show in folder", exact: true });
    await expect(open).toBeVisible();
    await expect(reveal).toBeVisible();
    // Regression for the former three-second completion timer.
    await page.waitForTimeout(3200);
    await expect(open).toBeVisible();
    expect(await page.evaluate(() => (window as FixtureWindow).__downloadFixture!.calls)).toEqual(
      [],
    );
    await page.screenshot({ path: info.outputPath(`download-complete-${width}.png`) });
    const bounds = await toast.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return {
        left: box.left,
        right: box.right,
        bottom: box.bottom,
        overflow: element.scrollWidth > element.clientWidth + 1,
      };
    });
    expect(bounds.left).toBeGreaterThanOrEqual(0);
    expect(bounds.right).toBeLessThanOrEqual(width);
    expect(bounds.bottom).toBeLessThanOrEqual(900);
    expect(bounds.overflow).toBe(false);
    for (const button of [open, reveal]) {
      const box = await button.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
      expect(box!.height).toBeGreaterThanOrEqual(width < 768 ? 44 : 32);
    }
    await open.focus();
    await page.keyboard.press("Enter");
    await expect(toast.getByRole("alert")).toContainText("DOWNLOAD_OPEN_FAILED");
    await expect(toast).not.toContainText("fake-only");
    await page.screenshot({ path: info.outputPath(`download-open-error-${width}.png`) });
    await reveal.click();
    await expect(toast.getByRole("alert")).toHaveCount(0);
    expect(await page.evaluate(() => (window as FixtureWindow).__downloadFixture!.calls)).toEqual([
      { action: "open", id: "opaque-local-save-a" },
      { action: "reveal", id: "opaque-local-save-a" },
    ]);
    await seedCompleted(page, true);
    await open.click();
    await expect(open).toBeDisabled();
    await expect(open).toHaveAttribute("aria-busy", "true");
    await expect(reveal).toBeDisabled();
    await toast.getByRole("button", { name: "Close", exact: true }).click();
    await expect(toast.getByText("second-report.xlsx", { exact: true })).toBeVisible();
    await page.evaluate(() => (window as FixtureWindow).__downloadFixture!.reject!());
    await expect(toast.getByRole("alert")).toHaveCount(0);
    await expect(open).toBeEnabled();
    await toast.getByRole("button", { name: "Close", exact: true }).click();
    await expect(toast).toHaveCount(0);
    expect(forbidden).toEqual([]);
  });
}
