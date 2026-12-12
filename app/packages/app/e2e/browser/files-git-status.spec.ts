// Actual Files UI + the existing isolated host and owned disposable Git fixtures.
// SOURCE ONLY: this spec has not been executed or qualified against a packaged app.
// The existing network gate only holds/drops genuine host frames; no status,
// permission, provider, or runtime-store data is fabricated here.
// Remaining acceptance dependency: an authorized developer/app-only paired-device
// fixture that can grant/revoke a real project, plus real legacy and remote peers.
// This seeded owner connection cannot prove those denials or physical-device parity.
import { execFileSync, spawnSync } from "node:child_process";
import { appendFile, mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import {
  openFileExplorer,
  openFileFromExplorer,
  expectFileTabOpen,
} from "../support/helpers/file-explorer";
import { closeSheet, sheet } from "../support/helpers/sheet";
import { installDaemonWebSocketGate } from "../support/helpers/daemon-websocket-gate";
import { openChangesTreePanel } from "../support/helpers/workspace-tabs";
import { loadSessionMessageReaders } from "../support/helpers/new-workspace";

// Use the same source-host admission as the existing real Changes comparison spec.
test.use({
  e2eDaemonEnvironment: {
    NODE_OPTIONS: [process.env.NODE_OPTIONS, "--conditions=source"].filter(Boolean).join(" "),
  },
});
test.describe.configure({ timeout: 120_000 });

const subscribeType = "checkout.file_status.subscribe.request";
const bootstrapType = "checkout.file_status.subscribe.response";

function git(cwd: string, args: string[]) {
  return execFileSync("git", args, { cwd, encoding: "utf8" });
}

async function commitFiles(cwd: string, files: Record<string, string>) {
  git(cwd, ["config", "core.autocrlf", "false"]);
  for (const [name, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(cwd, name)), { recursive: true });
    await writeFile(path.join(cwd, name), content);
  }
  git(cwd, ["add", "--", ...Object.keys(files)]);
  git(cwd, ["commit", "-m", "Git Files owned fixture"]);
}

function tree(page: Page) {
  return page.getByTestId("file-explorer-tree-scroll").filter({ visible: true }).first();
}

function row(page: Page, name: string) {
  return tree(page).getByRole("button", { name, exact: true });
}

function badge(page: Page, name: string) {
  return row(page, name).getByTestId(/-git-status$/u);
}

function state(page: Page) {
  return page.getByTestId("file-git-status-state").filter({ visible: true }).first();
}

function editor(page: Page) {
  return page.getByTestId("file-source-editor").filter({ visible: true }).locator(".cm-content");
}

async function observeMetadataStates(page: Page) {
  const frames = await loadSessionMessageReaders();
  const states: string[] = [];
  const subscriptionIds: unknown[] = [];
  page.on("websocket", (socket) =>
    socket.on("framereceived", ({ payload }) => {
      const message = frames.server(payload);
      if (message?.type === bootstrapType) subscriptionIds.push(message.payload.subscriptionId);
      if (message?.type === bootstrapType || message?.type === "checkout.file_status.update") {
        states.push(message.payload.state);
      }
    }),
  );
  return { states, subscriptionIds };
}

async function expectChanged(page: Page, count: number) {
  await expect(state(page)).toHaveText(`${count} changed ${count === 1 ? "file" : "files"}`, {
    timeout: 30_000,
  });
}

async function expectBadge(page: Page, name: string, letter: string, description: string) {
  await row(page, name).scrollIntoViewIfNeeded();
  await expect(badge(page, name)).toBeVisible();
  await expect(badge(page, name)).toHaveText(letter, { timeout: 30_000 });
  await expect(badge(page, name)).toHaveAccessibleName(description);
  // Metadata does not replace the existing file navigation name.
  await expect(row(page, name)).toHaveAccessibleName(name);
}

