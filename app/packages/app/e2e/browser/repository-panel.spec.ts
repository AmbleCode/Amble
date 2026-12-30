import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { type Page } from "@playwright/test";
import { test, expect as baseExpect } from "../support/fixtures";
import { gotoWorkspace } from "../support/helpers/launcher";
import { allowGithubPanel, installGithubPanel } from "../support/helpers/github-panel";
import { seedWorkspace } from "../support/helpers/seed-client";
import { ensureExplorerSidebar, explorerSidebar } from "../support/helpers/workspace-tabs";

// The worktree, Changes and Git tools lists are read through the host's repository authority
// checks, which run about 300 Git commands for a two-worktree list (10 to 14 s on a Windows
// laptop). Give each assertion in this file the time that read needs.
const expect = baseExpect.configure({ timeout: 45_000 });

// On a phone the Explorer covers the main pane, which stays mounted beneath it. A GitHub tab moved
// to the main pane is then a second panel behind the one the person is using.
let panelInMainPane = false;
function repositoryPanel(page: Page) {
  const scope =
    (page.viewportSize()?.width ?? Infinity) < 600 && !panelInMainPane
      ? explorerSidebar(page)
      : page;
  return scope.getByTestId("repository-panel").filter({ visible: true });
}
/** The Explorer starts without a GitHub tab. Its tab menu adds one, which the workspace keeps. */
async function openRepository(page: Page) {
  const explorer = await ensureExplorerSidebar(page);
  await expect(explorer.getByTestId("workspace-tab-files")).toBeVisible();
  await expect(explorer.getByTestId("workspace-tab-changes_tree")).toBeVisible();
  const tab = explorer.getByTestId("workspace-tab-repository");
  if ((await tab.count()) === 0) {
    const rail = explorer.getByTestId("explorer-sidebar-tab-rail");
    const box = (await rail.boundingBox())!;
    // Blank rail space, outside each tab's own menu.
    await rail.click({ button: "right", position: { x: box.width / 2, y: box.height - 2 } });
    await page.getByRole("menuitem", { name: "GitHub", exact: true }).click();
  }
  await tab.click();
  await expect(repositoryPanel(page)).toBeVisible();
}
async function selectSection(page: Page, section: string) {
  const button = page.getByTestId(`repository-section-${section}`).filter({ visible: true }).last();
  const panel = repositoryPanel(page);
  await expect(panel).toBeVisible();
  // Resize can replace the picker with tabs between observation and click.
  // Resolve either live control at action time, then select the destination
  // (a second click on an already selected tab is idempotent).
  const picker = panel.getByTestId("repository-section-trigger").filter({ visible: true });
  if (!(await button.isVisible())) {
    if (await picker.isVisible()) await picker.click();
    else await panel.getByTestId("repository-views-menu").click();
  }
  await button.click();
  await expect(
    repositoryPanel(page).getByTestId(`repository-retained-${section}`).filter({ visible: true }),
  ).toBeVisible();
}
/** Git tools is reached from the panel's views menu. */
async function expectGitToolsEntry(page: Page) {
  const menu = repositoryPanel(page).getByTestId("repository-views-menu");
  await expect(menu).toBeInViewport({ ratio: 1 });
  await menu.click();
  await expect(
    page.getByTestId("repository-section-gitTools").filter({ visible: true }),
  ).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
}

async function openRepositoryHelp(page: Page) {
  await repositoryPanel(page).getByTestId("repository-views-menu").click();
  await page.getByTestId("repository-help-open").filter({ visible: true }).click();
}
async function setAppearance(page: Page, theme: "dark" | "light") {
  await page.addInitScript((selectedTheme) => {
    const key = "@amble:app-settings";
    const settings = JSON.parse(localStorage.getItem(key) ?? "{}");
    localStorage.setItem(
      key,
      JSON.stringify({ ...settings, theme: selectedTheme, experienceMode: "developer" }),
    );
  }, theme);
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: theme });
}

async function expectHistoryHeaderAboveRows(page: Page) {
  // Both history scopes stay mounted; only the chosen one is on screen.
  const history = repositoryPanel(page).getByTestId("repository-history").filter({ visible: true });
  await expect(history.locator('[data-testid^="commit-row-"]').first()).toBeVisible();
  const geometry = await history.evaluate((panel) => {
    const input = panel.querySelector("input")!;
    let field = input.parentElement!;
    // Native Unistyles' web adapter can insert display:contents wrappers.
    while (field.getBoundingClientRect().height === 0) field = field.parentElement!;
    let header = field.parentElement!;
    while (header.getBoundingClientRect().height === 0) header = header.parentElement!;
    const row = panel.querySelector('[data-testid^="commit-row-"]')!;
    return {
      fieldBottom: field.getBoundingClientRect().bottom,
      fieldHeight: field.getBoundingClientRect().height,
      headerBottom: header.getBoundingClientRect().bottom,
      rowTop: row.getBoundingClientRect().top,
    };
  });
  expect(geometry.fieldHeight).toBeGreaterThan(0);
  expect(geometry.fieldBottom).toBeLessThan(geometry.headerBottom);
  expect(geometry.headerBottom).toBeLessThanOrEqual(geometry.rowTop);
  await writeFile(
    test.info().outputPath(`history-header-geometry-${page.viewportSize()?.width}.json`),
    JSON.stringify(geometry, null, 2),
  );
}

async function filterBranches(page: Page, query: string) {
  await repositoryPanel(page).getByTestId("repository-branch-switcher").click();
  await page.getByPlaceholder("Filter branches...").filter({ visible: true }).fill(query);
}

