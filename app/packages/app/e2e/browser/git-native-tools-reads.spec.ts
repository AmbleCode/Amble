import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { test, expect } from "../support/fixtures";
import { gotoWorkspace } from "../support/helpers/launcher";
import { allowGithubPanel, installGithubPanel } from "../support/helpers/github-panel";
import { seedWorkspace } from "../support/helpers/seed-client";
import { connectDaemonClient } from "../support/helpers/daemon-client-loader";
test.use({ actionTimeout: 10_000 });
type ReadClient = Pick<
  DaemonClient,
  | "connect"
  | "close"
  | "workspaceGitToolsHistory"
  | "workspaceGitToolsCommitFiles"
  | "workspaceGitToolsCommitFileDiff"
  | "workspaceGitToolsBlame"
  | "workspaceGitToolsCompare"
>;
function panel(page: Page) {
  return page.getByTestId("repository-panel").filter({ visible: true }).last();
}
function history(page: Page) {
  return panel(page).getByTestId("repository-history").filter({ visible: true });
}
async function openRepository(page: Page) {
  await page.keyboard.press("Control+Shift+H");
  await expect(panel(page)).toBeVisible({ timeout: 60_000 });
}
async function section(page: Page, name: "history" | "gitTools") {
  const destination = page
    .getByTestId(`repository-section-${name}`)
    .filter({ visible: true })
    .last();
  const picker = panel(page).getByTestId("repository-section-trigger").filter({ visible: true });
  await destination.or(picker).first().click();
  await destination.click();
}
async function fileMenu(scope: Locator, pathname: string, action: string) {
  await scope.getByRole("button", { name: `More \u00b7 ${pathname}`, exact: true }).click();
  await scope.page().getByText(action, { exact: true }).filter({ visible: true }).click();
}
let githubPanel: Awaited<ReturnType<typeof installGithubPanel>>;
test.beforeEach(async () => {
  githubPanel = await installGithubPanel();
});
test.afterEach(async () => {
  await githubPanel.dispose();
});

