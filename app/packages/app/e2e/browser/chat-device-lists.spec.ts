import { test, expect } from "../support/fixtures";

test.setTimeout(180_000);

test("independent devices receive existing and new chats while tab closes stay local", async ({
  page,
  browser,
  withWorkspace,
  e2eWorkerClient,
}, testInfo) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "amble-account-list-sync-v1",
      JSON.stringify({
        state: { enabled: true, pendingByAccount: {}, cachedByAccount: {}, localBackup: null },
        version: 0,
      }),
    );
  });
  const workspace = await withWorkspace({ prefix: "device-chats-" });
  const createChat = (title: string) =>
    e2eWorkerClient.createAgent({
      provider: "mock",
      cwd: workspace.repoPath,
      workspaceId: workspace.workspaceId,
      title,
    });
  const first = await e2eWorkerClient.createAgent({
    provider: "mock",
    model: "five-minute-stream",
    initialPrompt: "Keep this shared chat running while devices connect and dismiss its tab.",
    cwd: workspace.repoPath,
    workspaceId: workspace.workspaceId,
    title: "Existing running conversation",
  });
  await e2eWorkerClient.waitForAgentUpsert(first.id, (agent) => agent.status === "running");
  const second = await createChat("Existing conversation two");
  await page.setViewportSize({ width: 1280, height: 900 });
  await workspace.navigateTo();
  const chatTab = (target: typeof page, id: string) =>
    target.getByTestId(`workspace-tab-agent_${id}`).filter({ visible: true }).first();
  await expect(chatTab(page, first.id)).toBeVisible();
  await expect(chatTab(page, second.id)).toBeVisible();

  // Separate browser storage represents a newly connected device. Reuse only
  // the fixture's host connection and ordinary preferences, with no saved tabs.
  const storageState = await page.context().storageState();
  for (const origin of storageState.origins) {
    origin.localStorage = origin.localStorage.filter(
      ({ name }) => name !== "workspace-layout-state",
    );
    const sync = origin.localStorage.find(({ name }) => name === "amble-account-list-sync-v1");
    if (!sync) throw new Error("Missing device list preference");
    const saved = JSON.parse(sync.value);
    saved.state.enabled = false;
    sync.value = JSON.stringify(saved);
  }
  const device = await browser.newContext({ storageState, viewport: { width: 900, height: 900 } });
  try {
    const other = await device.newPage();
    await other.route(/:(6767)\b/, (route) => route.abort());
    await other.routeWebSocket(/:(6767)\b/, (socket) => socket.close());
    await other.goto(page.url());
    await expect(chatTab(other, first.id)).toBeVisible();
    await expect(chatTab(other, second.id)).toBeVisible();

    const added = await createChat("A new conversation from another device");
    await expect(chatTab(page, added.id)).toBeVisible();
    await expect(chatTab(other, added.id)).toBeVisible();

    await chatTab(other, first.id).hover();
    await other.getByTestId(`workspace-agent-close-${first.id}`).filter({ visible: true }).click();
    await expect(chatTab(other, first.id)).toHaveCount(0);
    await expect(chatTab(page, first.id)).toBeVisible();
    expect(
      (await e2eWorkerClient.fetchAgents({ scope: "active" })).entries.find(
        ({ agent }) => agent.id === first.id,
      )?.agent,
    ).toMatchObject({ id: first.id, status: "running" });

    await other.reload();
    await expect(chatTab(other, second.id)).toBeVisible();
    await expect(chatTab(other, first.id)).toHaveCount(0);

    // The pane's bulk-close path follows the same independent policy.
    await chatTab(other, added.id).click({ button: "right" });
    const dialog = other.waitForEvent("dialog");
    other.once("dialog", async (confirmation) => {
      await confirmation.accept();
    });
    await other.getByTestId(`workspace-tab-context-agent_${added.id}-close-others`).click();
    expect((await dialog).message()).toContain("close 1 tab");
    await expect(chatTab(other, second.id)).toHaveCount(0);
    await expect(chatTab(page, second.id)).toBeVisible();
    expect(
      (await e2eWorkerClient.fetchAgents({ scope: "active" })).entries.map(({ agent }) => agent.id),
    ).toContain(second.id);

    const newest = await createChat("New chats still arrive after local dismissal");
    await expect(chatTab(other, newest.id)).toBeVisible();
    await expect(chatTab(page, newest.id)).toBeVisible();
    await chatTab(page, newest.id).hover();
    await page.getByTestId(`workspace-agent-close-${newest.id}`).filter({ visible: true }).click();
    await expect(chatTab(page, newest.id)).toHaveCount(0);
    await expect(chatTab(other, newest.id)).toBeVisible();
    await other.screenshot({ path: testInfo.outputPath("independent-device-900.png") });
    await page.screenshot({ path: testInfo.outputPath("original-device-1280.png") });
  } finally {
    await device.close();
  }
});
