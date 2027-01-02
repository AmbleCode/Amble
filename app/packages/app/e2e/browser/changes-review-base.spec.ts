// Actual app + isolated source host acceptance. Source authored; execution requires admission.
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Page } from "@playwright/test";
import type { Locator } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { createTempGitRepo } from "../support/helpers/workspace";
import { getServerId } from "../support/helpers/server-id";
import { getE2EDaemonPort } from "../support/helpers/daemon-port";
import {
  ensureExplorerSidebar,
  openChangesPanel,
  openChangesTreePanel,
  waitForWorkspaceTabsVisible,
} from "../support/helpers/workspace-tabs";
import { buildHostWorkspaceRoute } from "../../src/utils/host-routes";

test.use({
  e2eDaemonEnvironment: {
    NODE_OPTIONS: [process.env.NODE_OPTIONS, "--conditions=source"].filter(Boolean).join(" "),
  },
});

async function isolate(page: Page) {
  const daemon = getE2EDaemonPort(),
    metro = process.env.E2E_METRO_PORT;
  if (!metro || metro === "6767" || metro === "6777" || !/^\d+$/u.test(metro))
    throw new Error("REVIEW_BASE_REQUIRES_ISOLATED_PREVIEW");
  const allowed = (url: URL) =>
    ["127.0.0.1", "localhost"].includes(url.hostname) && [daemon, metro].includes(url.port);
  await page.route(
    (url) => !allowed(url) || url.protocol !== "http:",
    (route) => route.abort(),
  );
  await page.routeWebSocket(
    (url) => !allowed(url) || url.protocol !== "ws:",
    (socket) => socket.close(),
  );
  // Allowed sockets use the real host transport with no rewritten or synthetic frames.
}

function diffFontSize(panel: Locator): Promise<number> {
  return panel
    .getByTestId("git-diff-canvas")
    .evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
}