async function chooseBranch(page: Page, branch: string) {
  await filterBranches(page, branch);
  // The desktop dropdown is a list of options; the phone sheet's rows are buttons.
  const wide = (page.viewportSize()?.width ?? 1440) >= 768;
  const options = wide ? page.getByTestId("combobox-desktop-container") : page;
  const option = options
    .getByRole(wide ? "option" : "button", { name: branch, exact: true })
    .filter({ visible: true })
    .last();
  const selectedAt = Date.now();
  await writeFile(
    test.info().outputPath(`branch-selection-${selectedAt}.json`),
    JSON.stringify(
      {
        selectedAt,
        branch,
        width: page.viewportSize()?.width,
        previousLabel: await repositoryPanel(page)
          .getByTestId("repository-branch-switcher")
          .getAttribute("aria-label"),
        option: await option.evaluate((element) => ({
          text: element.textContent,
          role: element.getAttribute("role"),
          label: element.getAttribute("aria-label"),
        })),
      },
      null,
      2,
    ),
  );
  await option.click();
}

function recordGitResponses(page: Page) {
  const responses: unknown[] = [];
  page.on("websocket", (socket) => {
    const record = (direction: "sent" | "received", payload: string | Buffer) => {
      try {
        const envelope = JSON.parse(String(payload));
        const message = envelope.type === "session" ? envelope.message : envelope;
        if (
          [
            "checkout_switch_branch_request",
            "stash_save_response",
            "stash_pop_response",
            "checkout_switch_branch_response",
            "branch_suggestions_request",
            "branch_suggestions_response",
            "checkout_status_request",
            "checkout_status_response",
            "checkout_status_update",
            "checkout.refresh.request",
            "checkout.refresh.response",
            "workspace_update",
            "rpc_error",
          ].includes(message?.type)
        )
          responses.push({
            at: Date.now(),
            direction,
            type: message.type,
            payload: message.payload ?? message,
          });
      } catch {
        // Record only the disposable fixture's JSON Git requests and responses.
      }
    };
    socket.on("framesent", ({ payload }) => record("sent", payload));
    socket.on("framereceived", ({ payload }) => record("received", payload));
  });
  return responses;
}

async function recordFixtureHostWarnings(name: string) {
  const fixtureHome = process.env.E2E_PASEO_HOME;
  if (!fixtureHome) return;
  const log = await readFile(path.join(fixtureHome, "daemon.log"), "utf8").catch(() => "");
  const warnings = log.split(/\r?\n/u).flatMap((line) => {
    try {
      const entry = JSON.parse(line);
      if (!/git|checkout|branch|workspace|ws_slow_request|reply contract/iu.test(entry.msg ?? ""))
        return [];
      return [
        {
          time: entry.time,
          level: entry.level,
          msg: entry.msg,
          cwd: entry.cwd,
          requestType: entry.requestType,
          messageType: entry.messageType,
          durationMs: entry.durationMs,
          code: entry.code,
          error: entry.err?.message,
        },
      ];
    } catch {
      return [];
    }
  });
  await writeFile(
    test.info().outputPath(`${name}-host-warnings.json`),
    JSON.stringify({ capturedAt: Date.now(), warnings }, null, 2),
  );
}

async function expectToolbarRow(page: Page, theme: string) {
  const panel = repositoryPanel(page);
  const geometry = await panel.getByTestId("repository-toolbar").evaluate((toolbar) => {
    const rect = (element: Element) => {
      const { x, y, width, height, right, bottom } = element.getBoundingClientRect();
      return { x, y, width, height, right, bottom };
    };
    return {
      toolbar: rect(toolbar),
      controls: [
        "repository-project-name",
        "repository-branch-switcher",
        "repository-worktree-switcher",
        "changes-actions-menu-trigger",
        "repository-refresh",
        // Git tools is an entry of the views menu, not a toolbar button of its own.
        "repository-views-menu",
      ].map((id) => Object.assign({ id }, rect(toolbar.querySelector(`[data-testid="${id}"]`)!))),
    };
  });
  for (const control of geometry.controls) {
    expect(control.width).toBeGreaterThan(0);
    expect(control.x).toBeGreaterThanOrEqual(geometry.toolbar.x);
    expect(control.right).toBeLessThanOrEqual(geometry.toolbar.right);
    expect(control.y).toBeGreaterThanOrEqual(geometry.toolbar.y);
    expect(control.bottom).toBeLessThanOrEqual(geometry.toolbar.bottom);
  }
  const buttons = geometry.controls.slice(1);
  if ((page.viewportSize()?.width ?? 1440) >= 768) {
    // The toolbar wraps in a narrow Explorer, so controls may take two rows but never overlap.
    for (const [index, control] of geometry.controls.entries())
      for (const other of geometry.controls.slice(index + 1))
        expect(
          control.right <= other.x ||
            other.right <= control.x ||
            control.bottom <= other.y ||
            other.bottom <= control.y,
          `${control.id} overlaps ${other.id}`,
        ).toBe(true);
  }
  if ((page.viewportSize()?.width ?? 1440) < 768) {
    for (const button of buttons) {
      expect(button.width).toBeGreaterThanOrEqual(44);
      expect(button.height).toBeGreaterThanOrEqual(44);
    }
  }
  await writeFile(
    test.info().outputPath(`toolbar-geometry-${theme}-${page.viewportSize()?.width}.json`),
    JSON.stringify(geometry, null, 2),
  );
}

let githubPanel: Awaited<ReturnType<typeof installGithubPanel>>;
test.beforeEach(async () => {
  githubPanel = await installGithubPanel();
});
test.afterEach(async () => {
  await githubPanel.dispose();
});

