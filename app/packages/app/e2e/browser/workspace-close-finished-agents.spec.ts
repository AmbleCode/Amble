import { test, expect } from "../support/fixtures";
import { openAgentRoute } from "../support/helpers/mock-agent";

for (const width of [1280, 390]) {
  test(`archive finished agents from the Agent menu at ${width}px`, async ({
    page,
    withWorkspace,
    e2eWorkerClient,
  }, testInfo) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: 900 });
    const workspace = await withWorkspace({ prefix: "close-finished-" });
    const running = await e2eWorkerClient.createAgent({
      provider: "mock",
      model: "five-minute-stream",
      initialPrompt: "Keep working while finished agents are closed",
      cwd: workspace.repoPath,
      workspaceId: workspace.workspaceId,
      title: "Running agent with a long title that must remain open during finished-agent cleanup",
    });
    await e2eWorkerClient.waitForAgentUpsert(running.id, (agent) => agent.status === "running");
    const finished = await Promise.all(
      ["First finished agent", "Second finished agent"].map((title) =>
        e2eWorkerClient.createAgent({
          provider: "mock",
          cwd: workspace.repoPath,
          workspaceId: workspace.workspaceId,
          title,
        }),
      ),
    );
    await openAgentRoute(page, { workspaceId: workspace.workspaceId, agentId: running.id });

    const menuBase = `${width < 500 ? "workspace-tab-menu" : "workspace-tab-context"}-agent_${running.id}`;
    const openMenu = async () => {
      if (width < 500) {
        await page.getByRole("button", { name: /Switch tabs/ }).click();
        await page.getByTestId(`${menuBase}-trigger`).click();
      } else {
        await page
          .getByTestId(`workspace-tab-agent_${running.id}`)
          .filter({ visible: true })
          .click({ button: "right" });
      }
    };
    await openMenu();
    const closeFinished = page.getByTestId(`${menuBase}-close-finished-agents`);
    const settleCompactMenu = async () => {
      if (width >= 500) return;
      const lastAction = page.getByTestId(`${menuBase}-close`);
      await expect(lastAction).toBeInViewport({ ratio: 1 });
      await expect
        .poll(async () => {
          const before = await lastAction.boundingBox();
          await page.waitForTimeout(100);
          const after = await lastAction.boundingBox();
          return Boolean(before && after && Math.abs(before.y - after.y) < 0.5);
        })
        .toBe(true);
    };
    await expect(closeFinished).toBeVisible();
    await expect(closeFinished).toBeEnabled();
    await settleCompactMenu();
    await page.screenshot({ path: testInfo.outputPath(`agent-menu-${width}.png`) });
    const dialog = page.waitForEvent("dialog");
    page.once("dialog", (confirmation) => confirmation.accept());
    await closeFinished.click();
    expect((await dialog).message()).toContain("archive 2 agent(s)");

    // Finished agents are archived; the running one is neither archived nor stopped.
    const activeIds = async () =>
      (await e2eWorkerClient.fetchAgents({ scope: "active" })).entries.map(({ agent }) => agent.id);
    for (const agent of finished) await expect.poll(activeIds).not.toContain(agent.id);
    const active = (await e2eWorkerClient.fetchAgents({ scope: "active" })).entries;
    expect(active.find(({ agent }) => agent.id === running.id)?.agent.status).toBe("running");
    if (width < 500) {
      // The switcher sheet stays open after its nested action sheet dismisses.
      for (const agent of finished) {
        await expect(page.getByTestId(`workspace-tab-menu-agent_${agent.id}-trigger`)).toHaveCount(
          0,
        );
      }
      await expect(page.getByTestId(`${menuBase}-trigger`)).toBeVisible();
      await page.getByTestId(`${menuBase}-trigger`).click();
    } else {
      for (const agent of finished)
        await expect(page.getByTestId(`workspace-tab-agent_${agent.id}`)).toHaveCount(0);
      await expect(
        page.getByTestId(`workspace-tab-agent_${running.id}`).filter({ visible: true }),
      ).toBeVisible();
      await openMenu();
    }
    await expect(closeFinished).toBeDisabled();
    await settleCompactMenu();
    await page.screenshot({ path: testInfo.outputPath(`no-finished-agents-${width}.png`) });
  });
}
