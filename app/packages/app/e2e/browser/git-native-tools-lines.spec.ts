import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Locator, Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { gotoWorkspace } from "../support/helpers/launcher";
import {
  allowGithubPanel,
  installGithubPanel,
  selectRepositorySection,
} from "../support/helpers/github-panel";
import { seedWorkspace } from "../support/helpers/seed-client";
test.use({ actionTimeout: 10_000 });

const filename = "lines.txt";
const original = "start\nfirst old\ngap a\ngap b\nsecond old\nend\n";
const working = original.replace("first old", "first new").replace("second old", "second new");
const partialIndex = original.replace("first old", "first new");

async function openTools(page: Page) {
  await page.keyboard.press("Control+Shift+H");
  const repository = page.getByTestId("repository-panel").filter({ visible: true }).last();
  await expect(repository).toBeVisible();
  // File work lives in the Changes section; Git Tools keeps branches, stashes and the rest.
  await selectRepositorySection(page, "changes");
  const tools = page.getByTestId("git-tools-panel").filter({ visible: true }).last();
  await expect(tools).toBeVisible({ timeout: 60_000 });
  return tools;
}

async function selectHostLine(tools: Locator, kind: "Added" | "Deleted", line: number) {
  const control = tools.getByRole("switch", { name: `Select ${kind} line ${line}`, exact: true });
  await expect(control).toBeVisible();
  await expect(control).toBeEnabled();
  // The DOM attribute is emitted from actual host metadata. Never hash a fixture
  // line or manufacture an operation ID from its displayed coordinate.
  const testId = await control.getAttribute("data-testid");
  const id = testId?.match(/^git-tools-line-([a-f0-9]{64})$/u)?.[1];
  expect(id, "the line control must carry its opaque host-issued ID").toBeTruthy();
  await expect(control).toHaveAttribute("aria-checked", "false");
  await control.click();
  await expect(control).toHaveAttribute("aria-checked", "true");
  return id!;
}

async function selectPair(tools: Locator, line: number) {
  return [await selectHostLine(tools, "Deleted", line), await selectHostLine(tools, "Added", line)];
}

let githubPanel: Awaited<ReturnType<typeof installGithubPanel>>;
test.beforeEach(async () => {
  githubPanel = await installGithubPanel();
});
test.afterEach(async () => {
  await githubPanel.dispose();
});

