import { expect, test } from "../support/fixtures";
import { expectAgentIdle } from "../support/helpers/agent-stream";
import {
  expectComposerDraft,
  expectComposerVisible,
  fillComposerDraft,
  submitMessage,
} from "../support/helpers/composer";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";

interface ListedSchedule {
  prompt: string;
  cadence: { type: string; at?: string; connectionId?: string };
}

async function schedulesOf(client: unknown): Promise<ListedSchedule[]> {
  const payload = await (
    client as { scheduleList(): Promise<{ schedules: ListedSchedule[]; error: string | null }> }
  ).scheduleList();
  if (payload.error) throw new Error(payload.error);
  return payload.schedules;
}

test("the composer sends a message later from its sheet and from /later", async ({ page }) => {
  test.setTimeout(180_000);
  const agent = await seedMockAgentWorkspace({
    repoPrefix: "composer-send-later-",
    title: "Later chat",
  });
  try {
    // A completed turn leaves an idle chat the schedule service can dispatch to.
    await agent.client.sendAgentMessage(agent.agentId, "Say hello.");
    await agent.client.waitForFinish(agent.agentId);

    await page.setViewportSize({ width: 1280, height: 900 });
    // Send later belongs to the Queue choice, so the default (Steer) offers neither entry.
    await openAgentRoute(page, { workspaceId: agent.workspaceId, agentId: agent.agentId });
    await expectComposerVisible(page);
    await fillComposerDraft(page, "Ship the release");
    await expect(page.getByTestId("composer-send-later")).toHaveCount(0);
    await submitMessage(page, "/later 2h Not offered");
    await expect(page.getByText("to use /later")).toBeVisible();
    await expectComposerDraft(page, "/later 2h Not offered");
    expect(await schedulesOf(agent.client)).toEqual([]);

    await page.evaluate(() => {
      const key = "@paseo:app-settings";
      const stored = JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, unknown>;
      localStorage.setItem(key, JSON.stringify({ ...stored, sendBehavior: "queue" }));
    });
    await openAgentRoute(page, { workspaceId: agent.workspaceId, agentId: agent.agentId });
    await expectComposerVisible(page);
    await expectAgentIdle(page);
    // The reloaded composer shows from cache before the host connection is back.
    await expect(
      page.getByTestId("sidebar-hosts-trigger").getByText("Connected", { exact: true }),
    ).toBeVisible({ timeout: 45_000 });

    // The toolbar button schedules the draft for a chosen time.
    await fillComposerDraft(page, "Ship the release");
    await page.getByTestId("composer-send-later").click();
    await expect(page.getByTestId("send-later-sheet")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("send-later-when")).toBeFocused();
    await page.getByTestId("send-later-when").fill("2h");
    await expect(page.getByTestId("send-later-preview")).toHaveText("In 2h", { timeout: 5_000 });
    await page.getByTestId("send-later-submit").click();
    await expect(page.getByTestId("send-later-sheet")).toHaveCount(0, { timeout: 15_000 });
    await expectComposerDraft(page, "");

    await expect
      .poll(async () => {
        const schedules = await schedulesOf(agent.client);
        return schedules.some(
          (schedule) => schedule.prompt === "Ship the release" && schedule.cadence.type === "at",
        );
      })
      .toBe(true);
    const timed = (await schedulesOf(agent.client)).find(
      (schedule) => schedule.prompt === "Ship the release",
    );
    expect(Date.parse(timed?.cadence.at ?? "") - Date.now()).toBeGreaterThan(90 * 60_000);

    // The command form takes the same message and waits on this chat's usage window.
    await submitMessage(page, "/later reset Check usage");
    await expect
      .poll(async () => {
        const schedules = await schedulesOf(agent.client);
        return schedules.some(
          (schedule) =>
            schedule.prompt === "Check usage" &&
            schedule.cadence.type === "atReset" &&
            schedule.cadence.connectionId === "mock",
        );
      })
      .toBe(true);
    // The command is scheduled, not sent: it never reaches the chat as a turn.
    await expect(page.getByTestId("user-message").filter({ hasText: "/later" })).toHaveCount(0);
  } finally {
    await agent.cleanup().catch(() => undefined);
  }
});
