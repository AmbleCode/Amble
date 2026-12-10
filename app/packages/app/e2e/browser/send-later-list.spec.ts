import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "../support/fixtures";
import {
  connectSeedClient,
  seedWorkspace,
  type SeededWorkspace,
} from "../support/helpers/seed-client";
import { addScheduleHostAndReload } from "../support/helpers/schedule-host";
import { startIsolatedHostDaemon } from "../support/helpers/isolated-host-daemon";
import { createTempDirectory } from "../support/helpers/workspace";
import {
  AUTO_RESTART_NAME_PREFIX,
  AUTO_RESTART_PROMPT,
} from "../../src/features/queueing/send-later/model";
import { buildWaitingRoute } from "../../src/utils/host-routes";

interface ScheduleSeedClient {
  scheduleList(): Promise<{
    schedules: Array<{
      id: string;
      prompt: string;
      status: string;
      nextRunAt: string | null;
      lastRunAt: string | null;
      cadence: { type: string; at?: string };
      lastRunInterrupted?: boolean;
    }>;
    error: string | null;
  }>;
  scheduleCreate(input: {
    prompt: string;
    name?: string | null;
    cadence:
      | { type: "at"; at: string }
      | { type: "atReset"; connectionId: string; anchorResetsAt: string };
    target: { type: "agent"; agentId: string };
    maxRuns?: number;
  }): Promise<{ schedule: { id: string } | null; error: string | null }>;
  scheduleDelete(input: { id: string }): Promise<{ error: string | null }>;
}

async function seedChat(
  client: SeedWorkspaceClient,
  workspace: SeededWorkspace,
  title: string,
): Promise<string> {
  const created = await client.createAgent({
    provider: "mock",
    cwd: workspace.repoPath,
    workspaceId: workspace.workspaceId,
    title,
  });
  // A fresh agent can still be settling; a completed turn leaves an idle chat the schedule
  // service will actually dispatch to, and puts it in the app's agent directory.
  await client.sendAgentMessage(created.id, "Say hello.");
  await client.waitForFinish(created.id);
  return created.id;
}

type SeedWorkspaceClient = SeededWorkspace["client"];

async function createAtSchedule(
  workspace: SeededWorkspace,
  agentId: string,
  at: number,
  name?: string,
  prompt = "Send this later",
): Promise<string> {
  const client = workspace.client as unknown as ScheduleSeedClient;
  const result = await client.scheduleCreate({
    prompt,
    name: name ?? "Send later e2e",
    cadence: { type: "at", at: new Date(at).toISOString() },
    target: { type: "agent", agentId },
    maxRuns: 1,
  });
  if (!result.schedule) throw new Error(result.error ?? "Failed to seed schedule");
  return result.schedule.id;
}

async function schedulesOn(workspace: SeededWorkspace) {
  const client = workspace.client as unknown as ScheduleSeedClient;
  const payload = await client.scheduleList();
  if (payload.error) throw new Error(payload.error);
  return payload.schedules;
}

async function scheduleExists(workspace: SeededWorkspace, id: string): Promise<boolean> {
  return (await schedulesOn(workspace)).some((entry) => entry.id === id);
}

/** Send now moves the saved time to the present; the host still sends only when idle. */
async function scheduleIsDueNow(workspace: SeededWorkspace, id: string): Promise<boolean> {
  const schedule = (await schedulesOn(workspace)).find((entry) => entry.id === id);
  const at = Date.parse(schedule?.nextRunAt ?? "");
  return Number.isFinite(at) && at <= Date.now() + 60_000;
}

async function openWaiting(page: Page): Promise<void> {
  // The old Waiting link lands on Schedules, which lists what waits.
  await page.goto(buildWaitingRoute());
  await expect(page).toHaveURL(/\/schedules/);
  await expect(page.getByTestId("schedules-list")).toBeVisible({ timeout: 30_000 });
}

