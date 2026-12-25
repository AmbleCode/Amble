// Actual SPA + isolated source host. Authored only; requires separate execution admission.
// Receipts, run IDs and timestamps come from the existing Tests terminal wrapper.
// No provider turns, fabricated receipts, session-store injection or synthetic WS replies.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import type { Locator, Page, WebSocketRoute } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { createTempGitRepo } from "../support/helpers/workspace";
import { getServerId } from "../support/helpers/server-id";
import { getE2EDaemonPort } from "../support/helpers/daemon-port";
import { waitForWorkspaceTabsVisible } from "../support/helpers/workspace-tabs";
import { buildHostWorkspaceRoute } from "../../src/utils/host-routes";

test.use({
  e2eForkProviders: [],
  e2eInjectAmbleTools: false,
  e2eDaemonEnvironment: {
    NODE_OPTIONS: [process.env.NODE_OPTIONS, "--conditions=source"].filter(Boolean).join(" "),
  },
  e2eDaemonConfig: {
    version: 1,
    pluginsEnabled: false,
    daemon: { mcp: { enabled: false, injectIntoAgents: false }, browserTools: { enabled: false } },
    agents: {
      providers: Object.fromEntries(
        ["claude", "codex", "copilot", "opencode", "pi", "omp"].map((id) => [
          id,
          { enabled: false },
        ]),
      ),
      metadataGeneration: { providers: [] },
    },
  },
});

const journalKey = "verification-runs-v1";
interface RunObservation {
  scope: { serverId: string; projectId: string; workspaceId: string; cwd: string };
  run: { runId: string; terminalId: string; path: string };
  result: null | {
    runId: string;
    status: string;
    exitCode: number | null;
    reporter: string;
    counts: unknown;
    startedAt: string;
    finishedAt: string | null;
  };
  savedAt: string;
  conversationId: string | null;
  artifacts: unknown[];
}

async function journalBytes(page: Page): Promise<string | null> {
  // Observation only. The product is the sole writer of saved-run metadata.
  return page.evaluate((key) => localStorage.getItem(key), journalKey);
}

async function savedRuns(page: Page, workspaceId: string): Promise<RunObservation[]> {
  const raw = await journalBytes(page);
  if (!raw) return [];
  const journal = JSON.parse(raw) as { version: number; entries: RunObservation[] };
  expect(journal.version).toBe(1);
  return journal.entries.filter((entry) => entry.scope.workspaceId === workspaceId);
}

function history(page: Page): Locator {
  return page.getByTestId("verification-run-history").filter({ visible: true });
}

function runRow(page: Page, runId: string): Locator {
  return history(page).getByTestId(`verification-run-${runId}`);
}

