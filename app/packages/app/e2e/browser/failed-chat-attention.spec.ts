import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { expect, test } from "../support/fixtures";
import { connectDaemonClient } from "../support/helpers/daemon-client-loader";
import { expectFailedReply } from "../support/helpers/failed-reply";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";

for (const width of [1440, 390]) {
  test(`reading a failed chat clears attention without archiving at ${width}px`, async ({
    page,
  }) => {
    const title = `Failed chat acknowledgement ${width}`;
    const workspace = await seedMockAgentWorkspace({
      repoPrefix: "failed-chat-attention-",
      title,
      initialPrompt: "Emit a synthetic turn failure",
    });
    const client = await connectDaemonClient<DaemonClient>({ clientIdPrefix: "failed-chat-check" });
    try {
      await workspace.client.waitForFinish(workspace.agentId, 20_000);
      const snapshot = async () => (await client.fetchAgent({ agentId: workspace.agentId }))?.agent;
      await expect.poll(snapshot).toMatchObject({ status: "error", requiresAttention: true });
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/activity");
      const failedRow = page.getByTestId("activity-row").filter({ hasText: title });
      await expect(failedRow).toBeVisible({ timeout: 30_000 });
      await expect(failedRow).toContainText("Failed");
      await expect.poll(snapshot).toMatchObject({ requiresAttention: true });
      await page.screenshot({
        path: `../../../output/failed-chat-attention-20261015/unread-${width}.png`,
      });
      await failedRow.click();
      await expect.poll(snapshot).toMatchObject({
        status: "error",
        requiresAttention: false,
        attentionReason: null,
        archivedAt: null,
        lastError: "Requested mock provider failure",
      });
      await expectFailedReply(
        page.getByTestId("failed-reply-card"),
        "Requested mock provider failure",
      );
      await page.goto("/activity");
      await expect(page.getByTestId("activity-empty")).toBeVisible();
      await expect(failedRow).toHaveCount(0);
      await page.reload();
      await expect(page.getByTestId("activity-empty")).toBeVisible();
      await expect(failedRow).toHaveCount(0);
      await expect
        .poll(async () => {
          const result = await client.fetchWorkspaces();
          return result.entries.find((entry) => entry.id === workspace.workspaceId)?.status;
        })
        .toBe("done");
      await page.screenshot({
        path: `../../../output/failed-chat-attention-20261015/read-${width}.png`,
      });
      await client.sendAgentMessage(workspace.agentId, "Emit a synthetic turn failure again");
      await workspace.client.waitForFinish(workspace.agentId, 20_000);
      await expect.poll(snapshot).toMatchObject({ status: "error", requiresAttention: true });
      await expect(failedRow).toBeVisible();
      await expect(failedRow).toContainText("Failed");
      // Direct conversation navigation also acknowledges through the focus owner.
      await openAgentRoute(page, workspace);
      await expect.poll(snapshot).toMatchObject({ requiresAttention: false, archivedAt: null });
    } finally {
      await client.close();
      await workspace.cleanup();
    }
  });
}
