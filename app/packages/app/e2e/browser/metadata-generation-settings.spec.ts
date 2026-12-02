// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { expect, test, type Page } from "../support/fixtures";
import { gotoAppShell, openSettings } from "../support/helpers/app";
import { getServerId } from "../support/helpers/server-id";
import { connectNewWorkspaceDaemonClient } from "../support/helpers/new-workspace";
import { expectSettingsHeader, openHostSection } from "../support/helpers/settings";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";

async function enterMetadataOwner(page: Page) {
  // The AI page keeps its tab/disclosure as local state; after a reload it seeds Connections, so
  // re-enter Agent software -> Metadata visibly before asserting.
  const info = page.getByTestId("metadata-generation-settings-info");
  if (await info.isVisible().catch(() => false)) return;
  const chooser = page.getByTestId("ai-agents-page-chooser");
  if (await chooser.isVisible().catch(() => false)) {
    await chooser.click();
    await page.getByTestId("ai-agents-chooser-agentSoftware").click();
  } else {
    await page.getByTestId("ai-agents-tab-agentSoftware").click();
  }
  const toggle = page.getByTestId("ai-agents-disclosure-metadata-toggle");
  await expect(toggle).toBeVisible({ timeout: 30_000 });
  await toggle.click();
  await expect(info).toBeVisible({ timeout: 30_000 });
}

async function openMetadataGenerationSettings(page: Page) {
  const serverId = getServerId();
  await gotoAppShell(page);
  await openSettings(page);
  // The legacy metadata slug resolves to the consolidated AI & agents destination; the metadata
  // owner lives behind the Agent software Metadata disclosure.
  await openHostSection(page, serverId, "workspaces");
  await expectSettingsHeader(page, "AI & Agents");
  await enterMetadataOwner(page);
}

/** Pick a model inside the picker dialog (provider rows elsewhere share the same labels). */
async function pickMetadataModel(page: Page, label: string) {
  const dialog = page.getByRole("dialog");
  if ((await dialog.count()) > 0) {
    await dialog.getByText(label, { exact: true }).click();
    return;
  }
  await page.getByText(label, { exact: true }).last().click();
}

async function openManualMetadataModelPicker(page: Page) {
  await page.getByRole("button", { name: "Manual", exact: true }).click();
  await page.getByRole("button", { name: /Select model/ }).click();
}

