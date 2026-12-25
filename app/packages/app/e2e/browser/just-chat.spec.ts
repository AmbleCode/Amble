import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import {
  connectNewWorkspaceDaemonClient,
  fillNewWorkspaceDraft,
  openGlobalNewWorkspaceComposer,
} from "../support/helpers/new-workspace";
import { waitForNoProjectsInSidebar } from "../support/helpers/workspace-ui";

test("conversation import replaces the explanation and stays aligned without losing the draft", async ({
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
    // Wide: a pill under the composer, border on border. Compact: a button at the header's right.
    await expect(async () => {
      const pill = (await button.boundingBox())!;
      const composer = (await page
        .getByTestId("message-input-root")
        .filter({ visible: true })
        .boundingBox())!;
      if (width === 1280) {
        expect(Math.abs(pill.x - composer.x)).toBeLessThanOrEqual(2);
        expect(pill.y).toBeGreaterThanOrEqual(composer.y + composer.height);
      } else {
        expect(pill.y + pill.height).toBeLessThanOrEqual(64);
        expect(width - (pill.x + pill.width)).toBeGreaterThanOrEqual(0);
        expect(width - (pill.x + pill.width)).toBeLessThanOrEqual(24);
      }
    }).toPass();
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
    // Startup lands on the New workspace screen; the empty Library is its own page.
    await page.goto("/open-project");
    await waitForNoProjectsInSidebar(page);
    let workspaceId: string | undefined;
    for (let count = 1; count <= 2; count++) {
      if (count === 1) {
        // Just chat is the Library composer's own default (as in 0.2.5); the New workspace
        // screen always needs a workspace.
        const composer = page.getByTestId("library-chat-composer");
        await composer
          .getByRole("textbox", { name: "Message agent..." })
          .fill("Just Chat regression 1");
        await composer.getByRole("button", { name: "Send message", exact: true }).click();
      } else {
        // The Library composer leaves once a chat exists, so the second chat makes the same
        // host request directly and must land in the same Chats workspace.
        await client.createWorkspace({
          source: { kind: "chat" },
          idempotencyKey: "just-chat-regression-2",
          agent: { provider: "mock", model: "e2e-fast-stream", initialPrompt: "Regression 2" },
        });
      }
      await expect(page).toHaveURL(/\/workspace\//);
      await expect(page.getByTestId("workspace-header-title")).toHaveText("Chats");
      const workspaces = (await client.fetchWorkspaces()).entries.filter(
        (workspace) => workspace.name === "Chats",
      );
      expect(workspaces).toHaveLength(1);
      projectId = workspaces[0].projectId ?? undefined;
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
