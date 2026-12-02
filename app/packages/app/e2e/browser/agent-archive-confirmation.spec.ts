import { test, expect } from "../support/fixtures";
import { openAgentRoute } from "../support/helpers/mock-agent";
import { composerLocator } from "../support/helpers/composer";

for (const width of [1280, 390]) {
  test(`Archive agent warns before changing shared work at ${width}px`, async ({
    page,
    withWorkspace,
    e2eWorkerClient,
  }, testInfo) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: 900 });
    const workspace = await withWorkspace({ prefix: "archive-confirm-" });
    const agent = await e2eWorkerClient.createAgent({
      provider: "mock",
      model: "five-minute-stream",
      initialPrompt: "Keep running until archiving is explicitly confirmed",
      cwd: workspace.repoPath,
      workspaceId: workspace.workspaceId,
      title: "Agent with a long title whose shared work must survive cancellation of archiving",
    });
    await e2eWorkerClient.waitForAgentUpsert(agent.id, (snapshot) => snapshot.status === "running");
    const other = await e2eWorkerClient.createAgent({
      provider: "mock",
      cwd: workspace.repoPath,
      workspaceId: workspace.workspaceId,
      title: "Another agent stays active",
    });
    await openAgentRoute(page, { workspaceId: workspace.workspaceId, agentId: agent.id });
    const input = composerLocator(page);
    await input.fill("Keep this unsent draft when cancelling archive");
    const menuBase = `${width < 500 ? "workspace-tab-menu" : "workspace-tab-context"}-agent_${agent.id}`;
    const openMenu = async () => {
      if (width < 500) {
        const trigger = page.getByTestId(`${menuBase}-trigger`);
        if (!(await trigger.isVisible()))
          await page.getByRole("button", { name: /Switch tabs/ }).click();
        await trigger.click();
      } else {
        await page
          .getByTestId(`workspace-tab-agent_${agent.id}`)
          .filter({ visible: true })
          .click({ button: "right" });
      }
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
    await openMenu();
    const archive = page.getByTestId(`${menuBase}-archive-agent`);
    await expect(archive).toHaveText("Archive agent");
    await page.screenshot({ path: testInfo.outputPath(`archive-agent-menu-${width}.png`) });
    const cancelled = page.waitForEvent("dialog");
    page.once("dialog", (dialog) => dialog.dismiss());
    await archive.click();
    expect((await cancelled).message()).toContain("all connected devices");
    let active = (await e2eWorkerClient.fetchAgents({ scope: "active" })).entries;
    expect(active.find(({ agent: item }) => item.id === agent.id)?.agent.status).toBe("running");
    await expect(input).toHaveValue("Keep this unsent draft when cancelling archive");
    await openMenu();
    const confirmed = page.waitForEvent("dialog");
    page.once("dialog", (dialog) => dialog.accept());
    await archive.click();
    expect((await confirmed).message()).toContain("Archived chats");
    await expect
      .poll(async () =>
        (await e2eWorkerClient.fetchAgents({ scope: "active" })).entries.some(
          ({ agent: item }) => item.id === agent.id,
        ),
      )
      .toBe(false);
    active = (await e2eWorkerClient.fetchAgents({ scope: "active" })).entries;
    expect(active.some(({ agent: item }) => item.id === other.id)).toBe(true);
    const history = await e2eWorkerClient.fetchAgent({ agentId: agent.id });
    expect(history?.agent.archivedAt).toBeTruthy();
  });
}