for (const viewport of [
  { name: "desktop", width: 1440, height: 960 },
  { name: "compact", width: 390, height: 844 },
]) {
  test.describe(`Git-aware Files / ${viewport.name}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
    });

    test("refreshes a second dirty path without an isDirty transition and retains multiple selection", async ({
      page,
      withWorkspace,
    }, info) => {
      const { subscriptionIds } = await observeMetadataStates(page);
      const gate = await installDaemonWebSocketGate(page);
      const workspace = await withWorkspace({ prefix: "files-git-live-" });
      await commitFiles(workspace.repoPath, {
        "src/first.ts": "first\n",
        "src/second.ts": "second\n",
      });
      const head = git(workspace.repoPath, ["rev-parse", "HEAD"]);
      const index = git(workspace.repoPath, ["ls-files", "--stage"]);
      await workspace.navigateTo();
      await openFileExplorer(page);
      await expect(state(page)).toHaveText("No Git changes", { timeout: 30_000 });
      await row(page, "src").focus();
      await page.keyboard.press("Enter");

      await appendFile(path.join(workspace.repoPath, "src/first.ts"), "first edit\n");
      await expectChanged(page, 1);
      await expectBadge(page, "first.ts", "M", "Modified");
      await expect(badge(page, "src")).toHaveText("M 1");
      expect(git(workspace.repoPath, ["status", "--porcelain=v1"])).not.toBe("");

      await page.getByTestId("files-select-toggle").filter({ visible: true }).click();
      await row(page, "first.ts").click();
      await expect(row(page, "first.ts")).toHaveAttribute("aria-selected", "true");
      // The repository was already dirty. No refresh button, navigation or seed RPC
      // makes this second edit visible: the existing active status owner must do it.
      await appendFile(path.join(workspace.repoPath, "src/second.ts"), "second edit\n");
      await expectChanged(page, 2);
      await expectBadge(page, "second.ts", "M", "Modified");
      await expect(badge(page, "src")).toHaveText("M 2");
      await expect(row(page, "first.ts")).toHaveAttribute("aria-selected", "true");
      await row(page, "second.ts").click();
      await expect(row(page, "second.ts")).toHaveAttribute("aria-selected", "true");
      const openSelected = page.getByTestId("files-open-selected").filter({ visible: true });
      await expect(openSelected).toContainText("2");
      await page.screenshot({ path: info.outputPath(`files-git-${viewport.name}-selected.png`) });
      await openSelected.click();
      if (viewport.name === "compact") {
        // A phone shows the files in stacked sheets, the last one opened on top.
        await closeSheet(page, "second.ts");
        await expect(sheet(page, "first.ts")).toBeVisible();
        await closeSheet(page, "first.ts");
      } else {
        await expectFileTabOpen(page, "src/first.ts");
        await expectFileTabOpen(page, "src/second.ts");
      }
      // Hiding Files gives back the status subscription it holds, and only that counts here.
      const released = () =>
        gate
          .getClientRequests("subscription.release.request")
          .filter((request) => subscriptionIds.includes(request.subscriptionId)).length;
      const releasedBefore = released();
      await openChangesTreePanel(page);
      await expect.poll(released).toBeGreaterThan(releasedBefore);
      await appendFile(path.join(workspace.repoPath, "README.md"), "edit while Files is hidden\n");
      const subscribed = gate.getClientRequestCount(subscribeType);
      await openFileExplorer(page);
      await expect
        .poll(() => gate.getClientRequestCount(subscribeType))
        .toBeGreaterThan(subscribed);
      await expectChanged(page, 3);
      expect(git(workspace.repoPath, ["rev-parse", "HEAD"])).toBe(head);
      expect(git(workspace.repoPath, ["ls-files", "--stage"])).toBe(index);
    });

    test("shows real staged, working, rename and merge-conflict status with deleted-directory hints", async ({
      page,
      withWorkspace,
    }, info) => {
      const workspace = await withWorkspace({ prefix: "files-git-kinds-" });
      const cwd = workspace.repoPath;
      await commitFiles(cwd, {
        "changes/working.ts": "working\n",
        "changes/staged.ts": "staged\n",
        "changes/both.ts": "both\n",
        "changes/removed.ts": "removed\n",
        "changes/rename-before.ts": "rename unchanged content\n",
        "changes/conflict.ts": "base\n",
      });
      git(cwd, ["checkout", "-b", "fixture-conflict"]);
      await writeFile(path.join(cwd, "changes/conflict.ts"), "side\n");
      git(cwd, ["add", "--", "changes/conflict.ts"]);
      git(cwd, ["commit", "-m", "Conflict side"]);
      git(cwd, ["checkout", "main"]);
      await writeFile(path.join(cwd, "changes/conflict.ts"), "main\n");
      git(cwd, ["add", "--", "changes/conflict.ts"]);
      git(cwd, ["commit", "-m", "Conflict main"]);
      const merge = spawnSync("git", ["merge", "--no-commit", "--no-ff", "fixture-conflict"], {
        cwd,
        encoding: "utf8",
      });
      expect(merge.error).toBeUndefined();
      expect(merge.status).toBe(1);
      expect(git(cwd, ["diff", "--name-only", "--diff-filter=U"]).trim()).toBe(
        "changes/conflict.ts",
      );
      await appendFile(path.join(cwd, "changes/working.ts"), "working edit\n");
      await appendFile(path.join(cwd, "changes/staged.ts"), "staged edit\n");
      await appendFile(path.join(cwd, "changes/both.ts"), "staged edit\n");
      git(cwd, ["add", "--", "changes/staged.ts", "changes/both.ts"]);
      await appendFile(path.join(cwd, "changes/both.ts"), "working edit\n");
      git(cwd, ["mv", "--", "changes/rename-before.ts", "changes/renamed.ts"]);
      await unlink(path.join(cwd, "changes/removed.ts"));
      await writeFile(path.join(cwd, "changes/new.ts"), "untracked\n");
      const added = "newly-added-file-with-a-long-name-for-a-narrow-files-pane.ts";
      await writeFile(path.join(cwd, "changes", added), "staged addition\n");
      git(cwd, ["add", "--", `changes/${added}`]);
      const before = {
        head: git(cwd, ["rev-parse", "HEAD"]),
        index: git(cwd, ["ls-files", "--stage"]),
        status: git(cwd, ["status", "--porcelain=v1", "-z"]),
        working: git(cwd, ["diff", "--binary"]),
        staged: git(cwd, ["diff", "--cached", "--binary"]),
        conflict: await readFile(path.join(cwd, "changes/conflict.ts"), "utf8"),
      };
      expect(before.status).toContain(" M changes/working.ts\0");
      expect(before.status).toContain("M  changes/staged.ts\0");
      expect(before.status).toContain("MM changes/both.ts\0");
      expect(before.status).toContain("UU changes/conflict.ts\0");
      await workspace.navigateTo();
      await openFileExplorer(page);
      await expectChanged(page, 8);
      await expect(badge(page, "changes")).toHaveText("! 8");
      await expect(badge(page, "changes")).toHaveAccessibleName(/8 changed files.*Conflicted/u);
      await row(page, "changes").click();
      for (const name of ["working.ts", "staged.ts", "both.ts"])
        await expectBadge(page, name, "M", "Modified");
      await expectBadge(page, "renamed.ts", "R", "Renamed");
      await expectBadge(page, "conflict.ts", "!", "Conflicted");
      await expectBadge(page, "new.ts", "?", "Untracked");
      await expectBadge(page, added, "A", "Added");
      // Removed paths remain the existing Changes owner's responsibility. The
      // hint counts one rename destination and the missing deletion once each.
      await expect(row(page, "removed.ts")).toHaveCount(0);
      await expect(row(page, "rename-before.ts")).toHaveCount(0);
      await page.screenshot({ path: info.outputPath(`files-git-${viewport.name}-kinds.png`) });
      expect({
        head: git(cwd, ["rev-parse", "HEAD"]),
        index: git(cwd, ["ls-files", "--stage"]),
        status: git(cwd, ["status", "--porcelain=v1", "-z"]),
        working: git(cwd, ["diff", "--binary"]),
        staged: git(cwd, ["diff", "--cached", "--binary"]),
        conflict: await readFile(path.join(cwd, "changes/conflict.ts"), "utf8"),
      }).toEqual(before);
    });

    test("distinguishes a held real bootstrap from clean status and recovers a real Git read failure", async ({
      page,
      withWorkspace,
    }, info) => {
      const { states: receivedStates } = await observeMetadataStates(page);
      const gate = await installDaemonWebSocketGate(page);
      const workspace = await withWorkspace({ prefix: "files-git-unavailable-" });
      const cwd = workspace.repoPath;
      const indexPath = path.resolve(cwd, git(cwd, ["rev-parse", "--git-path", "index"]).trim());
      const originalIndex = await readFile(indexPath);
      const head = git(cwd, ["rev-parse", "HEAD"]);
      const readme = await readFile(path.join(cwd, "README.md"), "utf8");
      let holding = false;
      try {
        // Corrupt only this fixture's disposable index to provoke an actual
        // read failure; restore its exact bytes even if navigation/assertion fails.
        await writeFile(indexPath, "invalid owned Git fixture index\n");
        gate.holdNextServerMessage(bootstrapType);
        await workspace.navigateTo();
        await openFileExplorer(page);
        await gate.waitForHeldServerMessage(bootstrapType);
        holding = true;
        await expect(state(page)).toContainText("Loading Git status");
        await expect(tree(page).getByTestId(/-git-status$/u)).toHaveCount(0);
        gate.releaseHeldServerMessage(bootstrapType);
        holding = false;
        await expect
          .poll(() => receivedStates.filter((value) => value === "unavailable").length)
          .toBeGreaterThan(0);
        await expect(state(page)).toHaveText("Git status is unavailable. Refresh to try again.");
        await expect(row(page, "README.md")).toBeVisible();
        await expect(tree(page).getByTestId(/-git-status$/u)).toHaveCount(0);
        await page.screenshot({
          path: info.outputPath(`files-git-${viewport.name}-unavailable.png`),
        });
        await writeFile(indexPath, originalIndex);
        await page.getByTestId("files-refresh").filter({ visible: true }).click();
        await expect(state(page)).toHaveText("No Git changes", { timeout: 30_000 });
        await appendFile(path.join(cwd, "README.md"), "known working edit\n");
        await expectChanged(page, 1);
        const failures = receivedStates.filter((value) => value === "unavailable").length;
        await writeFile(indexPath, "invalid owned Git fixture index\n");
        gate.holdNextServerMessage(bootstrapType);
        await page.getByTestId("files-refresh").filter({ visible: true }).click();
        await gate.waitForHeldServerMessage(bootstrapType);
        holding = true;
        gate.releaseHeldServerMessage(bootstrapType);
        holding = false;
        await expect
          .poll(() => receivedStates.filter((value) => value === "unavailable").length)
          .toBeGreaterThan(failures);
        await expect(state(page)).toHaveText(
          "Showing last known Git status. Refresh when connected.",
        );
        await expectBadge(page, "README.md", "M", "Modified; last known Git status");
        await page.screenshot({ path: info.outputPath(`files-git-${viewport.name}-stale.png`) });
        await writeFile(indexPath, originalIndex);
        await page.getByTestId("files-refresh").filter({ visible: true }).click();
        await expectChanged(page, 1);
        await openFileFromExplorer(page, "README.md");
        if (viewport.name === "compact") await expect(sheet(page, "README.md")).toBeVisible();
        else await expectFileTabOpen(page, "README.md");
        expect(await readFile(indexPath)).toEqual(originalIndex);
        expect(git(cwd, ["rev-parse", "HEAD"])).toBe(head);
        expect(await readFile(path.join(cwd, "README.md"), "utf8")).toBe(
          `${readme}known working edit\n`,
        );
      } finally {
        await writeFile(indexPath, originalIndex);
        if (holding) gate.releaseHeldServerMessage(bootstrapType);
      }
    });

    test("keeps an unsaved conflict draft through metadata updates and a genuine reconnect", async ({
      page,
      withWorkspace,
    }, info) => {
      const gate = await installDaemonWebSocketGate(page);
      const workspace = await withWorkspace({ prefix: "files-git-draft-" });
      const cwd = workspace.repoPath;
      await commitFiles(cwd, {
        "draft.ts": "const original = 1;\n",
        "second.ts": "const second = 1;\n",
      });
      const head = git(cwd, ["rev-parse", "HEAD"]);
      const index = git(cwd, ["ls-files", "--stage"]);
      await workspace.navigateTo();
      await openFileExplorer(page);
      await expect(state(page)).toHaveText("No Git changes", { timeout: 30_000 });
      await openFileFromExplorer(page, "draft.ts");
      await expect(editor(page)).toBeVisible();
      gate.holdNextClientRequest("fs.file.write.request");
      await editor(page).fill("const retainedDraft = 2;\n");
      await gate.waitForHeldClientRequest();
      await writeFile(path.join(cwd, "draft.ts"), "const external = 3;\n");
      await gate.waitForFileUpdate("draft.ts", "ready");
      // Releasing the real stale-version write exercises the existing editor's
      // conflict guard, leaving a durable unsaved draft rather than racing autosave.
      gate.releaseHeldClientRequest();
      await expect(page.getByTestId("file-conflict-alert").filter({ visible: true })).toBeVisible();
      await expect(editor(page)).toContainText("const retainedDraft = 2;");
      await openFileExplorer(page);
      await expectChanged(page, 1);
      await expectBadge(page, "draft.ts", "M", "Modified");
      const beforeReconnect = gate.getClientRequestCount(subscribeType);
      try {
        await gate.drop();
        await gate.waitForBlockedConnection();
        // Depending on the existing connection epoch owner, retained metadata is
        // labeled last known or cleared into offline; neither is reported clean.
        await expect(state(page)).toHaveText(
          /last known Git status|Git status is unavailable while this computer is offline/u,
        );
        if (await badge(page, "draft.ts").count()) {
          await expect(badge(page, "draft.ts")).toHaveAccessibleName(
            "Modified; last known Git status",
          );
        }
        await appendFile(path.join(cwd, "second.ts"), "// offline edit\n");
        gate.holdNextServerMessage(bootstrapType);
        gate.restore();
        await gate.waitForHeldServerMessage(bootstrapType);
        expect(gate.getClientRequestCount(subscribeType)).toBeGreaterThan(beforeReconnect);
        await expect(state(page)).not.toHaveText("No Git changes");
        gate.releaseHeldServerMessage(bootstrapType);
        await expectChanged(page, 2);
        await expectBadge(page, "second.ts", "M", "Modified");
        // A phone's sheet stays over Files throughout, and closing it would discard the draft.
        if (viewport.name === "desktop") await openFileFromExplorer(page, "draft.ts");
        else await expect(sheet(page, "draft.ts")).toBeVisible();
        await expect(editor(page)).toContainText("const retainedDraft = 2;");
        await expect(
          page.getByTestId("file-conflict-alert").filter({ visible: true }),
        ).toBeVisible();
        // Only the tab row, which a phone does not draw, marks an unsaved tab.
        if (viewport.name === "desktop") {
          await expect(
            page
              .getByTestId("workspace-tab-modified-file_draft.ts")
              .filter({ visible: true })
              .first(),
          ).toBeVisible();
        }
        await page.screenshot({
          path: info.outputPath(`files-git-${viewport.name}-reconnected-draft.png`),
        });
        expect(await readFile(path.join(cwd, "draft.ts"), "utf8")).toBe("const external = 3;\n");
        expect(git(cwd, ["rev-parse", "HEAD"])).toBe(head);
        expect(git(cwd, ["ls-files", "--stage"])).toBe(index);
      } finally {
        gate.restore();
      }
    });

    test("isolates badges across real projects and a Git worktree without losing saved edits", async ({
      page,
      withWorkspace,
    }) => {
      const first = await withWorkspace({ prefix: "files-git-first-" });
      const second = await withWorkspace({ prefix: "files-git-second-", worktree: true });
      await appendFile(path.join(first.repoPath, "README.md"), "first project saved edit\n");
      await first.navigateTo();
      await openFileExplorer(page);
      await expectChanged(page, 1);
      await expectBadge(page, "README.md", "M", "Modified");
      await second.navigateTo();
      await openFileExplorer(page);
      await expect(state(page)).toHaveText("No Git changes", { timeout: 30_000 });
      await expect(badge(page, "README.md")).toHaveCount(0);
      await first.navigateTo();
      await openFileExplorer(page);
      await expectChanged(page, 1);
      await expectBadge(page, "README.md", "M", "Modified");
      await page.reload();
      await openFileExplorer(page);
      await expectChanged(page, 1);
      expect(await readFile(path.join(first.repoPath, "README.md"), "utf8")).toContain(
        "first project saved edit",
      );
      expect(git(second.repoPath, ["status", "--porcelain=v1"])).toBe("");
    });
  });
}
