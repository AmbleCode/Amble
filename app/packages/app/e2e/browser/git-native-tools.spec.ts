import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { gotoWorkspace } from "../support/helpers/launcher";
import { allowGithubPanel, installGithubPanel } from "../support/helpers/github-panel";
import { seedWorkspace } from "../support/helpers/seed-client";

function panel(page: Page) {
  return page.getByTestId("repository-panel").filter({ visible: true }).last();
}

async function openRepository(page: Page) {
  await page.keyboard.press("Control+Shift+H");
  await expect(panel(page)).toBeVisible();
}

async function selectSection(page: Page, section: "gitTools" | "history") {
  const destination = page
    .getByTestId(`repository-section-${section}`)
    .filter({ visible: true })
    .last();
  const picker = panel(page).getByTestId("repository-section-trigger").filter({ visible: true });
  await destination.or(picker).first().click();
  await destination.click();
}

let githubPanel: Awaited<ReturnType<typeof installGithubPanel>>;
test.beforeEach(async () => {
  githubPanel = await installGithubPanel();
});
test.afterEach(async () => {
  await githubPanel.dispose();
});

test("Native Git commits only selected files and preserves drafts across History and compact navigation", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const workspace = await seedWorkspace({ repoPrefix: "native-git-staged-" });
  const git = (args: string[]) =>
    execFileSync("git", args, { cwd: workspace.repoPath, encoding: "utf8" });
  try {
    git(["config", "core.autocrlf", "false"]);
    await writeFile(path.join(workspace.repoPath, "app.txt"), "App before\n");
    await writeFile(path.join(workspace.repoPath, "draft.txt"), "Draft before\n");
    git(["add", "--", "app.txt", "draft.txt"]);
    git(["commit", "-m", "Prepare staged commit fixture"]);
    await writeFile(path.join(workspace.repoPath, "app.txt"), "App after\n");
    await writeFile(path.join(workspace.repoPath, "draft.txt"), "Preserve this uncommitted work\n");
    await workspace.client.checkoutRefresh(workspace.repoPath);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(() => {
      const key = "@paseo:app-settings";
      const settings = JSON.parse(localStorage.getItem(key) ?? "{}");
      localStorage.setItem(
        key,
        JSON.stringify({ ...settings, theme: "dark", experienceMode: "developer" }),
      );
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await gotoWorkspace(page, workspace.workspaceId);
    await allowGithubPanel(page);
    await openRepository(page);
    await selectSection(page, "gitTools");
    const tools = page.getByTestId("git-tools-panel").filter({ visible: true }).last();
    // Metro compiles this lazy destination separately on its first request.
    await expect(tools).toBeVisible({ timeout: 60_000 });
    await expect(tools.getByTestId("git-tools-file-working-app.txt")).toBeVisible();
    await tools.getByTestId("git-tools-file-working-app.txt").click();
    await tools.getByTestId("git-tools-stage-toggle-working-app.txt").click();
    await expect.poll(() => git(["diff", "--cached", "--name-only"]).trim()).toBe("app.txt");
    await tools.getByTestId("git-tools-summary").fill("Commit the selected app change");
    await tools.getByRole("button", { name: "Add description", exact: true }).click();
    await tools.getByTestId("git-tools-body").fill("Keep the other file as an uncommitted draft.");
    await selectSection(page, "history");
    await selectSection(page, "gitTools");
    await expect(tools.getByTestId("git-tools-summary")).toHaveValue(
      "Commit the selected app change",
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await openRepository(page);
    await expect(tools.getByTestId("git-tools-summary")).toHaveValue(
      "Commit the selected app change",
    );
    await expect(tools.getByTestId("git-tools-refresh").locator("svg")).toBeVisible();
    await test.info().attach("native-git-compact-controls", {
      body: JSON.stringify({
        refresh: await tools.getByTestId("git-tools-refresh").boundingBox(),
        commit: await tools.getByTestId("git-tools-commit").boundingBox(),
      }),
      contentType: "application/json",
    });
    await tools.getByTestId("git-tools-commit").scrollIntoViewIfNeeded();
    await tools.screenshot({ path: test.info().outputPath("native-git-staged-compact.png") });
    await tools.getByTestId("git-tools-commit").click();
    await expect
      .poll(() => git(["log", "-1", "--format=%s"]).trim())
      .toBe("Commit the selected app change");
    expect(git(["show", "HEAD:app.txt"])).toBe("App after\n");
    expect(git(["show", "HEAD:draft.txt"])).toBe("Draft before\n");
    expect(await readFile(path.join(workspace.repoPath, "draft.txt"), "utf8")).toBe(
      "Preserve this uncommitted work\n",
    );
    expect(git(["diff", "--cached", "--name-only"]).trim()).toBe("");
    expect(git(["diff", "--name-only"]).trim()).toBe("draft.txt");
    await expect(tools.getByTestId("git-tools-summary")).toHaveValue("");
  } catch (error) {
    await page.screenshot({ path: test.info().outputPath("before-project-cleanup.png") });
    throw error;
  } finally {
    await workspace.cleanup();
  }
});