test("Native host line actions preserve other index work and review working discard", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const workspace = await seedWorkspace({ repoPrefix: "native-git-lines-" });
  const git = (args: string[]) =>
    execFileSync("git", args, { cwd: workspace.repoPath, encoding: "utf8" });
  const file = path.join(workspace.repoPath, filename);
  const otherFile = path.join(workspace.repoPath, "other-index.txt");
  const noteFile = path.join(workspace.repoPath, "notes.txt");
  const stagedNames = () =>
    git(["diff", "--cached", "--name-only"]).trim().split("\n").filter(Boolean).sort();
  try {
    git(["config", "core.autocrlf", "false"]);
    await writeFile(file, original);
    await writeFile(otherFile, "Other before\n");
    await writeFile(noteFile, "Note before\n");
    git(["add", "--", filename, "other-index.txt", "notes.txt"]);
    git(["commit", "-m", "Prepare native line fixture"]);
    await writeFile(file, working);
    await writeFile(otherFile, "Keep this other staged work\n");
    await writeFile(noteFile, "Keep this unrelated working note\n");
    git(["add", "--", "other-index.txt"]);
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
    const tools = await openTools(page);
    await expect(tools.getByTestId(`git-tools-file-working-${filename}`)).toBeVisible();
    await tools.getByTestId("git-tools-summary").fill("Preserve this staged commit draft");
    await tools.getByTestId(`git-tools-file-working-${filename}`).click();
    await tools.getByTestId("git-tools-select-lines").click();
    const workingIds = await selectPair(tools, 2);
    await tools.getByTestId("git-tools-stage-lines").click();
    await expect.poll(() => git(["show", `:${filename}`])).toBe(partialIndex);
    expect(await readFile(file, "utf8")).toBe(working);
    expect(stagedNames()).toEqual([filename, "other-index.txt"]);
    expect(git(["show", ":other-index.txt"])).toBe("Keep this other staged work\n");

    await tools.getByTestId("git-tools-staged").click();
    await expect(tools.getByTestId("git-tools-stage-lines")).toHaveText("Unstage selected lines");
    const stagedIds = await selectPair(tools, 2);
    await tools.getByTestId("git-tools-stage-lines").click();
    await expect.poll(() => git(["show", `:${filename}`])).toBe(original);
    expect(await readFile(file, "utf8")).toBe(working);
    expect(stagedNames()).toEqual(["other-index.txt"]);

    await page.setViewportSize({ width: 390, height: 844 });
    await openTools(page);
    await expect(tools.getByTestId("git-tools-summary")).toHaveValue(
      "Preserve this staged commit draft",
    );
    await expect(tools.getByTestId("git-tools-diff")).toBeVisible({ timeout: 10_000 });
    await expect(tools.getByTestId("git-tools-working")).toBeVisible({ timeout: 10_000 });
    await tools.getByTestId("git-tools-working").click();
    const selectLines = tools.getByTestId("git-tools-select-lines");
    if ((await selectLines.textContent())?.trim() === "Select lines") await selectLines.click();
    await expect(tools.getByTestId("git-tools-stage-lines")).toHaveText("Stage selected lines");
    await selectPair(tools, 2);
    await tools.getByTestId("git-tools-stage-lines").click();
    await expect.poll(() => git(["show", `:${filename}`])).toBe(partialIndex);
    const discardIds = await selectPair(tools, 5);
    await tools.getByTestId("git-tools-discard-lines").click();
    const review = page.getByTestId("git-tools-confirm-sheet").filter({ visible: true });
    await expect(review).toBeVisible({ timeout: 60_000 });
    expect(await readFile(file, "utf8")).toBe(working);
    expect(git(["show", `:${filename}`])).toBe(partialIndex);
    await page.getByTestId("git-tools-confirm-submit").click();
    await expect.poll(async () => readFile(file, "utf8")).toBe(partialIndex);
    expect(git(["show", `:${filename}`])).toBe(partialIndex);
    // The file changes before the app has finished the discard. The sheet closes once it has, so
    // editing the file or pressing Refresh earlier races the operation still running.
    await expect(review).toHaveCount(0, { timeout: 60_000 });

    const laterWorking = partialIndex.replace("second old", "second later edit");
    await writeFile(file, laterWorking);
    await page.getByTestId("repository-refresh").filter({ visible: true }).last().click();
    await expect(tools.getByText("+second later edit", { exact: true })).toBeVisible();
    await tools.getByTestId("git-tools-discard-file").click();
    await expect(review).toBeVisible();
    expect(await readFile(file, "utf8")).toBe(laterWorking);
    await page.getByTestId("git-tools-confirm-submit").click();
    await expect.poll(async () => readFile(file, "utf8")).toBe(partialIndex);
    expect(git(["show", `:${filename}`])).toBe(partialIndex);
    expect(git(["show", ":other-index.txt"])).toBe("Keep this other staged work\n");
    expect(await readFile(noteFile, "utf8")).toBe("Keep this unrelated working note\n");
    expect(stagedNames()).toEqual([filename, "other-index.txt"]);
    expect(git(["diff", "--name-only"]).trim()).toBe("notes.txt");
    await expect(
      tools.getByText("No changes on this side of the file.", { exact: true }),
    ).toBeVisible();
    await expect(tools.getByTestId("git-tools-discard-file")).toBeDisabled();
    await expect(tools.getByTestId("git-tools-summary")).toHaveValue(
      "Preserve this staged commit draft",
    );
    await test.info().attach("actual-host-line-identifiers", {
      body: JSON.stringify({ workingIds, stagedIds, discardIds }),
      contentType: "application/json",
    });
    await tools.screenshot({ path: test.info().outputPath("native-lines-index-preserved.png") });
  } catch (error) {
    // Capture the live repository state before cleanup removes its project.
    await page
      .screenshot({
        path: test.info().outputPath("native-lines-before-cleanup-failure.png"),
        fullPage: true,
      })
      .catch(() => {});
    throw error;
  } finally {
    await workspace.cleanup();
  }
});