async function openReview(page: Page) {
  await page.getByTestId("workspace-header-menu-trigger").filter({ visible: true }).first().click();
  const action = page.getByTestId("workspace-header-review-packet").filter({ visible: true });
  await expect(action).toHaveText("Review result");
  await action.click();
  // Saved tests is a section of the review, closed unless something in it needs attention.
  const section = page.getByTestId("review-section-history-toggle").filter({ visible: true });
  await expect(section).toBeVisible();
  if (!(await history(page).isVisible())) await section.click();
  await expect(history(page)).toBeVisible();
  // The test evidence is in its own Tests section, which opens the same way.
  const evidence = page.getByTestId("review-test-evidence");
  // A running or failed test opens this section by itself, which can land between looking and
  // pressing; the press then closes it again, so look again until it is open.
  await expect(async () => {
    if (!(await evidence.isVisible()))
      await page.getByTestId("review-section-tests-toggle").filter({ visible: true }).click();
    await expect(evidence).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  await expect(history(page)).toContainText("Saved on this device.");
}

/** A presentation change remounts the review, and Saved tests is closed again until opened. */
async function ensureHistoryOpen(page: Page) {
  await expect(async () => {
    if (!(await history(page).isVisible()))
      await page.getByTestId("review-section-history-toggle").filter({ visible: true }).click();
    await expect(history(page)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
}

async function closeReview(page: Page) {
  // The compact sheet portals its contents; use the real Close action, not the anchor.
  await page
    .getByRole("button", { name: "Close", exact: true })
    .filter({ visible: true })
    .last()
    .click();
  await expect(history(page)).toHaveCount(0);
}

async function privateTransport(page: Page) {
  const daemon = getE2EDaemonPort();
  const metro = process.env.E2E_METRO_PORT;
  if (!metro || !/^\d+$/u.test(metro) || ["6767", "6768", "6770", "6777"].includes(metro))
    throw new Error("VERIFICATION_HISTORY_REQUIRES_ISOLATED_PREVIEW");
  const ownEndpoint = (url: URL) =>
    ["localhost", "127.0.0.1"].includes(url.hostname) && [daemon, metro].includes(url.port);
  // The normal authorized private viewer uses its generated cross-origin localhost broker.
  // Never allow a public preview or a direct service URL as an acceptance substitute.
  const privateBroker = (url: URL) =>
    /^[a-f0-9]{48}\.localhost$/u.test(url.hostname) &&
    /^\d+$/u.test(url.port) &&
    !["6767", "6768", "6770", "6777"].includes(url.port);
  await page.route(
    (url) => url.protocol !== "http:" || !(ownEndpoint(url) || privateBroker(url)),
    (route) => route.abort(),
  );
  await page.routeWebSocket(
    (url) => url.protocol !== "ws:" || !(ownEndpoint(url) || privateBroker(url)),
    (socket) => socket.close(),
  );

  const sockets = new Set<{ browser: WebSocketRoute; server: WebSocketRoute }>();
  let paused = false;
  let connections = 0;
  await page.routeWebSocket(
    (url) => ownEndpoint(url) && url.port === daemon && url.protocol === "ws:",
    (browser) => {
      if (paused) {
        void browser.close({ code: 1012, reason: "Owned fixture transport paused" });
        return;
      }
      const server = browser.connectToServer();
      const socket = { browser, server };
      sockets.add(socket);
      connections++;
      // Forward only genuine frames from the real client/host. No permission or data substitution.
      browser.onMessage((message) => {
        if (!paused) server.send(message);
      });
      server.onMessage((message) => {
        if (!paused) browser.send(message);
      });
      browser.onClose(() => {
        sockets.delete(socket);
        void server.close();
      });
      server.onClose(() => {
        sockets.delete(socket);
        void browser.close();
      });
    },
  );
  return {
    connections: () => connections,
    async disconnect() {
      paused = true;
      await Promise.all(
        [...sockets].map(async ({ browser, server }) => {
          await Promise.all([
            browser.close({ code: 1012, reason: "Owned fixture connection interrupted" }),
            server.close({ code: 1012, reason: "Owned fixture connection interrupted" }),
          ]);
        }),
      );
    },
    reconnect() {
      paused = false;
    },
  };
}

// The fixture runs a real Node assertion, not a process that fabricates a reporter result.
const checkSource = [
  'const { test } = require("node:test");',
  'const assert = require("node:assert/strict");',
  'const fs = require("node:fs");',
  'test("owned project value is ready", () => {',
  '  assert.equal(fs.readFileSync("value.txt", "utf8").trim(), "ready");',
  "});",
  "",
].join("\n");
const previewSource = [
  'const http = require("node:http");',
  "const port = Number(process.env.PORT);",
  'if (!Number.isInteger(port) || port < 1) throw new Error("Fixture requires the script owner PORT");',
  "const server = http.createServer((_request, response) => {",
  '  response.writeHead(200, { "Content-Type": "text/html" });',
  '  response.end("<!doctype html><title>Owned verification project</title><p>Verification project</p>");',
  "});",
  'server.listen(port, "127.0.0.1", () => console.log("listening on " + port));',
  "",
].join("\n");

async function openTestsControl(page: Page) {
  await page.getByTestId("workspace-new-tab-button").filter({ visible: true }).first().click();
  await page.getByTestId("workspace-new-tab-menu-native-preview").filter({ visible: true }).click();
  await expect(page.getByTestId("preview-start-panel")).toBeVisible();
  await page.getByRole("button", { name: "Start preview", exact: true }).click();
  // Metro's existing enhanceMiddleware installs createBrowserPreviewGateway at
  // /__amble/preview. The ordinary E2E host registry is directTcp-only: these
  // recipes still need genuine owner/developer invitation enrollment so
  // resolveNativeRemotePreview can read the authorized browser owner record.
  // New tab > Preview > Start preview invokes startProjectPreview; the resulting
  // RemoteStudioSession/BrowserPane must render StudioToolbar's Tests control.
  // Missing capability is a fixture dependency, never a reason to inject a bridge.
  await expect(
    page.getByTestId("studio-run-tests").filter({ visible: true }),
    "VERIFICATION_HISTORY_AUTHORIZED_PREVIEW_FIXTURE_REQUIRED: real Preview > Start preview > Tests toolbar",
  ).toBeVisible({ timeout: 30_000 });
}

async function runDeclaredTests(
  page: Page,
  workspaceId: string,
  expectedStatus: "failed" | "passed",
) {
  const previous = new Set((await savedRuns(page, workspaceId)).map((entry) => entry.run.runId));
  await page.getByTestId("studio-run-tests").filter({ visible: true }).click();
  await openReview(page);
  await expect
    .poll(
      async () => {
        return (await savedRuns(page, workspaceId)).find(
          (entry) => !previous.has(entry.run.runId) && entry.result?.finishedAt,
        )?.result?.status;
      },
      { timeout: 30_000 },
    )
    .toBe(expectedStatus);
  const row = (await savedRuns(page, workspaceId)).find(
    (entry) => !previous.has(entry.run.runId) && entry.result?.finishedAt,
  )!;
  await expect(runRow(page, row.run.runId)).toContainText(
    expectedStatus === "failed" ? "Failed" : "Passed",
  );
  expect(row.result!.reporter).toBe("npm-exit");
  expect(row.result!.counts).toBeNull();
  expect(row.conversationId).toBeNull();
  expect(row.artifacts).toEqual([]);
  expect(Number.isFinite(Date.parse(row.result!.startedAt))).toBe(true);
  expect(Date.parse(row.result!.finishedAt!)).toBeGreaterThanOrEqual(
    Date.parse(row.result!.startedAt),
  );
  return row;
}

const scenarios = [
  { theme: "light", width: 1280 },
  { theme: "dark", width: 390 },
];

// These cases need no preview renderer, receipt seed, conversation or provider.
for (const scenario of scenarios) {
  test(`empty saved history is reachable and recovers its connection at ${scenario.width}`, async ({
    page,
    e2eWorkerClient,
    e2eWorker,
  }, info) => {
    test.setTimeout(90_000);
    const transport = await privateTransport(page);
    const repo = await createTempGitRepo("verification-history-empty-");
    e2eWorker.deferCleanup(repo.cleanup);
    let projectId: string | undefined;
    try {
      const created = await e2eWorkerClient.createWorkspace({
        source: { kind: "directory", path: repo.path },
      });
      expect(created.workspace, created.error ?? "Workspace creation failed").toBeTruthy();
      projectId = created.workspace!.projectId;
      await page.addInitScript((theme) => {
        const key = "@amble:app-settings";
        localStorage.setItem(
          key,
          JSON.stringify({
            ...JSON.parse(localStorage.getItem(key) ?? "{}"),
            theme,
            experienceMode: "developer",
          }),
        );
      }, scenario.theme);
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(buildHostWorkspaceRoute(getServerId(), created.workspace!.id));
      await waitForWorkspaceTabsVisible(page);
      await page.setViewportSize({ width: scenario.width, height: 900 });
      await openReview(page);
      await expect(history(page)).toContainText("No saved test runs for this workspace.");
      await expect(page.getByTestId("review-test-evidence")).toContainText(
        "No test run captured on this device",
      );
      await expect(history(page).getByRole("button", { name: "Forget", exact: true })).toHaveCount(
        0,
      );
      await expect(page.getByTestId("verification-run-link")).toHaveCount(0);
      const persisted = await journalBytes(page);
      const beforeReconnect = transport.connections();
      await transport.disconnect();
      await expect(history(page)).toContainText(
        "Connect to this computer to review saved test runs.",
      );
      await expect(
        history(page).getByRole("button", { name: "Refresh history", exact: true }),
      ).toBeDisabled();
      expect(await journalBytes(page)).toBe(persisted);
      transport.reconnect();
      await expect
        .poll(transport.connections, { timeout: 30_000 })
        .toBeGreaterThan(beforeReconnect);
      await expect(history(page)).toContainText("No saved test runs for this workspace.", {
        timeout: 30_000,
      });
      expect(await journalBytes(page)).toBe(persisted);
      await page.reload();
      await openReview(page);
      await expect(history(page)).toContainText("No saved test runs for this workspace.");
      await page.screenshot({
        path: info.outputPath(`verification-history-empty-${scenario.theme}-${scenario.width}.png`),
      });
      expect(
        (
          await e2eWorkerClient.listTerminals(repo.path, undefined, {
            workspaceId: created.workspace!.id,
          })
        ).terminals,
      ).toHaveLength(0);
    } finally {
      transport.reconnect();
      try {
        if (!page.isClosed()) await page.close();
      } finally {
        if (projectId) await e2eWorkerClient.removeProject(projectId);
      }
    }
  });
}

// SOURCE RECIPES AWAITING ENROLLED BROWSER PREVIEW AUTHORITY: buildSeededHost
// seeds a directTcp connection, not the real owner record required by the local
// preview bridge. Admit these after ordinary invitation enrollment and the existing
// Metro private gateway are available. No history result is credited by authoring them.
for (const scenario of scenarios) {
  test(`@requires-authorized-preview real test history survives reload, selection, disconnect and Forget at ${scenario.width}`, async ({
    page,
    e2eWorkerClient,
    e2eWorker,
  }, info) => {
    test.setTimeout(180_000);
    info.annotations.push({
      type: "fixture-dependency",
      description:
        "SOURCE RECIPE: directTcp-only E2E registry needs genuine owner/developer invitation enrollment plus the existing Metro /__amble/preview gateway, then New tab > Preview > Start preview > StudioToolbar Tests. No stub or runtime-store bootstrap.",
    });
    const transport = await privateTransport(page);
    const repo = await createTempGitRepo("verification-history-", {
      ambleConfig: { scripts: { preview: { type: "service", command: "node preview.cjs" } } },
      files: [
        {
          path: "package.json",
          content: JSON.stringify({
            private: true,
            scripts: { test: "node --test check.test.cjs" },
          }),
        },
        { path: "check.test.cjs", content: checkSource },
        { path: "preview.cjs", content: previewSource },
        { path: "value.txt", content: "not-ready\n" },
      ],
    });
    e2eWorker.deferCleanup(repo.cleanup);
    let projectId: string | undefined;
    let otherProjectId: string | undefined;
    try {
      const created = await e2eWorkerClient.createWorkspace({
        source: { kind: "directory", path: repo.path },
      });
      expect(created.workspace, created.error ?? "Workspace creation failed").toBeTruthy();
      const workspace = created.workspace!;
      projectId = workspace.projectId;
      const workspaceRoute = buildHostWorkspaceRoute(getServerId(), workspace.id);
      await page.addInitScript((theme) => {
        const key = "@amble:app-settings";
        const saved = JSON.parse(localStorage.getItem(key) ?? "{}");
        localStorage.setItem(key, JSON.stringify({ ...saved, theme, experienceMode: "developer" }));
      }, scenario.theme);
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(workspaceRoute);
      await waitForWorkspaceTabsVisible(page);
      await page.setViewportSize({ width: scenario.width, height: 900 });
      await openReview(page);
      await expect(history(page)).toContainText("No saved test runs for this workspace.");
      await expect(page.getByTestId("review-test-evidence")).toContainText(
        "No test run captured on this device",
      );
      await expect(
        history(page).getByRole("button", { name: "Open conversation", exact: true }),
      ).toHaveCount(0);
      await expect(
        history(page).getByRole("button", { name: "Preview saved artifact", exact: true }),
      ).toHaveCount(0);
      await closeReview(page);

      // Start genuine runs through the existing desktop Tests control, then exercise
      // their saved review surface at the scenario's actual viewport size.
      await page.setViewportSize({ width: 1280, height: 900 });
      await openTestsControl(page);
      const failed = await runDeclaredTests(page, workspace.id, "failed");
      await closeReview(page);
      await writeFile(path.join(repo.path, "value.txt"), "ready\n");
      expect(await e2eWorkerClient.checkoutRefresh(repo.path)).toMatchObject({ success: true });
      const passed = await runDeclaredTests(page, workspace.id, "passed");
      expect(passed.run.runId).not.toBe(failed.run.runId);
      expect(failed.result!.exitCode).not.toBe(0);
      expect(passed.result!.exitCode).toBe(0);
      await page.setViewportSize({ width: scenario.width, height: 900 });
      const evidence = page.getByTestId("review-test-evidence");
      await expect(evidence).toContainText("passed · npm test · exit 0");
      await ensureHistoryOpen(page);
      await runRow(page, failed.run.runId)
        .getByRole("button", { name: "Review this run", exact: true })
        .click();
      await expect(evidence).toContainText("failed · npm test");
      await expect(evidence).toContainText("Content: unknown");
      await expect(page.getByTestId("review-test-content-check")).toHaveCount(0);
      await page.getByTestId("verification-run-latest").click();
      await expect(evidence).toContainText("passed · npm test · exit 0");

      // Reconstruct the product and journal; no test writes browser run state.
      await page.reload();
      await openReview(page);
      await expect(runRow(page, failed.run.runId)).toBeVisible();
      await expect(runRow(page, passed.run.runId)).toBeVisible();
      expect(
        (await savedRuns(page, workspace.id)).find((entry) => entry.run.runId === failed.run.runId)
          ?.result,
      ).toEqual(failed.result);
      await runRow(page, failed.run.runId)
        .getByRole("button", { name: "Review this run", exact: true })
        .click();
      await expect(evidence).toContainText("Content: unknown");
      await page.getByTestId("review-packet-capture").click();
      await expect(page.getByTestId("review-packet-export")).toBeEnabled({ timeout: 30_000 });
      const downloadEvent = page.waitForEvent("download");
      await page.getByTestId("review-packet-export").click();
      const download = await downloadEvent;
      const stream = await download.createReadStream();
      if (!stream) throw new Error("VERIFICATION_HISTORY_REVIEW_DOWNLOAD_UNAVAILABLE");
      const chunks: Buffer[] = [];
      for await (const chunk of stream) chunks.push(Buffer.from(chunk));
      const archive = unzipSync(Buffer.concat(chunks));
      const packet = JSON.parse(strFromU8(archive["review.json"]!));
      expect(packet.testEvidence).toMatchObject({
        result: failed.result,
        freshness: "unknown",
        checkedAt: null,
      });
      expect(packet.screenshots).toEqual([]);

      // A real transport interruption hides saved metadata and preserves its exact bytes.
      const persisted = await journalBytes(page);
      const beforeReconnect = transport.connections();
      await transport.disconnect();
      await expect(history(page)).toContainText(
        "Connect to this computer to review saved test runs.",
      );
      await expect(runRow(page, failed.run.runId)).toHaveCount(0);
      await expect(runRow(page, passed.run.runId)).toHaveCount(0);
      await expect(
        history(page).getByRole("button", { name: "Refresh history", exact: true }),
      ).toBeDisabled();
      expect(await journalBytes(page)).toBe(persisted);
      transport.reconnect();
      await expect
        .poll(transport.connections, { timeout: 30_000 })
        .toBeGreaterThan(beforeReconnect);
      await expect(runRow(page, failed.run.runId)).toBeVisible({ timeout: 30_000 });
      await expect(runRow(page, passed.run.runId)).toBeVisible();
      expect(await journalBytes(page)).toBe(persisted);

      // Explicit Forget is confirmed, metadata-only, scoped and durable. Cancellation preserves it.
      const terminalsBefore = (
        await e2eWorkerClient.listTerminals(repo.path, undefined, { workspaceId: workspace.id })
      ).terminals
        .map((terminal) => terminal.id)
        .sort();
      const cancelled = page.waitForEvent("dialog");
      const cancelClick = runRow(page, failed.run.runId)
        .getByRole("button", { name: "Forget", exact: true })
        .click();
      const cancelDialog = await cancelled;
      expect(cancelDialog.message()).toContain("Forget this saved run?");
      await cancelDialog.dismiss();
      await cancelClick;
      await expect(runRow(page, failed.run.runId)).toBeVisible();
      expect(await journalBytes(page)).toBe(persisted);
      const confirmed = page.waitForEvent("dialog");
      const forgetClick = runRow(page, failed.run.runId)
        .getByRole("button", { name: "Forget", exact: true })
        .click();
      const forgetDialog = await confirmed;
      expect(forgetDialog.message()).toContain("Tests, conversations and files are kept.");
      await forgetDialog.accept();
      await forgetClick;
      await expect(runRow(page, failed.run.runId)).toHaveCount(0);
      await expect(runRow(page, passed.run.runId)).toBeVisible();
      expect(await readFile(path.join(repo.path, "check.test.cjs"), "utf8")).toBe(checkSource);
      expect(await readFile(path.join(repo.path, "value.txt"), "utf8")).toBe("ready\n");
      expect(
        (
          await e2eWorkerClient.listTerminals(repo.path, undefined, { workspaceId: workspace.id })
        ).terminals
          .map((terminal) => terminal.id)
          .sort(),
      ).toEqual(terminalsBefore);
      await page.reload();
      await openReview(page);
      await expect(runRow(page, failed.run.runId)).toHaveCount(0);
      await expect(runRow(page, passed.run.runId)).toBeVisible();
      await expect(
        history(page).getByRole("button", { name: "Open conversation", exact: true }),
      ).toHaveCount(0);
      await expect(page.getByTestId("verification-run-link")).toHaveCount(0);
      await page.screenshot({
        path: info.outputPath(`verification-history-${scenario.theme}-${scenario.width}.png`),
      });
      await closeReview(page);

      // A distinct current project never receives the original scope's saved run.
      const other = await createTempGitRepo("verification-history-other-");
      e2eWorker.deferCleanup(other.cleanup);
      const otherCreated = await e2eWorkerClient.createWorkspace({
        source: { kind: "directory", path: other.path },
      });
      expect(
        otherCreated.workspace,
        otherCreated.error ?? "Other workspace creation failed",
      ).toBeTruthy();
      otherProjectId = otherCreated.workspace!.projectId;
      await page.goto(buildHostWorkspaceRoute(getServerId(), otherCreated.workspace!.id));
      await openReview(page);
      await expect(history(page)).toContainText("No saved test runs for this workspace.");
      await expect(runRow(page, passed.run.runId)).toHaveCount(0);
      await page.goto(workspaceRoute);
      await openReview(page);
      await expect(runRow(page, passed.run.runId)).toBeVisible();
    } finally {
      transport.reconnect();
      try {
        if (!page.isClosed()) await page.close();
      } finally {
        try {
          if (otherProjectId) await e2eWorkerClient.removeProject(otherProjectId);
        } finally {
          if (projectId) await e2eWorkerClient.removeProject(projectId);
        }
      }
    }
  });
}

// Remaining actual-app fixture needs, deliberately not simulated here:
// 0. An owned host invitation enrolled through the normal browser enrollment UI
//    (getOwnerEnrollmentClient().enrollDeveloper/enroll), not saved credential injection.
//    resolveNativeRemotePreview requires readBrowserOwnerRecord; buildSeededHost
//    does not supply one. Metro already composes createBrowserPreviewGateway;
//    its compiled desktop gateway module is a dependency, not a native viewer stub.
// 1. A host-owned paired developer fixture that revokes/restores workspace.read on
//    the same peer/workspace, emits real server_info and exposes an authorization barrier.
//    SeedDaemonClient/E2EWorker currently expose no such grant lifecycle interface.
// 2. A provider-free canonical conversation/artifact fixture through existing host
//    owners, returning real agent/workspace IDs, timeline cursors and resolvable file refs.
//    SeedDaemonClient.createAgent can start a provider and is not used as a substitute.
//    Those owners are required for saved-reference open/missing/revoke/restore cases.
// 3. Installed/native/physical-phone, remote-host and previous-peer acceptance.
//    These local browser widths and transport interruption do not qualify those gates.
