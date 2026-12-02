import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import {
  connectNewWorkspaceDaemonClient,
  fillNewWorkspaceDraft,
  openGlobalNewWorkspaceComposer,
  submitNewWorkspacePrompt,
} from "../support/helpers/new-workspace";
import { waitForNoProjectsInSidebar } from "../support/helpers/workspace-ui";

test("conversation import replaces the explanation and stays centered without losing the draft", async ({
  page,
}, testInfo) => {
  await gotoAppShell(page);
  await openGlobalNewWorkspaceComposer(page);
  const draft = "Keep this idea while importing a conversation";
  await fillNewWorkspaceDraft(page, draft);

  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const button = page.getByTestId("new-workspace-import-session").filter({ visible: true });
    await expect(button).toBeVisible();
    await expect(
      page.getByText("Your app, conversations, and terminals can stay open together.", {
        exact: true,
      }),
    ).toHaveCount(0);
    const offset = await button.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      const footer = element.parentElement!.parentElement!.getBoundingClientRect();
      return Math.abs(bounds.x + bounds.width / 2 - (footer.x + footer.width / 2));
    });
    expect(offset).toBeLessThanOrEqual(2);
    await page.screenshot({ path: testInfo.outputPath(`import-footer-${width}.png`) });
    await button.click();
    await expect(page.getByTestId("import-session-sheet")).toBeVisible();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(page.getByTestId("import-session-sheet")).toBeHidden();
    await expect(page.getByRole("textbox", { name: "Message agent..." })).toHaveValue(draft);
  }
});

test("Just Chat opens each agent once in the shared Chats workspace", async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  const client = await connectNewWorkspaceDaemonClient();
  let projectId: string | undefined;
  try {
    await gotoAppShell(page);
    await waitForNoProjectsInSidebar(page);
    let workspaceId: string | undefined;
    for (let count = 1; count <= 2; count++) {
      await openGlobalNewWorkspaceComposer(page);
      await page.getByTestId("new-workspace-project-picker-trigger").click();
      await page.getByText("No workspace — just chat", { exact: true }).click();
      await submitNewWorkspacePrompt(page, `Just Chat regression ${count}`);
      await expect(page).toHaveURL(/\/workspace\//);
      await expect(page.getByTestId("workspace-header-title")).toHaveText("Chats");
      const workspaces = (await client.fetchWorkspaces()).entries.filter(
        (workspace) => workspace.name === "Chats",
      );
      expect(workspaces).toHaveLength(1);
      projectId = workspaces[0].projectId;
      if (workspaceId) expect(workspaces[0].id).toBe(workspaceId);
      workspaceId = workspaces[0].id;
      await expect
        .poll(
          async () =>
            (await client.fetchAgents({ scope: "active" })).entries.filter(
              ({ agent }) => agent.workspaceId === workspaceId,
            ).length,
        )
        .toBe(count);
      await expect(page.getByTestId(/^workspace-tab-agent_/).filter({ visible: true })).toHaveCount(
        count,
      );
      await expect(
        page.getByText("Workspace creation returned no agent", { exact: true }),
      ).toHaveCount(0);
    }
    await page.screenshot({ path: testInfo.outputPath("chats-desktop.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId("workspace-header-title")).toHaveText("Chats");
    await expect(page.getByTestId("message-input-root").filter({ visible: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("chats-compact.png") });
  } finally {
    try {
      if (projectId) await client.removeProject(projectId);
    } finally {
      await client.close();
    }
  }
});
