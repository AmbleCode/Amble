// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { expect, test } from "../support/fixtures";
import { clickNewChat } from "../support/helpers/launcher";
import { expectComposerVisible } from "../support/helpers/composer";
import { expectAgentIdle } from "../support/helpers/agent-stream";
import {
  openAttachmentMenu,
  expectAttachmentSheetRowsOnTitleRail,
  openGithubPickerFromMenu,
  attachImageFromMenu,
  expectAttachmentPill,
  removeAttachmentPill,
  openImageLightbox,
  closeImageLightbox,
  pressInterruptShortcut,
  blurComposerInput,
  expectComposerDraft,
  expectComposerDisabled,
  expectComposerEditable,
  expectComposerFocused,
  expectComposerNotFocused,
  expectAttachButtonDisabled,
  fillComposerDraft,
  dropFileOnComposer,
  pasteFilesIntoComposer,
  pasteClipboardIntoComposer,
  sendDraftToQueue,
  expectQueuedMessageButton,
  startRunningMockAgent,
  selectGithubOption,
  expectGithubAttachmentPill,
  openGithubWorkspace,
} from "../support/helpers/composer";
import {
  delayBrowserAgentCreatedStatus,
  openNewWorkspaceComposer,
} from "../support/helpers/new-workspace";
import { gotoAppShell } from "../support/helpers/app";
import {
  waitForSidebarHydration,
  switchWorkspaceViaSidebar,
} from "../support/helpers/workspace-ui";
import { seedWorkspace } from "../support/helpers/seed-client";
import { hasGithubAuth, createTempGithubRepo } from "../support/helpers/github-fixtures";
import { getServerId } from "../support/helpers/server-id";
import { openFileExplorer } from "../support/helpers/file-explorer";
import { attachFileFromMenu, controlFileUploadCompletion } from "../support/helpers/composer";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { connectDaemonClient } from "../support/helpers/daemon-client-loader";
import { seedMockAgentWorkspace, openAgentRoute } from "../support/helpers/mock-agent";
import { samplePdf } from "../../src/file-pane/pdf-preview/fixtures";

const MINIMAL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

const TEST_IMAGE = { name: "test.png", mimeType: "image/png", buffer: MINIMAL_PNG };
const TEST_JSON = {
  name: "config.json",
  mimeType: "application/json",
  buffer: Buffer.from(JSON.stringify({ composer: "drop" })),
};