test("GitHub horizontal toolbar keeps one branch selector and reachable controls on desktop and compact screens", async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  const branch = "feature/a-long-branch-name-for-repository-controls";
  const remote = "remote-only";
  const workspace = await seedWorkspace({
    repoPrefix: "repository-toolbar-layout-",
    repo: { branches: [branch, remote], withRemote: true },
  });
  const responses = recordGitResponses(page);
  try {
    await workspace.client.renameProject(
      workspace.projectId,
      "AmbleCode with a longer repository name",
    );
    execFileSync("git", ["branch", "-D", remote], { cwd: workspace.repoPath });
    // The deterministic bare remote lives inside this disposable fixture only.
    // Exclude it so branch switching exercises a clean checkout, not its files.
    await writeFile(path.join(workspace.repoPath, ".git", "info", "exclude"), "\nremote.git/\n", {
      flag: "a",
    });
    execFileSync("git", ["checkout", "--detach", "HEAD"], { cwd: workspace.repoPath });
    expect((await workspace.client.checkoutRefresh(workspace.repoPath)).success).toBe(true);
    await page.setViewportSize({ width: 1440, height: 900 });
    await setAppearance(page, "dark");
    await gotoWorkspace(page, workspace.workspaceId);
    await allowGithubPanel(page);
    await openRepository(page);
    await expect(repositoryPanel(page).getByTestId("repository-branch-switcher")).toContainText(
      "Detached HEAD",
    );
    await expectToolbarRow(page, "detached-dark");
    await page.screenshot({ path: testInfo.outputPath("toolbar-detached-dark-1440.png") });
    await chooseBranch(page, "main");
    await expect
      .poll(() =>
        execFileSync("git", ["branch", "--show-current"], {
          cwd: workspace.repoPath,
          encoding: "utf8",
        }).trim(),
      )
      .toBe("main");
    for (const theme of ["dark", "light"] as const) {
      await setAppearance(page, theme);
      await page.reload();
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        await openRepository(page);
        await selectSection(page, "history");
        const panel = repositoryPanel(page);
        await expect(panel.getByTestId("repository-section-branches")).toHaveCount(0);
        await expect(panel.getByTestId("repository-branches")).toHaveCount(0);
        const search = panel.getByRole("textbox", {
          name: "Search history",
        });
        await search.fill("Initial");
        await expectHistoryHeaderAboveRows(page);
        await chooseBranch(page, branch);
        await expect(panel.getByTestId("repository-branch-switcher")).toHaveAccessibleName(
          `Current branch: ${branch}. Press to switch branch.`,
        );
        await expectToolbarRow(page, theme);
        await page.screenshot({ path: testInfo.outputPath(`toolbar-${theme}-${width}.png`) });
        await panel
          .getByTestId("repository-actions")
          .getByTestId("changes-actions-menu-trigger")
          .click();
        await expect(page.getByTestId("changes-menu-pull").filter({ visible: true })).toBeVisible();
        await expect(page.getByTestId("changes-menu-push").filter({ visible: true })).toBeVisible();
        await page.keyboard.press("Escape");
        await panel.getByTestId("repository-refresh").click();
        await chooseBranch(page, "main");
        await expect(panel.getByTestId("repository-branch-switcher")).toHaveAccessibleName(
          "Current branch: main. Press to switch branch.",
        );
        await openRepositoryHelp(page);
        const help = page.getByTestId("repository-help").filter({ visible: true });
        const geometry = await help.getByTestId("repository-help-search").evaluate((input) => {
          let field = input.parentElement!;
          while (field.getBoundingClientRect().height === 0) field = field.parentElement!;
          let header = field.parentElement!;
          while (header.getBoundingClientRect().height === 0) header = header.parentElement!;
          const hint = header.lastElementChild!;
          const topics = header.parentElement!.querySelector(
            '[data-testid="repository-help-topics"]',
          )!;
          return {
            fieldHeight: field.getBoundingClientRect().height,
            fieldBottom: field.getBoundingClientRect().bottom,
            hintTop: hint.getBoundingClientRect().top,
            hintBottom: hint.getBoundingClientRect().bottom,
            headerBottom: header.getBoundingClientRect().bottom,
            topicsTop: topics.getBoundingClientRect().top,
          };
        });
        expect(geometry.fieldHeight).toBeGreaterThan(0);
        expect(geometry.fieldBottom).toBeLessThanOrEqual(geometry.hintTop);
        expect(geometry.hintBottom).toBeLessThan(geometry.headerBottom);
        expect(geometry.headerBottom).toBeLessThanOrEqual(geometry.topicsTop);
        await writeFile(
          testInfo.outputPath(`help-header-geometry-${theme}-${width}.json`),
          JSON.stringify(geometry, null, 2),
        );
        await help.getByTestId("repository-help-close").click();
        await expect(search).toHaveValue("Initial");
      }
    }
    await chooseBranch(page, remote);
    await expect
      .poll(() =>
        execFileSync("git", ["branch", "--show-current"], {
          cwd: workspace.repoPath,
          encoding: "utf8",
        }).trim(),
      )
      .toBe(remote);
    await expect(
      repositoryPanel(page).getByTestId("repository-branch-switcher"),
    ).toHaveAccessibleName(`Current branch: ${remote}. Press to switch branch.`);
    await expect(repositoryPanel(page).getByTestId("repository-branch-switcher")).toBeEnabled();
    await chooseBranch(page, "main");
    await expect
      .poll(() =>
        execFileSync("git", ["branch", "--show-current"], {
          cwd: workspace.repoPath,
          encoding: "utf8",
        }).trim(),
      )
      .toBe("main");
    await expect(
      repositoryPanel(page).getByTestId("repository-branch-switcher"),
    ).toHaveAccessibleName("Current branch: main. Press to switch branch.");
    await page.reload();
    await openRepository(page);
    await expect(
      repositoryPanel(page).getByRole("textbox", {
        name: "Search history",
      }),
    ).toHaveValue("Initial");
    await writeFile(
      testInfo.outputPath("layout-git-responses.json"),
      JSON.stringify(responses, null, 2),
    );
  } catch (error) {
    await recordFixtureHostWarnings("layout");
    await writeFile(
      testInfo.outputPath("layout-state-before-cleanup.json"),
      JSON.stringify(
        {
          responses,
          branch: execFileSync("git", ["branch", "--show-current"], {
            cwd: workspace.repoPath,
            encoding: "utf8",
          }).trim(),
          status: execFileSync("git", ["status", "--porcelain"], {
            cwd: workspace.repoPath,
            encoding: "utf8",
          }),
          pageText: await page.locator("body").innerText(),
        },
        null,
        2,
      ),
    );
    await page.screenshot({ path: testInfo.outputPath("layout-before-cleanup.png") });
    throw error;
  } finally {
    await workspace.cleanup();
  }
});

