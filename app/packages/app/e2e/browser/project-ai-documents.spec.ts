import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "../support/fixtures";
import { seedWorkspace } from "../support/helpers/seed-client";
import { gotoAppShell } from "../support/helpers/app";
import { openProjectSettings } from "../support/helpers/project-settings";
import { getServerId } from "../support/helpers/server-id";
import { buildProjectsSettingsRoute } from "@/utils/host-routes";

for (const width of [1280, 390]) {
  test(`project AI documents discover, edit and return with project drafts at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const workspace = await seedWorkspace({
      repoPrefix: "ai-documents-",
      repo: {
        paseoConfig: { worktree: { setup: "npm install" } },
        files: [
          { path: "AGENTS.md", content: "# Project instructions\nUse the existing editor.\n" },
          { path: "claude.md", content: "# Claude instructions\n" },
          { path: "packages/mobile/AGENTS.md", content: "# Mobile instructions\n" },
          { path: ".claude/skills/review/SKILL.md", content: "# Review skill\n" },
          { path: ".cursor/rules/style.mdc", content: "# Style rules\n" },
        ],
      },
    });
    try {
      await gotoAppShell(page);
      await page.goto(buildProjectsSettingsRoute(getServerId()));
      await openProjectSettings(page, workspace.projectDisplayName);
      const list = page.getByTestId("project-ai-documents");
      await expect(list.getByRole("button", { name: "Edit AGENTS.md", exact: true })).toBeVisible();
      await expect(list.getByRole("button", { name: "Edit claude.md", exact: true })).toBeVisible();
      await expect(
        list.getByRole("button", { name: "Edit .claude/skills/review/SKILL.md", exact: true }),
      ).toBeVisible();
      // Editing an instruction file must not submit or reset unrelated settings drafts.
      await page.getByTestId("worktree-setup-input").fill("keep this unsaved setup");
      await list.getByTestId("ai-documents-search").fill("mobile");
      await list.scrollIntoViewIfNeeded();
      await page.screenshot({ path: test.info().outputPath(`ai-documents-list-${width}.png`) });
      await list
        .getByRole("button", { name: "Edit packages/mobile/AGENTS.md", exact: true })
        .click();
      const sheet = page.getByTestId("ai-document-editor");
      // A compact sheet puts its test id on the header alone, so scope to the surface that
      // holds the editor: the dialog on a wide screen, the bottom sheet on a phone.
      const surface =
        width >= 900
          ? page.getByRole("dialog")
          : page.getByRole("slider", { name: "Bottom Sheet", exact: true });
      const dialog = surface.filter({ has: page.getByTestId("file-source-editor") });
      const editor = dialog.getByTestId("file-source-editor").locator(".cm-content");
      await expect(editor).toContainText("Mobile instructions");
      await editor.fill("# Updated mobile instructions\nPreserve project scope.\n");
      await expect
        .poll(async () =>
          readFile(path.join(workspace.repoPath, "packages/mobile/AGENTS.md"), "utf8"),
        )
        .toBe("# Updated mobile instructions\nPreserve project scope.\n");
      await expect(dialog.getByText("Saved", { exact: true })).toBeVisible();
      await page.screenshot({ path: test.info().outputPath(`ai-documents-editor-${width}.png`) });
      await dialog.getByRole("button", { name: "Close", exact: true }).last().click();
      await expect(sheet).toHaveCount(0);
      await expect(page.getByTestId("worktree-setup-input")).toHaveValue("keep this unsaved setup");
      await expect(list.getByTestId("ai-documents-search")).toHaveValue("mobile");
      expect(await readFile(path.join(workspace.repoPath, "AGENTS.md"), "utf8")).toContain(
        "Project instructions",
      );
      await list
        .getByRole("button", { name: "Edit packages/mobile/AGENTS.md", exact: true })
        .click();
      await expect(editor).toContainText("Updated mobile instructions");
    } finally {
      await workspace.cleanup();
    }
  });
}