test.describe("Composer attachments", () => {
  test("opens a PDF sent by another client live and after reload", async ({ page }) => {
    const workspace = await seedMockAgentWorkspace({
      repoPrefix: "sent-pdf-",
      title: "Sent PDF attachment",
    });
    const sender = await connectDaemonClient<DaemonClient>({ clientIdPrefix: "pdf-sender" });
    try {
      await openAgentRoute(page, workspace);
      await expectComposerVisible(page);
      const upload = await sender.uploadFile({
        fileName: "sent-report.PDF",
        mimeType: "application/pdf",
        bytes: Buffer.from(samplePdf, "base64"),
      });
      expect(upload.error).toBeNull();
      if (!upload.file) throw new Error("Expected uploaded PDF");
      await sender.sendAgentMessage(workspace.agentId, "Read the sent PDF", {
        attachments: [upload.file],
      });
      await workspace.client.waitForFinish(workspace.agentId, 30_000);
      const attachment = page
        .getByTestId("user-message")
        .filter({ hasText: "Read the sent PDF" })
        .getByRole("button", { name: "Open sent-report.PDF", exact: true });
      const reader = page.frameLocator('[data-testid="file-pdf-preview"]');
      await attachment.click();
      await expect(reader.getByText("First PDF page", { exact: true })).toBeVisible();
      await reader.getByRole("button", { name: "Next page" }).click();
      await expect(reader.getByText("Second PDF page", { exact: true })).toBeVisible();
      await page.reload();
      await openAgentRoute(page, workspace);
      await expectComposerVisible(page);
      await attachment.click();
      await expect(reader.getByText("First PDF page", { exact: true })).toBeVisible();
      // A PDF saves itself from the reader's own menu, not from a second button around it.
      await reader.getByRole("button", { name: "Options", exact: true }).click();
      await expect(reader.getByRole("menuitem", { name: "Download", exact: true })).toBeEnabled();
    } finally {
      await sender.close();
      await workspace.cleanup();
    }
  });

  test("shows remote message attachments live and after reload", async ({ page }) => {
    const workspace = await seedMockAgentWorkspace({
      repoPrefix: "remote-attachments-",
      title: "Remote attachments",
    });
    const sender = await connectDaemonClient<DaemonClient>({ clientIdPrefix: "attachment-sender" });
    try {
      await openAgentRoute(page, workspace);
      await expectComposerVisible(page);
      const upload = await sender.uploadFile({
        fileName: TEST_JSON.name,
        mimeType: TEST_JSON.mimeType,
        bytes: TEST_JSON.buffer,
      });
      expect(upload.error).toBeNull();
      if (!upload.file) throw new Error("Expected uploaded attachment");
      const attachments = [
        upload.file,
        {
          type: "text" as const,
          mimeType: "text/plain" as const,
          title: "remote-context.txt",
          text: "Remote context",
        },
      ];
      await sender.sendAgentMessage(workspace.agentId, "Read these remote attachments", {
        attachments,
      });
      const row = page
        .getByTestId("user-message")
        .filter({ hasText: "Read these remote attachments" });
      await expect(row.getByText(TEST_JSON.name, { exact: true })).toBeVisible();
      await expect(row.getByText("remote-context.txt", { exact: true })).toBeVisible();
      await workspace.client.waitForFinish(workspace.agentId, 30_000);

      await sender.sendAgentMessage(workspace.agentId, "", { attachments });
      await expect(
        page.getByTestId("user-message").filter({ hasText: TEST_JSON.name }),
      ).toHaveCount(2);
      await workspace.client.waitForFinish(workspace.agentId, 30_000);
      await page.reload();
      // The reload starts the app again; wait for the workspace before timing the composer.
      await expect(
        page.getByTestId("workspace-header-title").filter({ visible: true }).first(),
      ).toBeVisible();
      await expectComposerVisible(page);
      await expect(row.getByText(TEST_JSON.name, { exact: true })).toBeVisible();
      await expect(
        page.getByTestId("user-message").filter({ hasText: "remote-context.txt" }),
      ).toHaveCount(2);
    } finally {
      await sender.close();
      await workspace.cleanup();
    }
  });

  test("pasting copied document text keeps the text and attaches its image", async ({
    page,
    withWorkspace,
  }) => {
    const workspace = await withWorkspace({ prefix: "paste-document-" });
    await workspace.navigateTo();
    await clickNewChat(page);
    await expectComposerVisible(page);
    const text = "Copied paragraph with 한글.\nSecond line.";

    await pasteClipboardIntoComposer({
      page,
      text,
      html: "<p>Copied paragraph with 한글.</p><p>Second line.</p>",
      png: MINIMAL_PNG,
    });

    await expectComposerDraft(page, text);
    await expectAttachmentPill(page, "composer-image-attachment-pill");
  });

  test("pasting an image without text attaches it and leaves the draft empty", async ({
    page,
    withWorkspace,
  }) => {
    const workspace = await withWorkspace({ prefix: "paste-image-" });
    await workspace.navigateTo();
    await clickNewChat(page);
    await expectComposerVisible(page);

    await pasteClipboardIntoComposer({ page, png: MINIMAL_PNG });

    await expectAttachmentPill(page, "composer-image-attachment-pill");
    await expectComposerDraft(page, "");
  });

  test("selected file shows a loading attachment until upload is acknowledged", async ({
    page,
    withWorkspace,
  }) => {
    const upload = await controlFileUploadCompletion(page);
    const workspace = await withWorkspace({ prefix: "attach-upload-pending-" });
    await workspace.navigateTo();
    await clickNewChat(page);
    await expectComposerVisible(page);

    upload.hold();
    await attachFileFromMenu(page, TEST_JSON);
    await upload.waitForUpload();

    const pending = page.getByTestId("composer-pending-file-attachment");
    await expect(pending).toContainText(TEST_JSON.name);
    await expect(pending.getByRole("progressbar")).toBeVisible();
    await expect(page.getByTestId("composer-file-attachment-pill")).toHaveCount(0);

    upload.complete();
    await expect(pending).toHaveCount(0);
    await expect(page.getByTestId("composer-file-attachment-pill")).toContainText(TEST_JSON.name);
    await expectComposerEditable(page);
  });

  test("compact Plus menu aligns attachment rows with its sheet title", async ({
    page,
    withWorkspace,
  }) => {
    test.setTimeout(60_000);
    const workspace = await withWorkspace({ prefix: "attach-sheet-rails-" });
    await workspace.navigateTo();
    await clickNewChat(page);
    await expectComposerVisible(page);
    await page.setViewportSize({ width: 390, height: 844 });

    await openAttachmentMenu(page);

    await expectAttachmentSheetRowsOnTitleRail(page);
  });

  test("GitHub combobox does not render until the picker is opened", async ({
    page,
    withWorkspace,
  }) => {
    test.setTimeout(60_000);
    const workspace = await withWorkspace({ prefix: "attach-gh-lazy-" });
    await workspace.navigateTo();
    await clickNewChat(page);
    await expectComposerVisible(page);

    await expect(page.getByTestId("combobox-desktop-container")).not.toBeVisible();

    await openGithubPickerFromMenu(page);

    await expect(page.getByPlaceholder("Search issues and PRs...")).toBeVisible({ timeout: 5_000 });
    await expect(
      page.getByTestId("combobox-empty-text").or(page.getByText("Searching...")),
    ).toBeVisible({ timeout: 10_000 });
  });

  test("attaches an issue and a pull request from the repository picker", async ({ page }) => {
    test.setTimeout(120_000);
    if (!hasGithubAuth()) {
      test.skip(true, "GitHub auth not available in this environment");
    }
    const ghRepo = await createTempGithubRepo({
      category: "attachments",
      issues: [{ title: "fix: attachment issue" }],
      prs: [{ title: "feat: attachment pull request", state: "open" }],
    });
    const handle = await openGithubWorkspace(page, ghRepo.prs[0].localPath);
    try {
      await clickNewChat(page);
      await expectComposerVisible(page);
      // Choose from the repository list. Newly created repositories are not
      // necessarily available in GitHub's separate text-search index yet.
      await selectGithubOption(page, "", `issue:${ghRepo.issues[0].number}`);
      await expectGithubAttachmentPill(page, ghRepo.issues[0]);
      await selectGithubOption(page, "", `change_request:${ghRepo.prs[0].number}`);
      await expectGithubAttachmentPill(page, ghRepo.prs[0]);
      await expectGithubAttachmentPill(page, ghRepo.issues[0]);
    } finally {
      await handle.cleanup();
      await ghRepo.cleanup();
    }
  });

  test("pasting a non-image file attaches it without replacing the draft", async ({
    page,
    withWorkspace,
  }) => {
    const workspace = await withWorkspace({ prefix: "attach-clipboard-file-" });
    await workspace.navigateTo();
    await clickNewChat(page);
    await expectComposerVisible(page);
    await fillComposerDraft(page, "Review this configuration");

    const file = { ...TEST_JSON, name: "pasted-config.json" };
    expect(await pasteFilesIntoComposer(page, [file])).toBe(true);
    await expect(page.getByRole("button", { name: file.name, exact: true })).toHaveCount(1);
    await expectComposerDraft(page, "Review this configuration");
  });

  test("attaches files from the menu, clipboard, and drag and drop", async ({
    page,
    withWorkspace,
  }) => {
    test.setTimeout(60_000);
    const workspace = await withWorkspace({ prefix: "attach-lightbox-" });
    await workspace.navigateTo();
    await clickNewChat(page);
    await expectComposerVisible(page);

    await test.step("open the available attachment choices", async () => {
      await openAttachmentMenu(page);
      await expect(page.getByTestId("message-input-attachment-menu-item-image")).toBeVisible();
      await expect(page.getByTestId("message-input-attachment-menu-item-github")).toBeVisible();
      await page.keyboard.press("Escape");
    });

    await attachImageFromMenu(page, TEST_IMAGE);
    await expectAttachmentPill(page, "composer-image-attachment-pill");

    await openImageLightbox(page);
    await closeImageLightbox(page);

    await test.step("remove the image and attach a dropped file", async () => {
      await removeAttachmentPill(page, "composer-image-attachment-pill", "Remove image attachment");
      await expect(page.getByTestId("composer-image-attachment-pill")).toHaveCount(0);
      await blurComposerInput(page);
      await expectComposerNotFocused(page);
      await dropFileOnComposer(page, TEST_JSON);
      await expectAttachmentPill(page, "composer-file-attachment-pill");
      await expectComposerFocused(page);
    });

    await test.step("paste a Markdown file into the composer", async () => {
      const file = {
        name: "notes.md",
        mimeType: "text/markdown",
        buffer: Buffer.from("# Clipboard notes"),
      };
      const handled = await pasteFilesIntoComposer(page, [file]);
      await expect(page.getByText(file.name, { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: file.name, exact: true })).toBeVisible();
      expect(handled).toBe(true);
      await expectComposerDraft(page, "");
    });

    await test.step("dropping an image focuses the composer", async () => {
      await blurComposerInput(page);
      await expectComposerNotFocused(page);
      await dropFileOnComposer(page, TEST_IMAGE);
      await expectAttachmentPill(page, "composer-image-attachment-pill");
      await expectComposerFocused(page);
    });

    await test.step("paste a file and an image together", async () => {
      await removeAttachmentPill(page, "composer-image-attachment-pill", "Remove image attachment");
      await expect(page.getByTestId("composer-image-attachment-pill")).toHaveCount(0);
      const file = { ...TEST_JSON, name: "clipboard.json" };
      await pasteFilesIntoComposer(page, [file, TEST_IMAGE]);
      await expect(page.getByRole("button", { name: file.name, exact: true })).toBeVisible();
      await expectAttachmentPill(page, "composer-image-attachment-pill");
    });
  });

  test("dropped JSON file renders as a file attachment in New Workspace", async ({ page }) => {
    test.setTimeout(120_000);
    const workspace = await seedWorkspace({ repoPrefix: "attach-drop-new-workspace-" });

    try {
      await gotoAppShell(page);
      await waitForSidebarHydration(page);
      await switchWorkspaceViaSidebar({
        page,
        serverId: getServerId(),
        workspaceId: workspace.workspaceId,
      });

      await openNewWorkspaceComposer(page, {
        projectKey: workspace.projectKey,
        projectDisplayName: workspace.projectDisplayName,
      });

      await blurComposerInput(page);
      await expectComposerNotFocused(page);
      await dropFileOnComposer(page, TEST_JSON);

      await expectAttachmentPill(page, "composer-file-attachment-pill");
      await expectComposerFocused(page);
    } finally {
      await workspace.cleanup();
    }
  });

  test("submitting while agent is running queues the message and clears the draft", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const agent = await startRunningMockAgent(page, {
      prefix: "attach-queue-",
      model: "one-minute-stream",
      prompt: "Stay running for queue test.",
    });
    try {
      await fillComposerDraft(page, "queued draft text");
      await sendDraftToQueue(page);

      await expectQueuedMessageButton(page);
      await expectComposerDraft(page, "");
    } finally {
      await agent.cleanup();
    }
  });

  test("Escape interrupt cancels the running agent and preserves composer draft", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const agent = await startRunningMockAgent(page, {
      prefix: "attach-interrupt-",
      model: "ten-second-stream",
      prompt: "Stay running for interrupt test.",
    });
    try {
      await fillComposerDraft(page, "preserve me");
      await pressInterruptShortcut(page);

      await expectAgentIdle(page, 15_000);
      await expectComposerDraft(page, "preserve me");
    } finally {
      await agent.cleanup();
    }
  });

  test("Escape cancels file creation without interrupting the running agent", async ({ page }) => {
    test.setTimeout(120_000);
    const agent = await startRunningMockAgent(page, {
      prefix: "file-create-escape-",
      model: "one-minute-stream",
      prompt: "Stay running while a file draft is cancelled.",
    });
    try {
      await openFileExplorer(page);
      await page.getByTestId("files-new-file").click();
      const nameInput = page.getByTestId("file-explorer-name-input");
      await expect(nameInput).toBeVisible();

      await nameInput.press("Escape");

      await expect(nameInput).toBeHidden();
      await expect(page.getByRole("button", { name: /stop|cancel/i }).first()).toBeVisible();
    } finally {
      await agent.cleanup();
    }
  });

  test("composer is locked while new workspace agent is being created", async ({ page }) => {
    test.setTimeout(120_000);
    const serverId = getServerId();

    const agentCreatedDelay = await delayBrowserAgentCreatedStatus(page);
    const workspace = await seedWorkspace({ repoPrefix: "attach-lock-" });

    try {
      await gotoAppShell(page);
      await waitForSidebarHydration(page);
      await switchWorkspaceViaSidebar({
        page,
        serverId,
        workspaceId: workspace.workspaceId,
      });

      await openNewWorkspaceComposer(page, {
        projectKey: workspace.projectKey,
        projectDisplayName: workspace.projectDisplayName,
      });
      await fillComposerDraft(page, "lock test prompt");
      const createButton = page
        .getByTestId("message-input-root")
        .getByRole("button", { name: "Create" });
      await expect(createButton).toBeVisible({ timeout: 30_000 });
      await createButton.click();

      await agentCreatedDelay.waitForCreateRequest();
      await agentCreatedDelay.waitForDelayedCreatedStatus();

      await expectComposerDisabled(page);
      await expectAttachButtonDisabled(page);

      agentCreatedDelay.release();

      await expectComposerEditable(page);
    } finally {
      agentCreatedDelay.release();
      await workspace.cleanup();
    }
  });
});