test("GitHub horizontal toolbar Refresh replaces fresh branch suggestions after external creation", async ({
  page,
}) => {
  const branch = "feature/cache-primer";
  const workspace = await seedWorkspace({
    repoPrefix: "repository-toolbar-refresh-",
    repo: { branches: [branch] },
  });
  const responses = recordGitResponses(page);
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoWorkspace(page, workspace.workspaceId);
    await allowGithubPanel(page);
    await openRepository(page);
    const primedAt = Date.now();
    await chooseBranch(page, branch);
    await expect(repositoryPanel(page).getByTestId("repository-branch-switcher")).toContainText(
      branch,
    );
    const refreshed = "created-after-selector-cache";
    execFileSync("git", ["branch", refreshed, "HEAD"], { cwd: workspace.repoPath });
    await repositoryPanel(page).getByTestId("repository-refresh").click();
    await filterBranches(page, refreshed);
    await expect(
      page
        .getByTestId("combobox-desktop-container")
        .getByRole("option", { name: refreshed, exact: true }),
    ).toBeVisible();
    const elapsedSinceBeforePrimingMs = Date.now() - primedAt;
    expect(elapsedSinceBeforePrimingMs).toBeLessThan(15_000);
    await writeFile(
      test.info().outputPath("refresh-cache-age.json"),
      JSON.stringify({ primedAt, elapsedSinceBeforePrimingMs, refreshed }, null, 2),
    );
    await writeFile(
      test.info().outputPath("refresh-git-responses.json"),
      JSON.stringify(responses, null, 2),
    );
  } catch (error) {
    await recordFixtureHostWarnings("refresh");
    await writeFile(
      test.info().outputPath("refresh-state-before-cleanup.json"),
      JSON.stringify(
        {
          responses,
          branch: execFileSync("git", ["branch", "--show-current"], {
            cwd: workspace.repoPath,
            encoding: "utf8",
          }).trim(),
          status: execFileSync("git", ["status", "--porcelain"], {
            cwd: workspace.repoPath,
            encoding: "utf8",
          }),
          pageText: await page.locator("body").innerText(),
        },
        null,
        2,
      ),
    );
    throw error;
  } finally {
    await workspace.cleanup();
  }
});

test("GitHub horizontal toolbar branch selector preserves switch, stash and restore guards", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const branch = "feature/guarded-switch";
  const workspace = await seedWorkspace({
    repoPrefix: "repository-toolbar-guards-",
    repo: { branches: [branch] },
  });
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: workspace.repoPath, encoding: "utf8" }).trim();
  const mutations = recordGitResponses(page);
  const confirmNext = (accept: boolean) =>
    new Promise<string>((resolve) => {
      page.once("dialog", async (dialog) => {
        const message = dialog.message();
        if (accept) await dialog.accept();
        else await dialog.dismiss();
        resolve(message);
      });
    });
  try {
    // Keep this disposable fixture byte-exact across Git stash/restore on Windows.
    git("config", "core.autocrlf", "false");
    git("checkout", branch);
    await writeFile(path.join(workspace.repoPath, "README.md"), "# Different branch content\n");
    git("add", "README.md");
    git("commit", "-m", "Change guarded branch content");
    git("checkout", "main");
    const draft = "# Unfinished owner work\n";
    await writeFile(path.join(workspace.repoPath, "README.md"), draft);
    await workspace.client.checkoutRefresh(workspace.repoPath);
    await setAppearance(page, "dark");
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoWorkspace(page, workspace.workspaceId);
    await allowGithubPanel(page);
    await openRepository(page);
    const cancelled = confirmNext(false);
    await chooseBranch(page, branch);
    expect(await cancelled).toContain("Stash them before switching branches?");
    expect(git("branch", "--show-current")).toBe("main");
    expect(await readFile(path.join(workspace.repoPath, "README.md"), "utf8")).toBe(draft);
    await expect(
      repositoryPanel(page).getByTestId("git-tools-file-working-README.md"),
    ).toBeVisible();
    const stashed = confirmNext(true);
    await chooseBranch(page, branch);
    expect(await stashed).toContain("Stash them before switching branches?");
    await expect.poll(() => git("branch", "--show-current")).toBe(branch);
    await expect(repositoryPanel(page).getByTestId("repository-branch-switcher")).toContainText(
      branch,
    );
    await expect(
      repositoryPanel(page).getByText("No local changes", { exact: true }),
    ).toBeVisible();
    const later = confirmNext(false);
    await chooseBranch(page, "main");
    expect(await later).toContain("restore");
    await expect(repositoryPanel(page).getByTestId("repository-branch-switcher")).toContainText(
      "main",
    );
    expect(await readFile(path.join(workspace.repoPath, "README.md"), "utf8")).not.toBe(draft);
    expect(git("stash", "list")).not.toBe("");
    await chooseBranch(page, branch);
    await expect(repositoryPanel(page).getByTestId("repository-branch-switcher")).toContainText(
      branch,
    );
    const restore = confirmNext(true);
    await chooseBranch(page, "main");
    expect(await restore).toContain("restore");
    await expect.poll(() => git("stash", "list")).toBe("");
    expect(await readFile(path.join(workspace.repoPath, "README.md"), "utf8")).toBe(draft);
    await expect(
      repositoryPanel(page).getByTestId("git-tools-file-working-README.md"),
    ).toBeVisible();
    await writeFile(
      testInfo.outputPath("guard-restored-state.json"),
      JSON.stringify(
        {
          mutations,
          branch: git("branch", "--show-current"),
          status: git("status", "--porcelain"),
          stashes: git("stash", "list"),
          restoredDraft: await readFile(path.join(workspace.repoPath, "README.md"), "utf8"),
        },
        null,
        2,
      ),
    );
    await page.screenshot({ path: testInfo.outputPath("guard-restored-main.png") });
  } catch (error) {
    await writeFile(
      testInfo.outputPath("guard-state-before-cleanup.json"),
      JSON.stringify(
        {
          mutations,
          branch: git("branch", "--show-current"),
          status: git("status", "--porcelain"),
          stashes: git("stash", "list"),
          pageText: await page.locator("body").innerText(),
        },
        null,
        2,
      ),
    );
    await page.screenshot({ path: testInfo.outputPath("guard-before-cleanup.png") });
    throw error;
  } finally {
    await workspace.cleanup();
  }
});

