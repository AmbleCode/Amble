import { test, expect } from "../support/fixtures";
import { buildHostAgentDetailRoute } from "@/utils/host-routes";
import { getServerId } from "../support/helpers/server-id";
import { waitForSettledPosition } from "../support/helpers/sheet-layout";
import { unarchiveAgentFromConversation } from "../support/helpers/archive-tab";

test("host matches closes, reopens and new chats across signed-out devices", async ({
  page,
  browser,
  withWorkspace,
  e2eWorkerClient,
}, testInfo) => {
  test.setTimeout(180_000);
  const workspace = await withWorkspace({ prefix: "host-chat-matching-" });
  const create = (title: string) =>
    e2eWorkerClient.createAgent({
      provider: "mock",
      cwd: workspace.repoPath,
      workspaceId: workspace.workspaceId,
      title,
    });
  const first = await create(
    "A shared conversation with a long title that remains readable across computers",
  );
  const second = await create("Keep this conversation open");
  await page.setViewportSize({ width: 1280, height: 900 });
  await workspace.navigateTo();
  const tab = (target: typeof page, id: string) =>
    target.getByTestId(`workspace-tab-agent_${id}`).filter({ visible: true }).first();
  await expect(tab(page, first.id)).toBeVisible();
  await expect(tab(page, second.id)).toBeVisible();
  const storageState = await page.context().storageState();
  for (const origin of storageState.origins)
    origin.localStorage = origin.localStorage.filter(
      ({ name }) => name !== "workspace-layout-state" && name !== "host-chat-visibility-pending",
    );
  const device = await browser.newContext({ storageState, viewport: { width: 900, height: 900 } });
  try {
    const remote = await device.newPage();
    await remote.route(/:(6767|6777)\b/, (route) => route.abort());
    await remote.routeWebSocket(/:(6767|6777)\b/, (socket) => socket.close());
    await remote.goto(page.url());
    await expect(tab(remote, first.id)).toBeVisible();
    await expect(tab(remote, second.id)).toBeVisible();
    await tab(remote, first.id).hover();
    await remote.getByTestId(`workspace-agent-close-${first.id}`).filter({ visible: true }).click();
    await expect(tab(remote, first.id)).toHaveCount(0);
    await expect(tab(page, first.id)).toHaveCount(0);
    await expect(tab(page, second.id)).toBeVisible();
    await expect(tab(remote, second.id)).toBeVisible();
    // Closing an ordinary chat's tab archives it on the host, and only that chat. The close
    // survives both clients reconnecting.
    const activeIds = async () =>
      (await e2eWorkerClient.fetchAgents({ scope: "active" })).entries.map(({ agent }) => agent.id);
    await expect.poll(activeIds).not.toContain(first.id);
    expect(await activeIds()).toContain(second.id);
    await remote.reload();
    await expect(tab(remote, second.id)).toBeVisible();
    await expect(tab(remote, first.id)).toHaveCount(0);
    await page.reload();
    await expect(tab(page, second.id)).toBeVisible();
    await expect(tab(page, first.id)).toHaveCount(0);
    await remote.goto(buildHostAgentDetailRoute(getServerId(), first.id, workspace.workspaceId));
    await unarchiveAgentFromConversation(remote);
    await expect.poll(activeIds).toContain(first.id);
    await expect(tab(remote, first.id)).toBeVisible();
    await expect(tab(page, first.id)).toBeVisible();
    const added = await create("A new chat created on the host");
    await expect(tab(remote, added.id)).toBeVisible();
    await expect(tab(page, added.id)).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("host-matched-desktop.png") });
    await remote.setViewportSize({ width: 390, height: 844 });
    await remote.getByTestId("workspace-tab-switcher-trigger").click();
    const pickerTitle = remote.getByText("Workspace tabs", { exact: true });
    await expect(pickerTitle).toBeVisible();
    await expect(remote.getByText("Keep this conversation open", { exact: true })).toBeVisible();
    await expect(
      remote
        .getByText(
          "A shared conversation with a long title that remains readable across computers",
          { exact: true },
        )
        .filter({ visible: true })
        .last(),
    ).toBeVisible();
    await waitForSettledPosition(pickerTitle);
    await remote.screenshot({
      path: testInfo.outputPath("host-matched-compact.png"),
      animations: "disabled",
    });
  } finally {
    await device.close();
  }
});