test.describe("Waiting section of Schedules", () => {
  test("counts down, moves ten minutes, sends now, and cancels", async ({ page }) => {
    test.setTimeout(240_000);
    const workspace = await seedWorkspace({ repoPrefix: "send-later-waiting-", git: false });
    const cleanup: Array<() => Promise<void>> = [() => workspace.cleanup()];
    try {
      const agentId = await seedChat(workspace.client, workspace, "Waiting chat");
      const moving = await createAtSchedule(workspace, agentId, Date.now() + 12.5 * 60_000);
      const firing = await createAtSchedule(workspace, agentId, Date.now() + 30 * 60_000);

      await page.goto("/");
      await openWaiting(page);

      const movingRow = page.getByTestId(`waiting-row-${moving}`);
      await expect(movingRow).toContainText("Waiting chat", { timeout: 30_000 });
      await expect(movingRow).toContainText(/in 1[12]m/);

      // +10m moves the saved time; the row counts the new one.
      await page.getByTestId(`waiting-later-${moving}`).click();
      await expect(movingRow).toContainText(/in 2[23]m/, { timeout: 30_000 });
      const moved = (await schedulesOn(workspace)).find((entry) => entry.id === moving);
      expect(moved?.nextRunAt).toBeTruthy();

      // Send now moves it to the present. The host still sends only when the chat is idle; the
      // server suite covers that admission, and this asserts the saved time actually moved.
      await page.getByTestId(`waiting-send-now-${firing}`).click();
      await expect.poll(() => scheduleIsDueNow(workspace, firing), { timeout: 15_000 }).toBe(true);

      // Cancel removes a row and its saved record.
      await page.getByTestId(`waiting-cancel-${moving}`).click();
      await expect(page.getByTestId(`waiting-row-${moving}`)).toHaveCount(0, { timeout: 30_000 });
      await expect.poll(() => scheduleExists(workspace, moving)).toBe(false);
    } finally {
      for (const step of cleanup.toReversed()) await step().catch(() => undefined);
    }
  });

  test("shows a continuation interrupted mid-send as Not sent and sends it again", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const homeDir = await createTempDirectory("send-later-not-sent-home-");
    const home = homeDir.path;
    let daemon = await startIsolatedHostDaemon("send-later-not-sent", {
      paseoHome: home,
      preserveHome: true,
      config: { daemon: { autoRestart: true } },
    });
    let workspace: SeededWorkspace | undefined;
    let secondClient: Awaited<ReturnType<typeof connectSeedClient>> | undefined;
    try {
      workspace = await seedWorkspace({
        repoPrefix: "send-later-not-sent-",
        port: daemon.port,
        git: false,
      });
      const agentId = await seedChat(workspace.client, workspace, "Interrupted chat");
      const scheduleId = await createAtSchedule(
        workspace,
        agentId,
        Date.now() + 20 * 60_000,
        `${AUTO_RESTART_NAME_PREFIX}will continue at 9:40 PM on Mock Key`,
        AUTO_RESTART_PROMPT,
      );

      // The claim is written before the send; the host stops before the message leaves.
      await daemon.close();
      const scheduleFile = join(home, "schedules", `${scheduleId}.json`);
      const record = JSON.parse(await readFile(scheduleFile, "utf8"));
      await writeFile(
        scheduleFile,
        JSON.stringify({
          ...record,
          nextRunAt: null,
          runs: [
            {
              id: "11111111-1111-4111-8111-111111111111",
              scheduledFor: record.cadence.at,
              startedAt: new Date().toISOString(),
              endedAt: null,
              status: "running",
              agentId,
              output: null,
              error: null,
            },
          ],
        }),
      );
      daemon = await startIsolatedHostDaemon("send-later-not-sent", {
        paseoHome: home,
        preserveHome: true,
        config: { daemon: { autoRestart: true } },
      });
      secondClient = await connectSeedClient({ port: daemon.port });

      await page.goto("/");
      await addScheduleHostAndReload({
        page,
        serverId: daemon.serverId,
        label: "Waiting host",
        port: daemon.port,
      });
      await openWaiting(page);

      const row = page.getByTestId(`waiting-row-${scheduleId}`);
      await expect(row).toContainText("Not sent", { timeout: 60_000 });
      await page.getByTestId(`waiting-send-again-${scheduleId}`).click();
      await expect(row).toHaveCount(0, { timeout: 30_000 });
      const replacement = async () => {
        const payload = await (secondClient as unknown as ScheduleSeedClient).scheduleList();
        return payload.schedules.some(
          (entry) => entry.id !== scheduleId && entry.prompt === AUTO_RESTART_PROMPT,
        );
      };
      await expect.poll(replacement, { timeout: 30_000 }).toBe(true);
    } finally {
      await secondClient?.close().catch(() => undefined);
      if (workspace)
        await rm(workspace.repoPath, { recursive: true, force: true }).catch(() => undefined);
      await daemon.close().catch(() => undefined);
      await homeDir.cleanup().catch(() => undefined);
    }
  });
});