test("GitHub integrates pull requests, history, branches, worktrees and retained search", async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  const branch = "feature/a-long-branch-name-for-repository-controls";
  const workspace = await seedWorkspace({
    repoPrefix: "repository-panel-",
    repo: { branches: [branch] },
  });
  let worktreeId: string | null = null;
  try {
    await workspace.client.renameProject(workspace.projectId, "AmbleCode");
    for (const [index, subject] of [
      "Update project documentation",
      "Restore saved workspace layout",
      "Keep preview controls within reach",
      "Make the Library easier to scan with clearer project names and computer context",
    ].entries()) {
      await writeFile(path.join(workspace.repoPath, "README.md"), `# AmbleCode\n\n${subject}\n`);
      execFileSync("git", ["add", "README.md"], { cwd: workspace.repoPath });
      execFileSync("git", ["commit", "-m", subject], {
        cwd: workspace.repoPath,
        env: {
          ...process.env,
          GIT_AUTHOR_DATE: `2026-10-0${index + 1}T09:00:00Z`,
          GIT_COMMITTER_DATE: `2026-10-0${index + 1}T09:00:00Z`,
        },
      });
    }
    await setAppearance(page, "dark");
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoWorkspace(page, workspace.workspaceId);
    await allowGithubPanel(page);
    await openRepository(page);
    await expect(
      page.getByTestId("workspace-tab-repository").filter({ visible: true }),
    ).toContainText("GitHub");
    await expect(repositoryPanel(page).getByTestId("repository-retained-changes")).toBeVisible();
    await selectSection(page, "history");
    await expect(
      page
        .getByTestId("repository-history")
        .filter({ visible: true })
        .getByText("Initial commit", { exact: true }),
    ).toBeVisible();
    await expect(page.getByTestId("repository-section-files")).toHaveCount(0);
    await expect(repositoryPanel(page).getByTestId("repository-section-changes")).toBeVisible();
    await expect(page.getByTestId("repository-actions")).toBeVisible();
    await expect(repositoryPanel(page).getByTestId("repository-project-name")).toHaveText(
      "AmbleCode",
    );
    await repositoryPanel(page).getByTestId("repository-views-menu").click();
    await expect(
      page.getByTestId("repository-section-pullRequest").filter({ visible: true }),
    ).toHaveText("Pull request");
    await page.keyboard.press("Escape");
    await page.screenshot({ path: testInfo.outputPath("desktop-github-dark.png") });
    await page
      .getByTestId("repository-actions")
      .getByTestId("changes-actions-menu-trigger")
      .click();
    await expect(page.getByTestId("changes-primary-cta-menu")).toBeVisible();
    await expect(page.getByTestId("changes-menu-pull")).toBeVisible();
    await expect(page.getByTestId("changes-menu-push")).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("desktop-git-actions-dark.png") });
    await page.keyboard.press("Escape");

    await selectSection(page, "history");
    const history = page.getByTestId("repository-history").filter({ visible: true }).last();
    await expect(history.getByText("Initial commit", { exact: true })).toBeVisible();
    const search = history.getByRole("textbox", {
      name: "Search history",
    });
    await search.fill("Initial");
    await filterBranches(page, "long-branch");
    await expect(
      page.getByTestId("combobox-desktop-container").getByText(branch, { exact: true }),
    ).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("desktop-branch-selector-dark.png") });
    await page.keyboard.press("Escape");
    await selectSection(page, "history");
    await expect(search).toHaveValue("Initial");
    await history.locator('[data-testid^="commit-row-"]').first().click();
    await expect(history.getByTestId("repository-commit-summary")).toBeVisible();
    const selectedSummary = await history.getByTestId("repository-commit-summary").innerText();
    await openRepositoryHelp(page);
    const help = page.getByTestId("repository-help").filter({ visible: true });
    await help.getByTestId("repository-help-search").fill("rebase");
    await help.getByTestId("repository-help-topic-rebase").click();
    await expect(help.getByTestId("repository-help-commands")).toContainText("git rebase --abort");
    await page.screenshot({ path: testInfo.outputPath("desktop-native-help-dark.png") });
    await help.getByTestId("repository-help-close").click();
    await expect(search).toHaveValue("Initial");
    await expect(history.getByTestId("repository-commit-summary")).toHaveText(selectedSummary, {
      useInnerText: true,
    });
    await history.getByRole("button", { name: "Open commit", exact: true }).click();
    await expect(page.getByTestId("commit-diff-panel").filter({ visible: true })).toBeVisible();
    await expect(
      page.getByTestId("workspace-pane-main").getByTestId("commit-diff-panel"),
    ).toBeVisible();
    await page.getByTestId("workspace-tab-repository").filter({ visible: true }).click();

    const created = await workspace.client.createWorkspace({
      source: {
        kind: "worktree",
        projectId: workspace.projectId,
        cwd: workspace.repoPath,
        action: "branch-off",
        worktreeSlug: "repository-worktree",
        refName: "main",
      },
    });
    if (!created.workspace) throw new Error(created.error ?? "Failed to create test worktree");
    worktreeId = created.workspace.id;
    await selectSection(page, "worktrees");
    const row = page
      .getByTestId(`repository-worktree-${worktreeId}`)
      .filter({ visible: true })
      .last();
    await expect(row).toBeVisible();
    // The kind line gains " · <branch>" once the host reports the worktree's Git state.
    await expect(row.getByText(/^Worktree( · |$)/)).toBeVisible();
    await row.click();
    await expect(page).toHaveURL(new RegExp(worktreeId));
    await gotoWorkspace(page, workspace.workspaceId);
    await openRepository(page);
    await expect(page.getByTestId("repository-worktrees").filter({ visible: true })).toBeVisible();
    await expect(row).toBeVisible();
    await expect(
      page
        .getByTestId("repository-worktrees")
        .filter({ visible: true })
        .getByRole("button", { name: "New", exact: true }),
    ).toBeEnabled();
    await page.screenshot({ path: testInfo.outputPath("desktop-worktrees-dark.png") });

    await selectSection(page, "pullRequest");
    await expect(
      page.getByTestId("pull-request-empty-state").filter({ visible: true }),
    ).toBeVisible();
    await selectSection(page, "history");
    await page.reload();
    await expect(page.getByTestId("repository-history").filter({ visible: true })).toBeVisible();
    await expect(search).toHaveValue("Initial");

    await writeFile(path.join(workspace.repoPath, "README.md"), "# Unsaved work on disk\n");
    await page
      .getByTestId("repository-actions")
      .getByRole("button", { name: "Refresh", exact: true })
      .click();
    // With the changed-file count known, the Changes tab carries it in place of the header chip.
    await expect(
      repositoryPanel(page).getByTestId("repository-section-changes").filter({ visible: true }),
    ).toHaveText("Changes1");
    await page.getByTestId("repository-branch-switcher").filter({ visible: true }).click();
    await page.getByPlaceholder("Filter branches...").fill(branch);
    const cancelledConfirmation = new Promise<string>((resolve) => {
      page.once("dialog", async (dialog) => {
        const message = dialog.message();
        await dialog.dismiss();
        resolve(message);
      });
    });
    await page.getByTestId("combobox-desktop-container").getByText(branch, { exact: true }).click();
    expect(await cancelledConfirmation).toContain("Stash them before switching branches?");
    expect(
      execFileSync("git", ["branch", "--show-current"], {
        cwd: workspace.repoPath,
        encoding: "utf8",
      }).trim(),
    ).toBe("main");

    await moveRepositoryTabToMainPane(page);
    await selectSection(page, "history");
    await expect(page.getByTestId("repository-commit-detail")).toBeVisible();
    await expect(
      page.getByTestId("repository-commit-detail").getByTestId("repository-commit-summary"),
    ).toBeVisible();
    await expect(
      page.getByTestId("repository-commit-detail").getByTestId("commit-diff-loading"),
    ).toHaveCount(0);
    await expect(
      page.getByTestId("repository-commit-detail").getByTestId("commit-diff-error"),
    ).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath("wide-history-diff-dark.png") });
    await search.fill("");
    await history.locator('[data-testid^="commit-row-"]').first().click();
    await expect(page.getByTestId("repository-commit-summary")).toContainText(
      "Make the Library easier to scan",
    );
    await expect(
      page.getByTestId("repository-commit-detail").getByTestId("commit-diff-loading"),
    ).toHaveCount(0);
    await expect(
      page.getByTestId("repository-commit-detail").getByTestId("commit-diff-error"),
    ).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath("wide-populated-history-dark.png") });
    await search.fill("does-not-match-any-commit");
    await expect(history.getByText("No matching loaded commits.", { exact: true })).toBeVisible();
    // Search filters the list; the commit being read stays open beside it.
    await expect(history.locator('[data-testid^="commit-row-"]')).toHaveCount(0);
    await expect(history.getByTestId("repository-commit-summary")).toContainText(
      "Make the Library easier to scan",
    );
    await page.screenshot({ path: testInfo.outputPath("wide-empty-history-dark.png") });
    await search.fill("Initial");
    await history.locator('[data-testid^="commit-row-"]').first().click();

    await page.setViewportSize({ width: 900, height: 800 });
    // Wait for the responsive pane to settle; its temporary narrow picker can
    // disappear between a width measurement and the click during reflow.
    await expect(repositoryPanel(page).getByTestId("repository-section-history")).toBeVisible();
    await selectSection(page, "history");
    await expect(
      history.locator('[data-testid^="commit-row-"]').getByText("Initial commit", { exact: true }),
    ).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("narrow-history-dark.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    // The tab was moved to the main pane, and it keeps the search. Opening the Explorer here would
    // add a second GitHub tab with its own, empty search.
    panelInMainPane = true;
    await expect(repositoryPanel(page)).toBeVisible();
    await expect(
      repositoryPanel(page).getByTestId("repository-section-history").filter({ visible: true }),
    ).toBeInViewport({ ratio: 1 });
    await expect(repositoryPanel(page).getByTestId("repository-section-branches")).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath("compact-toolbar-dark.png") });
    await selectSection(page, "worktrees");
    await expect(row).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("compact-worktrees-dark.png") });
    await selectSection(page, "history");
    await expect(search).toHaveValue("Initial");
    await expect(history.getByTestId("repository-commit-summary")).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("compact-history-dark.png") });
    await openRepositoryHelp(page);
    const compactHelp = page.getByTestId("repository-help").filter({ visible: true });
    await compactHelp.getByTestId("repository-help-search").fill("rebase");
    await compactHelp.getByTestId("repository-help-topic-rebase").click();
    await expect(compactHelp.getByTestId("repository-help-article")).toContainText(
      "Rebase onto a newer base",
    );
    await page.screenshot({ path: testInfo.outputPath("compact-native-help-dark.png") });
    await compactHelp.getByTestId("repository-help-close").click();
    await expect(search).toHaveValue("Initial");
    await expect(history.getByTestId("repository-commit-summary")).toBeVisible();
    await openRepositoryHelp(page);
    await expect(compactHelp.getByTestId("repository-help-search")).toHaveValue("rebase");
    await expect(compactHelp.getByTestId("repository-help-article")).toContainText(
      "Rebase onto a newer base",
    );
    await compactHelp.getByTestId("repository-help-close").click();
    await page.reload();
    await expect(repositoryPanel(page)).toBeVisible();
    await expect(search).toHaveValue("Initial");
    await history.getByRole("button", { name: "Open commit", exact: true }).click();
    await expect(page.getByTestId("commit-diff-panel").filter({ visible: true })).toBeVisible();
    // Opening a commit on a phone closes the Explorer over it.
    await expect(
      page.getByTestId("workspace-explorer-sidebar").filter({ visible: true }),
    ).toHaveCount(0);
  } finally {
    panelInMainPane = false;
    if (worktreeId) await workspace.client.archiveWorkspace(worktreeId);
    await workspace.cleanup();
  }
});

