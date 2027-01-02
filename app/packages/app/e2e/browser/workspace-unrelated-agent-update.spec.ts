// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { test, expect } from "../support/fixtures";
import { openAgentRoute } from "../support/helpers/mock-agent";
import { watchTimelineResponse } from "../support/helpers/timeline-response";
import {
  readReactRenders,
  readReactRenderReasons,
  recordReactRenders,
  resetReactRenders,
} from "../support/helpers/react-renders";
import { seedWorkspace, type SeededWorkspace } from "../support/helpers/seed-client";

async function createMockAgent(workspace: SeededWorkspace, title: string): Promise<string> {
  const agent = await workspace.client.createAgent({
    provider: "mock",
    cwd: workspace.repoPath,
    workspaceId: workspace.workspaceId,
    title,
    modeId: "load-test",
    model: "e2e-fast-stream",
  });
  return agent.id;
}

test.describe("Updates to agents in other workspaces", () => {
  let open: SeededWorkspace;
  let other: SeededWorkspace;

  test.afterEach(async () => {
    await open?.cleanup();
    await other?.cleanup();
  });

  test("and to unrelated host settings do not re-render the open workspace screen", async ({
    page,
  }) => {
    open = await seedWorkspace({ repoPrefix: "unrelated-update-open-", title: "Open" });
    other = await seedWorkspace({ repoPrefix: "unrelated-update-other-", title: "Other" });
    const openAgentId = await createMockAgent(open, "Open agent");
    const otherAgentId = await createMockAgent(other, "Other agent");

    await recordReactRenders(page, "WorkspaceScreenContent");
    const openTimeline = watchTimelineResponse(page, openAgentId);
    await openAgentRoute(page, { workspaceId: open.workspaceId, agentId: openAgentId });
    await expect(
      page.getByTestId(`workspace-tab-agent_${openAgentId}`).filter({ visible: true }).first(),
    ).toBeVisible({ timeout: 60_000 });
    // The chat's history can take longer than any quiet spell to arrive, and the screen renders again
    // when it does.
    await openTimeline;
    // The screen is still loading when its tab appears, and longer on a busy runner. Start counting
    // once it has gone two seconds without rendering.
    await expect(async () => {
      await resetReactRenders(page);
      await page.waitForTimeout(2_000);
      expect((await readReactRenders(page)).WorkspaceScreenContent ?? 0).toBe(0);
    }).toPass({ timeout: 60_000 });
    await resetReactRenders(page);

    // The host writes settings of its own accord, such as what its CLI updates did.
    await other.client.patchDaemonConfig({ appendSystemPrompt: "unrelated" });
    await other.client.sendAgentMessage(otherAgentId, "update");
    await other.client.waitForFinish(otherAgentId, 60_000);
    // The favicon follows every agent on the host, so it renders when the other agent runs and
    // settles. That confirms the updates reached this page.
    await expect
      .poll(async () => (await readReactRenders(page)).FaviconStatusSync ?? 0)
      .toBeGreaterThan(0);

    const renders = await readReactRenders(page);
    const reasons = await readReactRenderReasons(page);
    await other.client.patchDaemonConfig({ appendSystemPrompt: "" });
    expect(renders.WorkspaceScreenContent ?? 0, reasons.join("\n")).toBe(0);
  });
});