test("Native read workflows preserve repository bytes and selected historical work", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const workspace = await seedWorkspace({
    repoPrefix: "native-git-reads-",
    repo: {
      files: [
        {
          path: "history-original.txt",
          content: "historical first\nhistorical second\nhistorical third\n",
        },
        { path: "index.txt", content: "Index before\n" },
        { path: "notes.txt", content: "Note before\n" },
      ],
    },
  });
  const git = (args: string[]) =>
    execFileSync("git", args, { cwd: workspace.repoPath, encoding: "utf8" });
  let readClient: ReadClient | null = null;
  async function repositoryBytes() {
    const paths = git(["ls-files", "-z"]).split("\0").filter(Boolean).sort();
    const index = paths.map((name) => [
      name,
      createHash("sha256")
        .update(execFileSync("git", ["show", `:${name}`], { cwd: workspace.repoPath }))
        .digest("hex"),
    ]);
    const worktree = await Promise.all(
      paths.map(async (name) => [
        name,
        createHash("sha256")
          .update(await readFile(path.join(workspace.repoPath, name)))
          .digest("hex"),
      ]),
    );
    return {
      head: git(["rev-parse", "HEAD"]).trim(),
      index,
      worktree,
      staged: git(["diff", "--cached", "--binary"]),
      working: git(["diff", "--binary"]),
    };
  }
  try {
    git(["config", "core.autocrlf", "false"]);
    git(["mv", "history-original.txt", "history-renamed.txt"]);
    git(["commit", "-m", "Rename historical file"]);
    for (let index = 0; index < 55; index += 1)
      git(["commit", "--allow-empty", "-m", `Retained history page ${index}`]);
    git(["checkout", "-b", "feature/read"]);
    await writeFile(path.join(workspace.repoPath, "compare.txt"), "Read-only feature comparison\n");
    git(["add", "--", "compare.txt"]);
    git(["commit", "-m", "Read comparison feature"]);
    git(["checkout", "main"]);
    git(["checkout", "-b", "feature/merged"]);
    await writeFile(
      path.join(workspace.repoPath, "merge-marker.txt"),
      "Actual merge parent metadata\n",
    );
    git(["add", "--", "merge-marker.txt"]);
    git(["commit", "-m", "Prepare merge parent"]);
    git(["checkout", "main"]);
    git(["merge", "--no-ff", "feature/merged", "-m", "Actual two-parent merge"]);
    await writeFile(
      path.join(workspace.repoPath, "index.txt"),
      "Preserve unrelated staged bytes\n",
    );
    git(["add", "--", "index.txt"]);
    await writeFile(
      path.join(workspace.repoPath, "notes.txt"),
      "Preserve unrelated working bytes\n",
    );
    await writeFile(
      path.join(workspace.repoPath, "history-renamed.txt"),
      "historical first\nhistorical second\nUncommitted third\n",
    );
    await workspace.client.checkoutRefresh(workspace.repoPath);
    readClient = await connectDaemonClient<ReadClient>({ clientIdPrefix: "native-read-proof" });
    const first = await readClient.workspaceGitToolsHistory(workspace.workspaceId, { limit: 50 });
    expect(first.nextCursor).toBeTruthy();
    const second = await readClient.workspaceGitToolsHistory(workspace.workspaceId, {
      limit: 50,
      cursor: first.nextCursor,
    });
    const root = second.entries.find((entry) => entry.parents.length === 0);
    expect(root, "root must be beyond the first native page and legacy bounded log").toBeTruthy();
    const merge = first.entries.find((entry) => entry.parents.length === 2);
    expect(merge).toBeTruthy();
    const rootDetails = await readClient.workspaceGitToolsCommitFiles(workspace.workspaceId, {
      oid: root!.oid,
    });
    expect(rootDetails).toMatchObject({ parentOid: null, parentIndex: null, comparison: "root" });
    const rootDiff = await readClient.workspaceGitToolsCommitFileDiff(workspace.workspaceId, {
      oid: root!.oid,
      path: "history-original.txt",
    });
    expect(rootDiff.file?.path).toBe("history-original.txt");
    const before = await repositoryBytes();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(() => {
      const key = "@paseo:app-settings";
      localStorage.setItem(
        key,
        JSON.stringify({
          ...JSON.parse(localStorage.getItem(key) ?? "{}"),
          theme: "dark",
          experienceMode: "developer",
        }),
      );
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await gotoWorkspace(page, workspace.workspaceId);
    await allowGithubPanel(page);
    await openRepository(page);
    await section(page, "gitTools");
    const tools = page.getByTestId("git-tools-panel").filter({ visible: true }).last();
    await expect(tools).toBeVisible({ timeout: 60_000 });
    await tools.getByTestId("git-tools-summary").fill("Retain manual draft through native reads");
    await section(page, "history");
    await expect(history(page).getByTestId(`commit-row-${merge!.oid}`)).toBeVisible({
      timeout: 60_000,
    });
    const search = history(page).getByRole("textbox", { name: "Search history", exact: true });
    await search.fill(root!.subject);
    await expect(history(page).getByTestId(`commit-row-${root!.oid}`)).toHaveCount(0);
    await history(page).getByRole("button", { name: "Load more", exact: true }).click();
    await history(page).getByTestId(`commit-row-${root!.oid}`).click();
    await expect(
      history(page).getByText("Compared with an empty tree", { exact: true }),
    ).toBeVisible();
    await history(page).getByTestId("git-commit-file-history-original.txt").click();
    await expect(history(page).getByTestId("git-diff-canvas-root")).toBeVisible();
    await search.fill("");
    await history(page).getByTestId(`commit-row-${merge!.oid}`).click();
    await expect(
      history(page).getByText("Compared with parent 1 (first parent)", { exact: true }),
    ).toBeVisible();
    await history(page)
      .getByRole("button", { name: /^Compare with parent/ })
      .click();
    await page
      .getByText(`2 \u00b7 ${merge!.parents[1].slice(0, 7)}`, { exact: true })
      .filter({ visible: true })
      .click();
    await expect(history(page).getByText("Compared with parent 2", { exact: true })).toBeVisible();
    await history(page).getByTestId(`commit-row-${root!.oid}`).click();
    await history(page).getByTestId("git-commit-file-history-original.txt").click();
    await fileMenu(history(page), "history-original.txt", "Blame at this commit");
    const historicalBlame = await readClient.workspaceGitToolsBlame(workspace.workspaceId, {
      path: "history-original.txt",
      ref: root!.oid,
      startLine: 1,
      count: 100,
    });
    const line = historicalBlame.lines[0];
    await panel(page)
      .getByRole("button", {
        name: `${line.line} \u00b7 ${line.oid.slice(0, 7)} \u00b7 ${line.authorName}`,
        exact: true,
      })
      .click();
    await panel(page).getByRole("button", { name: "Back to blame", exact: true }).click();
    await expect(panel(page).getByTestId("git-blame")).toBeVisible();
    await panel(page).getByRole("button", { name: "Back to commit", exact: true }).click();
    await expect(history(page).getByTestId("git-diff-canvas-root")).toBeVisible();
    await section(page, "gitTools");
    await fileMenu(tools, "history-renamed.txt", "History of this file");
    await expect(
      history(page).getByRole("switch", { name: "Follow renames", exact: true }),
    ).not.toBeChecked();
    await history(page).getByRole("switch", { name: "Follow renames", exact: true }).click();
    const followed = await readClient.workspaceGitToolsHistory(workspace.workspaceId, {
      path: "history-renamed.txt",
      followRenames: true,
      limit: 50,
    });
    expect(followed.entries.some((entry) => entry.oid === root!.oid)).toBe(true);
    await expect(history(page).getByTestId(`commit-row-${root!.oid}`)).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await openRepository(page);
    await expect(history(page).getByTestId("git-commit-file-history-original.txt")).toBeVisible({
      timeout: 10_000,
    });
    await expect(
      history(page).getByText("Compared with an empty tree", { exact: true }),
    ).toBeVisible();
    await section(page, "gitTools");
    await expect(tools.getByTestId("git-tools-summary")).toHaveValue(
      "Retain manual draft through native reads",
    );
    await tools.getByTestId("git-tools-view-tab-branches").click();
    await tools.getByTestId("git-tools-branch-actions-feature/read").click();
    await page
      .getByText("Compare with current branch…", { exact: true })
      .filter({ visible: true })
      .click();
    const comparison = await readClient.workspaceGitToolsCompare(workspace.workspaceId, {
      base: "main",
      head: "feature/read",
      limit: 50,
    });
    await expect(
      tools.getByText(
        `Changes on feature/read since the merge base ${comparison.mergeBaseOid.slice(0, 7)}`,
        { exact: true },
      ),
    ).toBeVisible();
    await tools.getByTestId("git-compare-file-compare.txt").click();
    await expect(tools.getByTestId("git-diff-canvas-root")).toBeVisible();
    await tools.getByRole("button", { name: "\u2039 Branches", exact: true }).click();
    await tools.getByTestId("git-tools-view-tab-changes").click();
    await expect(tools.getByTestId("git-tools-summary")).toHaveValue(
      "Retain manual draft through native reads",
    );
    expect(await repositoryBytes()).toEqual(before);
    await test.info().attach("actual-host-read-identities", {
      body: JSON.stringify({
        firstResolvedRef: first.resolvedRef,
        cursor: first.nextCursor,
        root,
        merge,
        rootDetails,
        comparison,
        before,
      }),
      contentType: "application/json",
    });
    await tools.screenshot({ path: test.info().outputPath("native-reads-preserved.png") });
  } catch (error) {
    await page
      .screenshot({
        path: test.info().outputPath("native-reads-before-cleanup-failure.png"),
        fullPage: true,
      })
      .catch(() => {});
    throw error;
  } finally {
    await readClient?.close().catch(() => {});
    await workspace.cleanup();
  }
});