test("GitHub explains plain folders without duplicating Explorer at desktop and compact widths", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const workspace = await seedWorkspace({ repoPrefix: "repository-folder-", git: false });
  try {
    await setAppearance(page, "light");
    await writeFile(path.join(workspace.repoPath, "example.txt"), "A local file\n");
    await gotoWorkspace(page, workspace.workspaceId);
    await allowGithubPanel(page);
    await openRepository(page);
    await expect(
      page.getByText("GitHub controls need a Git repository. Files remain available in Explorer.", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.getByTestId("repository-section-files")).toHaveCount(0);
    await expect(page.getByTestId("repository-section-changes")).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath("desktop-no-git-light.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    // Until the phone layout draws, the header toggle still reports the desktop's open Explorer.
    await expect(
      page.getByRole("button", { name: "Open menu", exact: true }).first(),
    ).toBeVisible();
    await openRepository(page);
    await expect(page.getByTestId("repository-section-trigger")).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath("compact-no-git-light.png") });
  } finally {
    await workspace.cleanup();
  }
});

test("GitHub keeps full destination labels and commit actions readable with larger text", async ({
  page,
}, testInfo) => {
  const workspace = await seedWorkspace({ repoPrefix: "repository-readable-" });
  try {
    await workspace.client.renameProject(
      workspace.projectId,
      "A project with a longer repository name",
    );
    await setAppearance(page, "light");
    await page.addInitScript(() => {
      const key = "@amble:app-settings";
      const settings = JSON.parse(localStorage.getItem(key) ?? "{}");
      localStorage.setItem(key, JSON.stringify({ ...settings, uiBaseFontSize: 18 }));
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoWorkspace(page, workspace.workspaceId);
    await allowGithubPanel(page);
    await openRepository(page);
    const panel = repositoryPanel(page);
    for (const section of ["changes", "history"]) {
      await expect(panel.getByTestId(`repository-section-${section}`)).toBeInViewport({ ratio: 1 });
    }
    await expectGitToolsEntry(page);
    await selectSection(page, "history");
    const history = panel.getByTestId("repository-history");
    await expect(history.getByText("Initial commit", { exact: true })).toBeVisible();
    await history.locator('[data-testid^="commit-row-"]').click();
    await expect(history.getByRole("button", { name: "Open commit", exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("compact-larger-text-light.png") });
    await openRepositoryHelp(page);
    const help = page.getByTestId("repository-help").filter({ visible: true });
    await help.getByTestId("repository-help-topic-merge-or-rebase").click();
    await expect(help.getByTestId("repository-help-article")).toContainText(
      "Existing commit identities are preserved",
    );
    await expect(help.getByTestId("repository-help-close")).toBeInViewport({ ratio: 1 });
    await page.screenshot({
      path: testInfo.outputPath("compact-native-help-larger-text-light.png"),
    });
    await help.getByTestId("repository-help-all-topics").click();
    await expect(help.getByTestId("repository-help-topic-merge")).toBeVisible();
    await help.getByTestId("repository-help-close").click();
    await expect(history.getByTestId("repository-commit-summary")).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 1000 });
    // Until the desktop layout draws, the header toggle still reports the phone's open Explorer.
    await expect(
      page.getByTestId("sidebar-global-new-workspace").filter({ visible: true }),
    ).toBeVisible();
    await openRepository(page);
    await expect(repositoryPanel(page).getByTestId("repository-commit-summary")).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("desktop-history-light.png") });
  } finally {
    await workspace.cleanup();
  }
});