test("chooses a metadata model and can return to automatic selection", async ({
  page,
}, testInfo) => {
  await openMetadataGenerationSettings(page);

  // The section explains itself through the header's info tooltip, not a paragraph.
  await expect(page.getByTestId("metadata-generation-settings-info")).toHaveAccessibleName(
    "About Metadata Generation",
  );
  await expect(page.getByRole("button", { name: "Automatic", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.screenshot({
    path: testInfo.outputPath("metadata-automatic.png"),
    fullPage: true,
  });

  await openManualMetadataModelPicker(page);
  // The picker is provider-first: choose the provider, then its model (both scoped to the dialog).
  await pickMetadataModel(page, "Mock Load Test");
  await expect(
    page.getByRole("dialog").getByText("Ten second stream", { exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "../../../output/ui-main-20260921/settings-round-3/current/metadata-picker-1280.png",
  });
  await pickMetadataModel(page, "Ten second stream");

  await expect(page.getByRole("button", { name: /Ten second stream/ })).toBeVisible();
  await page.reload();
  await enterMetadataOwner(page);
  await expect(page.getByRole("button", { name: "Manual", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("button", { name: /Ten second stream/ })).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("metadata-manual-persisted.png"),
    fullPage: true,
  });

  await page.getByRole("button", { name: "Automatic", exact: true }).click();
  await page.reload();
  await enterMetadataOwner(page);

  await expect(page.getByRole("button", { name: "Automatic", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("button", { name: /Ten second stream/ })).toHaveCount(0);
});

test("the legacy /metadata deep link opens the actual metadata owner", async ({ page }) => {
  const serverId = getServerId();
  await gotoAppShell(page);
  await openSettings(page);
  // Direct legacy route (not the consolidated helper) must open the Metadata owner.
  await page.goto(buildSettingsHostSectionRoute(serverId, "workspaces"));
  await expect(page.getByTestId("metadata-generation-settings-info")).toBeVisible({
    timeout: 30_000,
  });
});

test("replaces only the first configured metadata model", async ({ page }) => {
  const client = await connectNewWorkspaceDaemonClient({ ownProjects: false });
  const previousConfig = await client.getDaemonConfig();

  try {
    await client.patchDaemonConfig({
      metadataGeneration: {
        providers: [
          { provider: "mock", model: "five-minute-stream" },
          { provider: "mock", model: "thirty-minute-stream" },
        ],
      },
    });
    await openMetadataGenerationSettings(page);

    await expect(page.getByRole("button", { name: "Manual", exact: true })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await openManualMetadataModelPicker(page);
    await pickMetadataModel(page, "Ten second stream");

    await expect
      .poll(async () => (await client.getDaemonConfig()).config.metadataGeneration.providers)
      .toEqual([
        { provider: "mock", model: "ten-second-stream" },
        { provider: "mock", model: "thirty-minute-stream" },
      ]);
  } finally {
    try {
      await client.patchDaemonConfig({
        metadataGeneration: {
          providers: previousConfig.config.metadataGeneration.providers,
        },
      });
    } finally {
      await client.close().catch(() => undefined);
    }
  }
});

test("saves and clears host-wide metadata instructions without overwriting providers", async ({
  page,
}, testInfo) => {
  const client = await connectNewWorkspaceDaemonClient({ ownProjects: false });
  const previousConfig = await client.getDaemonConfig();

  try {
    await client.patchDaemonConfig({
      metadataGeneration: {
        providers: [{ provider: "mock", model: "ten-second-stream" }],
        instructions: "",
      },
    });
    await openMetadataGenerationSettings(page);

    const instructionsRow = page.getByTestId("metadata-generation-instructions-row");
    await expect(instructionsRow).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath("metadata-instructions-tucked-empty.png"),
      fullPage: true,
    });

    await instructionsRow.click();

    const instructionsSheet = page.getByTestId("metadata-generation-instructions-sheet");
    const instructionsInput = page.getByTestId("metadata-generation-instructions-input");
    const saveButton = page.getByTestId("metadata-generation-instructions-save");

    await expect(instructionsSheet).toBeVisible();
    await expect(saveButton).toBeDisabled();
    await page.screenshot({
      path: testInfo.outputPath("metadata-instructions-sheet-empty.png"),
      fullPage: true,
      animations: "disabled",
    });

    await instructionsInput.fill("Write in Simplified Chinese. Do not use em dashes.");
    await expect(saveButton).toBeEnabled();
    await saveButton.click();

    await expect(instructionsSheet).toHaveCount(0);
    await expect
      .poll(async () => (await client.getDaemonConfig()).config.metadataGeneration)
      .toEqual({
        providers: [{ provider: "mock", model: "ten-second-stream" }],
        instructions: "Write in Simplified Chinese. Do not use em dashes.",
      });

    await page.reload();
    await expect(
      page
        .getByTestId("metadata-generation-instructions-row")
        .getByText("Write in Simplified Chinese. Do not use em dashes."),
    ).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath("metadata-instructions-tucked-saved.png"),
      fullPage: true,
    });

    // Verify compact layout keeps the tucked row and bottom sheet clean.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId("metadata-generation-instructions-row")).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath("metadata-instructions-compact-row.png"),
      fullPage: true,
    });
    await page.getByTestId("metadata-generation-instructions-row").click();
    await expect(page.getByTestId("metadata-generation-instructions-input")).toHaveValue(
      "Write in Simplified Chinese. Do not use em dashes.",
    );
    await page.screenshot({
      path: testInfo.outputPath("metadata-instructions-compact-sheet.png"),
      fullPage: true,
    });

    await page.getByTestId("metadata-generation-instructions-input").fill("");
    await expect(page.getByTestId("metadata-generation-instructions-save")).toBeEnabled();
    await page.getByTestId("metadata-generation-instructions-save").click();

    await expect(page.getByTestId("metadata-generation-instructions-sheet")).toHaveCount(0);
    await expect
      .poll(async () => (await client.getDaemonConfig()).config.metadataGeneration)
      .toEqual({
        providers: [{ provider: "mock", model: "ten-second-stream" }],
      });
  } finally {
    try {
      await client.patchDaemonConfig({
        metadataGeneration: {
          providers: previousConfig.config.metadataGeneration.providers,
          instructions: previousConfig.config.metadataGeneration.instructions ?? "",
        },
      });
    } finally {
      await client.close().catch(() => undefined);
    }
  }
});
