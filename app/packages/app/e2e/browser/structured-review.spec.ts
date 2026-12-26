// Actual SPA + isolated source daemon scenarios. Run only in the prepared test fixture.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { createTempGitRepo } from "../support/helpers/workspace";
import { getServerId } from "../support/helpers/server-id";
import { buildHostWorkspaceRoute } from "../../src/utils/host-routes";
import { openChangesPanel, waitForWorkspaceTabsVisible } from "../support/helpers/workspace-tabs";
import { getE2EDaemonPort } from "../support/helpers/daemon-port";
import { loadSessionMessageReaders } from "../support/helpers/new-workspace";

test.use({
  e2eDaemonEnvironment: {
    NODE_OPTIONS: [process.env.NODE_OPTIONS, "--conditions=source"].filter(Boolean).join(" "),
  },
});

async function isolateReviewFixture(page: Page) {
  const daemonPort = getE2EDaemonPort(),
    metroPort = process.env.E2E_METRO_PORT;
  if (!metroPort || !/^\d+$/.test(metroPort) || metroPort === "6767" || metroPort === "6777")
    throw new Error("REVIEW_E2E_REQUIRES_ISOLATED_METRO_PORT");
  const loopback = (url: URL) => ["localhost", "127.0.0.1"].includes(url.hostname);
  const fixturePort = (url: URL) => [daemonPort, metroPort].includes(url.port);
  await page.route(
    (url) => !loopback(url) || !fixturePort(url) || url.protocol !== "http:",
    (route) => route.abort(),
  );
  await page.routeWebSocket(
    (url) => !loopback(url) || !fixturePort(url) || url.protocol !== "ws:",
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
        // Resolve unrelated usage requests before they reach any provider/account owner.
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
              error: "Usage is unavailable in the structured review fixture",
              code: "agent_resolve_usage_report_failed",
            },
          };
        if (response) socket.send(JSON.stringify({ type: "session", message: response }));
        else server.send(message);
      });
      server.onMessage((message) => socket.send(message));
    },
  );
}

const before = "export const value = 1;\n";
const reviewed = "export const value = 2;\n";
const fixturePath = "src/reviewed-file.ts";

async function startNewSideReview(page: Page) {
  const body = page.getByTestId("diff-file-0-body").filter({ visible: true }).first();
  const canvas = page.getByTestId("git-diff-canvas").filter({ visible: true }).first();
  const bounds = await body.boundingBox();
  const fontSize = await canvas.evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).fontSize),
  );
  if (!bounds) throw new Error("Review diff body did not settle");
  const lineHeight = Math.round(fontSize * 1.5);
  // This fixture has one hunk header, one removal and one addition. Target the
  // addition directly; probing/canceling the old row can leave its hover target
  // behind the compact sheet's closing animation.
  const targetY = bounds.y + lineHeight * 2.5;
  const add = page.getByRole("button", { name: "Add review comment", exact: true });
  await expect
    .poll(
      async () => {
        await page.mouse.move(bounds.x + 20, targetY);
        const target = (await add.count()) ? await add.boundingBox({ timeout: 1_000 }) : null;
        return Boolean(target && Math.abs(target.y + target.height / 2 - targetY) < lineHeight / 4);
      },
      { timeout: 10_000, message: "The added line's review target must settle before opening" },
    )
    .toBe(true);
  await add.click();
  await expect(page.getByTestId("review-suggest-replacement")).toBeVisible();
  const sheet = page.getByTestId("review-comment-sheet");
  if (await sheet.count()) await expect(sheet).toContainText(`${fixturePath} · +1`);
}

for (const scenario of [
  { mode: "light", width: 1180 },
  { mode: "dark", width: 390 },
]) {
  test(`structured review uses the real diff snapshot in ${scenario.mode} at ${scenario.width}`, async ({
    page,
    e2eWorkerClient,
    e2eWorker,
  }, info) => {
    await isolateReviewFixture(page);
    const repo = await createTempGitRepo("structured-review-", {
      files: [{ path: fixturePath, content: before }],
    });
    // A worker may retain native watchers until its daemon stops. Use its
    // existing ownership boundary for deleting this exact disposable repo.
    e2eWorker.deferCleanup(repo.cleanup);
    let projectId: string | null = null;
    try {
      const sourcePath = path.join(repo.path, fixturePath);
      await writeFile(sourcePath, reviewed);
      const created = await e2eWorkerClient.createWorkspace({
        source: { kind: "directory", path: repo.path },
      });
      expect(created.workspace, created.error ?? "Workspace creation failed").toBeTruthy();
      projectId = created.workspace!.projectId;
      await page.addInitScript(
        ({ mode }) => {
          const stored = JSON.parse(localStorage.getItem("@amble:app-settings") ?? "{}");
          localStorage.setItem("@amble:app-settings", JSON.stringify({ ...stored, theme: mode }));
          localStorage.setItem(
            "@amble:changes-preferences",
            JSON.stringify({
              layout: "unified",
              desktopTreeVisible: false,
              wrapLines: true,
              hideWhitespace: false,
            }),
          );
        },
        { mode: scenario.mode },
      );
      // Open the existing Changes tab, then retain its selection through the compact transition.
      await page.setViewportSize({ width: 1180, height: 900 });
      await page.goto(buildHostWorkspaceRoute(getServerId(), created.workspace!.id));
      await waitForWorkspaceTabsVisible(page);
      await openChangesPanel(page);
      // The default comparison, All changes, has no stable review identity on the host.
      const tree = page.getByTestId("changes-tree-panel").filter({ visible: true });
      await tree.getByTestId("changes-diff-status-trigger").click();
      await page.getByTestId("changes-diff-mode-uncommitted").click();
      await expect(tree.getByTestId("changes-diff-status-trigger")).toContainText("Uncommitted");
      await page.setViewportSize({ width: scenario.width, height: 900 });
      const panel = page.getByTestId("working-diff-panel").filter({ visible: true }).first();
      await expect(panel.getByTestId("diff-file-0-body")).toBeVisible();
      await startNewSideReview(page);
      await page.getByTestId("review-suggest-replacement").click();
      await page.getByTestId("replacement-suggestion-code").fill("  replacement();\n");
      await page
        .getByTestId("replacement-suggestion-note")
        .fill("Keep the draft and original revision");
      await page.getByTestId("replacement-suggestion-save").click();
      expect(await readFile(sourcePath, "utf8")).toBe(reviewed);
      await page.screenshot({
        path: info.outputPath(`structured-review-spa-${scenario.mode}-${scenario.width}.png`),
      });
    } finally {
      // Unsubscribe before removing the exact created project. Preserve the
      // fixture's leak guard and propagate cleanup failures.
      try {
        if (!page.isClosed()) await page.close();
      } finally {
        if (projectId) await e2eWorkerClient.removeProject(projectId);
      }
    }
  });
}