for (const theme of ["light", "dark"] as const) {
  test(`Changes retains base-scoped feedback and recovers a missing base in ${theme}`, async ({
    page,
    context,
    e2eWorkerClient,
    e2eWorker,
  }, info) => {
    // Each theme reloads four times and takes 44-50 s on CI, too close to the 60 s default.
    test.setTimeout(150_000);
    await isolate(page);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const file = "reviewed.ts";
    const repo = await createTempGitRepo("review-base-", {
      files: [{ path: file, content: "export const value = 0;\n" }],
    });
    e2eWorker.deferCleanup(repo.cleanup);
    const git = (args: string[]) =>
      execFileSync("git", args, {
        cwd: repo.path,
        encoding: "utf8",
        env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
      });
    let projectId: string | undefined;
    try {
      git(["config", "core.autocrlf", "false"]);
      git(["checkout", "-b", "feature/review"]);
      await writeFile(path.join(repo.path, file), "export const value = 1;\n");
      git(["add", "--", file]);
      git(["commit", "-m", "First comparison commit"]);
      git(["branch", "checkpoint"]);
      const checkpoint = git(["rev-parse", "refs/heads/checkpoint"]).trim();
      await writeFile(path.join(repo.path, file), "export const value = 2;\n");
      git(["add", "--", file]);
      git(["commit", "-m", "Second comparison commit"]);
      await writeFile(path.join(repo.path, "README.md"), "Keep dirty work untouched\n");
      const created = await e2eWorkerClient.createWorkspace({
        source: { kind: "directory", path: repo.path },
      });
      expect(created.workspace, created.error ?? "Workspace creation failed").toBeTruthy();
      projectId = created.workspace!.projectId;
      const identity = async () => ({
        head: git(["rev-parse", "HEAD"]),
        branch: git(["symbolic-ref", "HEAD"]),
        index: await readFile(path.join(repo.path, ".git", "index")),
        config: await readFile(path.join(repo.path, ".git", "config")),
        working: git(["diff", "--binary"]),
        staged: git(["diff", "--cached", "--binary"]),
        source: await readFile(path.join(repo.path, file), "utf8"),
        dirtyFile: await readFile(path.join(repo.path, "README.md"), "utf8"),
      });
      const before = await identity();
      await page.setViewportSize({ width: 1180, height: 900 });
      // Set presentation through the product, without injecting settings or review state.
      await page.goto("/settings/appearance");
      const themeName = theme === "light" ? "Light" : "Dark";
      const themeTile = page.getByRole("radio", { name: themeName, exact: true });
      await themeTile.click();
      await expect(themeTile).toHaveAttribute("aria-checked", "true");
      await page.goto(buildHostWorkspaceRoute(getServerId(), created.workspace!.id));
      await waitForWorkspaceTabsVisible(page);
      await openChangesPanel(page);
      const panel = page.getByTestId("working-diff-panel").filter({ visible: true }).first();
      // The comparison controls live in the Changes tree; the diff and its review live in the pane.
      const tree = page.getByTestId("changes-tree-panel").filter({ visible: true });
      const baseTrigger = tree.getByTestId("review-base-trigger");
      const choose = async (ref: string) => {
        await baseTrigger.click();
        await page.getByTestId(`review-base-option-${ref}`).click();
      };
      const comparison = tree.getByTestId("changes-diff-status-trigger");
      // The view choice is not saved: every load starts on All changes.
      const selectCommitted = async () => {
        await expect(comparison).toContainText("All changes");
        await comparison.click();
        await page.getByTestId("changes-diff-mode-committed").click();
        await expect(comparison).toContainText("Committed");
      };
      const reopenCommitted = async () => {
        await page.reload();
        await waitForWorkspaceTabsVisible(page);
        await openChangesTreePanel(page);
        // Restore the existing open pane even when the unavailable comparison has no file entry.
        await expect(panel).toBeVisible({ timeout: 30_000 });
        await selectCommitted();
      };
      // The base chooser belongs to the Committed view, so the default view offers none.
      // Choosing a base leaves the chosen view alone.
      await expect(comparison).toContainText("All changes");
      await expect(baseTrigger).toHaveCount(0);
      await selectCommitted();
      await choose("refs/heads/main");
      await expect(comparison).toContainText("Committed");
      const body = panel.getByTestId("diff-file-0-body");
      // The diff is painted on a canvas, so read the base side's removed line through Copy line.
      const readClipboard = () => page.evaluate(() => navigator.clipboard.readText());
      const expectBaseLine = async (contents: string) => {
        await expect(async () => {
          await page.keyboard.press("Escape");
          await page.evaluate(() => navigator.clipboard.writeText(""));
          const bounds = await body.boundingBox();
          if (!bounds) throw new Error("Comparison diff did not settle");
          const fontSize = await diffFontSize(panel);
          // Rows are the hunk header, the removed line, then the added line.
          await page.mouse.click(bounds.x + 120, bounds.y + Math.round(fontSize * 1.5) * 1.5, {
            button: "right",
          });
          const copyLine = page.getByRole("menuitem", { name: "Copy line", exact: true });
          await expect(copyLine).toBeEnabled({ timeout: 1000 });
          await copyLine.click();
          await expect.poll(readClipboard, { timeout: 1000 }).toBe(contents);
        }).toPass({ timeout: 30_000 });
      };
      await expectBaseLine("export const value = 0;");
      const addComment = async (comment: string) => {
        const bounds = await body.boundingBox();
        if (!bounds) throw new Error("Comparison diff did not settle");
        const fontSize = await diffFontSize(panel);
        await page.mouse.move(bounds.x + 20, bounds.y + Math.round(fontSize * 1.5) * 2.5);
        await page.getByRole("button", { name: "Add review comment", exact: true }).click();
        // The same accessible controls serve the wide inline editor and compact sheet.
        await page.getByRole("textbox", { name: "Review comment", exact: true }).fill(comment);
        await page.getByRole("button", { name: "Save review comment", exact: true }).click();
        await expect(panel.getByText(comment, { exact: true })).toBeVisible();
      };
      const feedback = (count: number) =>
        panel.getByRole("button", {
          name: `Send feedback (${count})`,
          exact: true,
        });
      const expectFeedback = async (count: number) => {
        await expect(feedback(count)).toBeVisible();
        await expect(feedback(count)).toBeDisabled();
      };
      await addComment("Retain this review for main");
      // This count comes from the real attachment projection. No agent is created or sent a turn.
      await expectFeedback(1);
      await choose("refs/heads/checkpoint");
      await expectBaseLine("export const value = 1;");
      await expect(panel.getByText("Retain this review for main", { exact: true })).toHaveCount(0);
      await addComment("Retain this review for checkpoint");
      await expectFeedback(1);
      await choose("refs/heads/main");
      await expect(panel.getByText("Retain this review for main", { exact: true })).toBeVisible();
      await expect(
        panel.getByText("Retain this review for checkpoint", { exact: true }),
      ).toHaveCount(0);
      await expectFeedback(1);
      await reopenCommitted();
      await expect(baseTrigger).toHaveAccessibleName("Comparison base: refs/heads/main");
      await expect(panel.getByText("Retain this review for main", { exact: true })).toBeVisible();
      await expectFeedback(1);
      await page.screenshot({ path: info.outputPath(`review-base-${theme}-desktop.png`) });
      // Both adaptive presentations use the same selection and draft owners.
      await page.setViewportSize({ width: 390, height: 844 });
      // The compact layout starts with its Explorer closed. Until it has replaced the desktop one,
      // the toggle still reports the desktop Explorer as open.
      await expect(
        page.getByTestId("workspace-explorer-sidebar").filter({ visible: true }),
      ).toHaveCount(0);
      const explorer = await ensureExplorerSidebar(page);
      await openChangesTreePanel(page);
      await expect(baseTrigger).toBeVisible();
      await choose("refs/heads/checkpoint");
      await expect(baseTrigger).toHaveAccessibleName("Comparison base: refs/heads/checkpoint");
      await explorer.getByTestId("workspace-explorer-toggle").click();
      await expect(
        panel.getByText("Retain this review for checkpoint", { exact: true }),
      ).toBeVisible();
      await expectFeedback(1);
      await page.screenshot({ path: info.outputPath(`review-base-${theme}-compact.png`) });
      // Removing only the disposable fixture ref exercises real host rejection after reload.
      git(["branch", "-D", "checkpoint"]);
      await page.setViewportSize({ width: 1180, height: 900 });
      await reopenCommitted();
      await expect(baseTrigger).toHaveAccessibleName("Comparison base: refs/heads/checkpoint");
      await expect(panel.getByText(/The comparison branch is unavailable\./u)).toBeVisible();
      await expect(body).toHaveCount(0);
      await expectFeedback(0);
      await page.screenshot({ path: info.outputPath(`review-base-${theme}-missing.png`) });
      await choose("workspace-base");
      await expect(baseTrigger).toHaveAccessibleName("Comparison base: main");
      await expectBaseLine("export const value = 0;");
      await expect(panel.getByText(/The comparison branch is unavailable\./u)).toHaveCount(0);
      // Restoring the fixture ref and explicitly choosing it recovers its own saved feedback.
      git(["branch", "checkpoint", checkpoint]);
      await reopenCommitted();
      await choose("refs/heads/checkpoint");
      await expectBaseLine("export const value = 1;");
      await expect(
        panel.getByText("Retain this review for checkpoint", { exact: true }),
      ).toBeVisible();
      await expect(panel.getByText("Retain this review for main", { exact: true })).toHaveCount(0);
      await expectFeedback(1);
      expect(await identity()).toEqual(before);
    } finally {
      try {
        if (!page.isClosed()) await page.close();
      } finally {
        if (projectId) await e2eWorkerClient.removeProject(projectId);
      }
    }
  });
}