for (const theme of ["dark", "light"] as const) {
  test(`GitHub Desktop Changes and separate Git tools preserve worktree drafts (${theme})`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    const workspace = await seedWorkspace({ repoPrefix: "repository-desktop-" });
    let worktreeId: string | null = null;
    try {
      const changedPath = "a-long-file-name-with-uncommitted-edits.txt";
      await writeFile(path.join(workspace.repoPath, changedPath), "Review this file\n");
      await writeFile(path.join(workspace.repoPath, "README.md"), "# Working copy edits\n");
      await writeFile(path.join(workspace.repoPath, "staged.txt"), "Already staged\n");
      execFileSync("git", ["add", "staged.txt"], { cwd: workspace.repoPath });
      const created = await workspace.client.createWorkspace({
        source: {
          kind: "worktree",
          projectId: workspace.projectId,
          cwd: workspace.repoPath,
          action: "branch-off",
          worktreeSlug: "quick-worktree",
          refName: "main",
        },
      });
      if (!created.workspace) throw new Error(created.error ?? "Failed to create test worktree");
      worktreeId = created.workspace.id;
      await setAppearance(page, theme);
      await page.setViewportSize({ width: 1440, height: 1000 });
      await gotoWorkspace(page, workspace.workspaceId);
      await allowGithubPanel(page);
      await openRepository(page);
      await expect(repositoryPanel(page).getByTestId("repository-retained-changes")).toBeVisible();
      await expect(
        repositoryPanel(page).getByTestId(`git-tools-file-working-${changedPath}`),
      ).toBeVisible();
      await expect(
        repositoryPanel(page).getByTestId("git-tools-file-staged-staged.txt"),
      ).toBeVisible();
      await expect(repositoryPanel(page).getByTestId("git-tools-view-tab-branches")).toHaveCount(0);
      const summary = repositoryPanel(page).getByTestId("git-tools-summary");
      await summary.fill("Keep my main worktree draft");
      await repositoryPanel(page).getByTestId(`git-tools-file-working-${changedPath}`).click();
      await expect(repositoryPanel(page).getByTestId("git-tools-diff")).toBeVisible();
      await selectSection(page, "gitTools");
      await expect(repositoryPanel(page).getByTestId("git-tools-view-tab-branches")).toBeVisible();
      await expect(repositoryPanel(page).getByTestId("git-tools-view-tab-changes")).toHaveCount(0);
      await expect(summary).toBeHidden();
      await selectSection(page, "changes");
      await expect(summary).toHaveValue("Keep my main worktree draft");
      await expect(repositoryPanel(page).getByTestId("git-tools-diff")).toBeVisible();

      await moveRepositoryTabToMainPane(page);
      await expect(
        repositoryPanel(page).getByTestId("git-tools-file-working-README.md"),
      ).toBeVisible();
      await expect(repositoryPanel(page).getByTestId("git-tools-diff")).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`desktop-changes-${theme}.png`) });

      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        await openRepository(page);
        await expect(
          repositoryPanel(page).getByTestId("repository-worktree-switcher"),
        ).toBeInViewport({ ratio: 1 });
        await expect(
          repositoryPanel(page).getByTestId("repository-branch-switcher"),
        ).toBeInViewport({ ratio: 1 });
        await expectGitToolsEntry(page);
        await expect(repositoryPanel(page).getByTestId("git-tools-summary")).toHaveValue(
          "Keep my main worktree draft",
        );
        await page.screenshot({
          path: testInfo.outputPath(`compact-changes-${theme}-${width}.png`),
        });
      }
      // The diff opened above is in the panel moved to the main pane. This panel is the Explorer's
      // own, so it shows the file list unless a diff was carried over; open one, then go back.
      const allFiles = repositoryPanel(page).getByRole("button", {
        name: "‹ All files",
        exact: true,
      });
      const changedFile = repositoryPanel(page).getByTestId(
        `git-tools-file-working-${changedPath}`,
      );
      await expect(allFiles.or(changedFile)).toBeVisible();
      if ((await allFiles.count()) === 0) await changedFile.click();
      await allFiles.click();
      await expect(
        repositoryPanel(page).getByTestId(`git-tools-file-working-${changedPath}`),
      ).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`compact-files-${theme}.png`) });
      await repositoryPanel(page).getByTestId("repository-worktree-switcher").click();
      await page
        .getByTestId(`repository-worktree-option-${worktreeId}`)
        .filter({ visible: true })
        .click();
      await expect(page).toHaveURL(new RegExp(worktreeId));
      await openRepository(page);
      await expect(repositoryPanel(page).getByTestId("git-tools-summary")).toHaveValue("");
      await repositoryPanel(page).getByTestId("repository-worktree-switcher").click();
      await page
        .getByTestId(`repository-worktree-option-${workspace.workspaceId}`)
        .filter({ visible: true })
        .click();
      await expect(page).toHaveURL(new RegExp(workspace.workspaceId));
      await openRepository(page);
      await expect(repositoryPanel(page).getByTestId("git-tools-summary")).toHaveValue(
        "Keep my main worktree draft",
      );
      await expect(
        repositoryPanel(page).getByTestId(`git-tools-file-working-${changedPath}`),
      ).toBeVisible();
      expect(
        execFileSync("git", ["diff", "--cached", "--name-only"], {
          cwd: workspace.repoPath,
          encoding: "utf8",
        }).trim(),
      ).toBe("staged.txt");
    } finally {
      if (worktreeId) await workspace.client.archiveWorkspace(worktreeId);
      await workspace.cleanup();
    }
  });
}

// The app has no "Move to main panel" action (0.2.5 had none either), and the New tab menu opens a
// second, independent GitHub tab. Dragging the Explorer's tab over moves it, state included.
async function moveRepositoryTabToMainPane(page: Page) {
  // Both sidebars and the Quick Access bar leave 755px at 1440, under the 760px where the main
  // pane shows a list beside its detail. Add the bar's width.
  await page.setViewportSize({ width: 1485, height: page.viewportSize()!.height });
  const inRail = page
    .getByTestId("explorer-sidebar-tab-rail")
    .getByTestId("workspace-tab-repository");
  const mainPane = page.getByTestId("workspace-pane-main").filter({ visible: true });
  const source = await inRail.boundingBox();
  const target = await mainPane.boundingBox();
  if (!source || !target) throw new Error("Tab drag requires a visible tab and main pane");
  const start = { x: source.x + 12, y: source.y + source.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  // Exceed the drag activation distance before heading to the pane.
  await page.mouse.move(start.x - 12, start.y + 4);
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 20 });
  await page.mouse.up();
  await expect(inRail).toHaveCount(0);
  await expect(mainPane.getByTestId("workspace-tab-repository")).toBeVisible();
}
