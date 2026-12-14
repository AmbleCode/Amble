import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "../support/fixtures";
import {
  expectFileTabOpen,
  openFileExplorer,
  openFileFromExplorer,
} from "../support/helpers/file-explorer";
import { openSettingsSection } from "../support/helpers/settings";
import { installDaemonWebSocketGate } from "../support/helpers/daemon-websocket-gate";
import { setupModal } from "../support/helpers/onboarding";
import { openSidebarSettings } from "../support/helpers/quick-access";

test("file title retires across Settings and guide while its tab and unsaved draft survive", async ({
  page,
  withWorkspace,
}, testInfo) => {
  const gate = await installDaemonWebSocketGate(page);
  const workspace = await withWorkspace({ prefix: "document-title-" });
  const name = "title-retained.txt";
  const file = path.join(workspace.repoPath, name);
  const initial = "Source opened before the owned external revision change\n";
  const saved = "Saved source before navigation\n";
  const draft = "Keep this unsaved source draft across Settings and the guide\n";
  await writeFile(file, initial);
  await page.setViewportSize({ width: 1280, height: 800 });
  await workspace.navigateTo();
  const workspaceUrl = page.url();
  await openFileExplorer(page);
  await openFileFromExplorer(page, name);
  await expectFileTabOpen(page, name);
  const editor = page
    .getByTestId("file-source-editor")
    .filter({ visible: true })
    .locator(".cm-content");
  await expect(editor).toBeVisible();
  await expect(page).toHaveTitle(name);
  await expect(editor).toHaveText(initial.trim());
  await gate.waitForFileSubscription(name);
  gate.holdNextClientRequest("fs.file.write.request");
  await editor.fill(draft);
  await gate.waitForHeldClientRequest();
  // Keep the real autosave revision stale while only this owned fixture file changes.
  // The released request must reach the normal host conflict guard, not save the draft.
  await writeFile(file, saved);
  await gate.waitForFileUpdate(name, "ready");
  gate.releaseHeldClientRequest();
  const conflict = page.getByTestId("file-conflict-alert").filter({ visible: true });
  const modified = page
    .getByTestId(`workspace-tab-modified-file_${name}`)
    .filter({ visible: true })
    .first();
  await expect(conflict).toContainText("Changed on disk");
  await expect(conflict.getByRole("button", { name: "Overwrite", exact: true })).toBeEnabled();
  await expect(modified).toBeVisible();
  await expect(editor).toHaveText(draft.trim());
  expect(await readFile(file, "utf8")).toBe(saved);

  await openSidebarSettings(page);
  await openSettingsSection(page, "about");
  await expect(page).toHaveTitle("Amble");
  await page.getByTestId("product-walkthrough-open").click();
  // The guide is setup, shown as a modal over Settings rather than its own route.
  const guide = setupModal(page);
  await expect(guide).toBeVisible();
  await expect(page).toHaveURL(/\/settings\/about(?:\?|$)/);
  await expect(page).toHaveTitle("Amble");
  const close = guide.getByRole("button", { name: "Skip setup", exact: true });
  await expect(close).toBeVisible();
  await close.focus();
  await expect(close).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath("guide-title.png"), animations: "disabled" });
  await page.keyboard.press("Enter");
  await expect(guide).toHaveCount(0);
  await expect(page).toHaveURL(/\/settings\/about(?:\?|$)/);
  await expect(page).toHaveTitle("Amble");
  await page.getByRole("button", { name: "Back to workspace", exact: true }).click();
  await expect(page).toHaveURL(workspaceUrl);
  await expectFileTabOpen(page, name);
  await expect(editor).toHaveText(draft.trim());
  await expect(page).toHaveTitle(name);
  await expect(conflict).toContainText("Changed on disk");
  await expect(modified).toBeVisible();
  expect(await readFile(file, "utf8")).toBe(saved);
});
