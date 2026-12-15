// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createServer, type Socket } from "node:net";
import { expect, test, type Page } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { addScheduleHostAndReload, createScheduleHost } from "../support/helpers/schedule-host";
import { seedWorkspace, type SeededWorkspace } from "../support/helpers/seed-client";
import { getServerId } from "../support/helpers/server-id";
import { projectEquivalenceViewKey } from "../support/helpers/project-view-key";
import { escapeRegex } from "../support/helpers/regex";
import { expectNoTruncation } from "../support/helpers/no-truncation";
import { expectSettled, expectStableHeight } from "../support/helpers/settled";
import { waitForSidebarHydration } from "../support/helpers/workspace-ui";
import { buildSchedulesRoute } from "../../src/utils/host-routes";

const MOBILE_SHEET_VIEWPORT = { width: 390, height: 844 };

interface ScheduleListItem {
  id: string;
  name: string | null;
  prompt: string;
  taskMode?: string;
  cadence?: { type: "cron"; expression: string };
  target: {
    type: string;
    config?: {
      cwd?: string;
      provider?: string;
      model?: string;
      modeId?: string;
      archiveOnFinish?: boolean;
      isolation?: "local" | "worktree";
    };
  };
}

interface ScheduleSeedClient {
  scheduleList(): Promise<{ schedules: ScheduleListItem[]; error: string | null }>;
  scheduleDelete(input: { id: string }): Promise<{ error: string | null }>;
}

async function selectModelByLabel(page: Page, label: string): Promise<void> {
  await page.getByRole("button", { name: /select model/i }).click();
  const popup = page.getByTestId("combobox-desktop-container");
  await expect(popup).toBeVisible({ timeout: 30_000 });
  const searchInput = popup.getByRole("textbox").first();
  await expect(searchInput).toBeVisible({ timeout: 30_000 });
  await searchInput.fill(label);
  const option = popup.getByText(new RegExp(`^${escapeRegex(label)}$`, "i")).first();
  await expect(option).toBeVisible({ timeout: 30_000 });
  await option.click();
  await expect(popup).toHaveCount(0, { timeout: 30_000 });
}

async function deleteScheduleByName(workspace: SeededWorkspace, name: string): Promise<void> {
  const client = workspace.client as unknown as ScheduleSeedClient;
  const list = await client.scheduleList();
  const schedule = list.schedules.find((candidate) => candidate.name === name);
  if (schedule) {
    await client.scheduleDelete({ id: schedule.id }).catch(() => undefined);
  }
}

async function expectScheduleCreatedForProject(input: {
  workspace: SeededWorkspace;
  name: string;
  cadenceExpression: string;
}): Promise<void> {
  const client = input.workspace.client as unknown as ScheduleSeedClient;
  const list = await client.scheduleList();
  const schedule = list.schedules.find((candidate) => candidate.name === input.name);
  expect(schedule?.taskMode).toBeUndefined();
  expect(schedule).toEqual(
    expect.objectContaining({
      name: input.name,
      cadence: expect.objectContaining({
        type: "cron",
        expression: input.cadenceExpression,
      }),
      target: expect.objectContaining({
        type: "new-agent",
        config: expect.objectContaining({
          cwd: input.workspace.repoPath.replaceAll("\\", "/"),
          provider: "mock",
          model: "ten-second-stream",
          modeId: "load-test",
        }),
      }),
    }),
  );
}

async function expectScheduleKnobs(input: {
  workspace: SeededWorkspace;
  name: string;
  archiveOnFinish: boolean;
  isolation: "local" | "worktree";
}): Promise<void> {
  const client = input.workspace.client as unknown as ScheduleSeedClient;
  const list = await client.scheduleList();
  const schedule = list.schedules.find((candidate) => candidate.name === input.name);
  expect(schedule).toEqual(
    expect.objectContaining({
      name: input.name,
      target: expect.objectContaining({
        type: "new-agent",
        config: expect.objectContaining({
          archiveOnFinish: input.archiveOnFinish,
          isolation: input.isolation,
        }),
      }),
    }),
  );
}

async function openNewScheduleSheet(page: Page): Promise<void> {
  await page
    .locator('[data-testid="schedules-new"]:visible, [data-testid="schedules-compact-new"]:visible')
    .click();
  const formSheet = page.getByTestId("schedule-form-sheet");
  await expect(formSheet).toBeVisible({ timeout: 10_000 });
  // A phone sheet can still be settling into its snap point on a loaded runner; retry until one
  // full sampling window holds the same height.
  await expect(async () => {
    await expectStableHeight(formSheet);
  }).toPass({ timeout: 30_000 });
}

function bottomSheetBackdrop(page: Page) {
  return page.getByRole("button", { name: "Bottom sheet backdrop" }).first();
}

async function dismissScheduleSheetWithBackdrop(page: Page): Promise<void> {
  const backdrop = bottomSheetBackdrop(page);
  await expect(backdrop).toBeVisible({ timeout: 10_000 });
  await expect(async () => {
    const box = await backdrop.boundingBox();
    if (box) {
      await page.mouse.click(box.x + box.width / 2, box.y + 24);
    }
    await expect(backdrop).not.toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

async function expectScheduleSheetClosedAndStable(page: Page): Promise<void> {
  const formSheet = page.getByTestId("schedule-form-sheet");
  await expect(formSheet).toHaveCount(0, { timeout: 30_000 });
  await page.waitForTimeout(500);
  await expect(formSheet).toHaveCount(0, { timeout: 1_000 });
}

async function findScheduleIdByName(workspace: SeededWorkspace, name: string): Promise<string> {
  const client = workspace.client as unknown as ScheduleSeedClient;
  const list = await client.scheduleList();
  const schedule = list.schedules.find((candidate) => candidate.name === name);
  if (!schedule) {
    throw new Error(`Expected schedule named ${name} to exist`);
  }
  return schedule.id;
}

async function createConnectingHost() {
  const sockets = new Set<Socket>();
  // Accept TCP without completing the WebSocket handshake, like a stalled host.
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected a TCP address");
  return {
    port: address.port,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      });
    },
  };
}

async function openSchedulesWithConnectingHost(
  page: Page,
  cleanupTasks: Array<() => Promise<void>>,
): Promise<void> {
  const workspace = await seedWorkspace({ repoPrefix: "schedule-partial-hosts-", git: false });
  cleanupTasks.push(() => workspace.cleanup());
  const stalledHost = await createConnectingHost();
  cleanupTasks.push(() => stalledHost.close());

  await gotoAppShell(page);
  await waitForSidebarHydration(page);
  await page.goto(buildSchedulesRoute());
  await addScheduleHostAndReload({
    page,
    serverId: "stalled-schedule-host",
    label: "Connecting host",
    port: stalledHost.port,
  });
}

async function expectPartialEmptySchedules(page: Page): Promise<void> {
  await expect(
    page.getByText("No tasks available from connected computers", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Connecting host: Still connecting", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "New task", exact: true })).toBeVisible();
}

async function expectScheduleCreationAvailable(page: Page): Promise<void> {
  await openNewScheduleSheet(page);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByTestId("schedule-form-sheet")).toHaveCount(0);
}

test.describe("Schedules project target", () => {
  const cleanupTasks: Array<() => Promise<void>> = [];

  test.afterEach(async () => {
    for (const cleanup of cleanupTasks.toReversed()) {
      await cleanup();
    }
    cleanupTasks.length = 0;
  });

  test("shows empty schedules while another host is still connecting", async ({ page }) => {
    await openSchedulesWithConnectingHost(page, cleanupTasks);
    await expectPartialEmptySchedules(page);
    await expectScheduleCreationAvailable(page);
  });

  test("dismisses the new schedule sheet without reopening", async ({ page }) => {
    const workspace = await seedWorkspace({ repoPrefix: "schedule-sheet-dismiss-", git: false });
    cleanupTasks.push(() => workspace.cleanup());

    await gotoAppShell(page);
    await waitForSidebarHydration(page);
    await page.goto(buildSchedulesRoute());
    await page.setViewportSize(MOBILE_SHEET_VIEWPORT);
    await expect(page.getByTestId("schedules-compact-new")).toBeVisible({ timeout: 30_000 });

    await openNewScheduleSheet(page);
    await dismissScheduleSheetWithBackdrop(page);
    await expectScheduleSheetClosedAndStable(page);
    await expect(page.getByTestId("schedules-compact-new")).toBeVisible({ timeout: 30_000 });

    await openNewScheduleSheet(page);
    await page.getByRole("button", { name: "Cancel" }).click();
    await expectScheduleSheetClosedAndStable(page);
  });

  test("creates a schedule from a project picker instead of a raw CWD selector", async ({
    page,
  }, testInfo) => {
    // A long multi-viewport walk through the form, plus a second host on a loaded runner.
    test.slow();
    const workspace = await seedWorkspace({ repoPrefix: "schedule-project-target-", git: false });
    cleanupTasks.push(() => workspace.cleanup());
    const scheduleName = `Project schedule ${Date.now()}`;
    cleanupTasks.push(() => deleteScheduleByName(workspace, scheduleName));

    await gotoAppShell(page);
    await waitForSidebarHydration(page);

    await page.getByRole("button", { name: "Schedules", exact: true }).click();
    await expect(page).toHaveURL(/\/schedules$/);
    await expect(page).not.toHaveURL(/\/h\//);
    await expect(page.getByTestId("schedules-empty")).toBeVisible();

    await openNewScheduleSheet(page);
    const formSheet = page.getByTestId("schedule-form-sheet");
    await expect(formSheet).toBeVisible({ timeout: 10_000 });
    await expectStableHeight(formSheet);
    await expect(page.getByTestId("schedule-host-trigger")).toHaveCount(0);
    await expect(page.getByTestId("schedule-project-trigger")).toBeVisible();
    for (const viewport of [{ width: 1280, height: 900 }, MOBILE_SHEET_VIEWPORT]) {
      await page.setViewportSize(viewport);
      // Crossing to the phone layout remounts the form in a bottom sheet; measure after it.
      if (viewport === MOBILE_SHEET_VIEWPORT) await expect(bottomSheetBackdrop(page)).toBeVisible();
      await expectStableHeight(formSheet);
      await expect(page.getByTestId("schedule-host-trigger")).toHaveCount(0);
      const projectBox = await page.getByTestId("schedule-project-trigger").boundingBox();
      const promptBox = await page.getByLabel("Prompt").boundingBox();
      expect(projectBox).not.toBeNull();
      expect(promptBox).not.toBeNull();
      expect(projectBox!.y + projectBox!.height).toBeLessThanOrEqual(promptBox!.y);
      await page.screenshot({
        path: testInfo.outputPath(`single-host-project-first-${viewport.width}.png`),
      });
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(page.getByTestId("schedule-model-trigger")).toHaveCount(0);
    await expect(page.getByTestId("schedule-thinking-trigger")).toHaveCount(0);
    await expect(page.getByTestId("schedule-mode-trigger")).toHaveCount(0);
    await expect(page.getByTestId("cadence-mode")).toHaveCount(0);
    await expect(page.getByTestId("cadence-interval-value")).toHaveCount(0);
    await expect(page.getByText(/Times are in/)).toHaveCount(0);
    await expect(formSheet.getByText("Cron", { exact: true })).toHaveCount(0);

    // The conversation destination and the model are separate controls, even
    // before a project has supplied its provider catalog.
    await page.getByTestId("schedule-agent-workspace-toggle").click();
    await expect(formSheet.getByText("Agent model", { exact: true })).toBeVisible();
    await expect(formSheet.getByText("Conversation", { exact: true })).toBeVisible();
    // Task modes were removed: the form offers no picker for one.
    await expect(formSheet.getByText("Task mode", { exact: true })).toHaveCount(0);
    await expect(page.getByTestId("schedule-task-mode-trigger")).toHaveCount(0);
    await expect(formSheet.getByText("Provider mode", { exact: true })).toBeVisible();
    await expect(page.getByTestId("schedule-agent-trigger")).toContainText(
      "New conversation each run",
    );
    await expect(page.getByTestId("schedule-model-trigger")).toBeVisible();
    await expect(page.getByRole("button", { name: /select model/i })).toBeDisabled();
    await expect(formSheet.getByText("Choose a project to load its agent models.")).toBeVisible();
    await page.getByTestId("schedule-model-trigger").scrollIntoViewIfNeeded();
    await expectSettled(page.getByTestId("schedule-model-trigger"));
    await page.screenshot({ path: testInfo.outputPath("model-before-project.png") });

    await page.getByRole("button", { name: /select project/i }).click();
    await page
      .getByTestId(`schedule-project-option-${projectEquivalenceViewKey(workspace.projectKey)}`)
      .click();
    const projectTrigger = page.getByTestId("schedule-project-trigger");
    await expect(projectTrigger).toContainText(workspace.projectDisplayName);
    await expectSettled(projectTrigger);

    await selectModelByLabel(page, "Ten second stream");
    const modelTrigger = page.getByTestId("schedule-model-trigger");
    await expect(modelTrigger).toContainText("Ten second stream");
    await expectSettled(modelTrigger);
    await expect(page.getByTestId("schedule-thinking-trigger")).toContainText("Low");
    await expectSettled(page.getByTestId("schedule-thinking-trigger"));
    await expect(page.getByTestId("schedule-mode-trigger")).toBeVisible();
    await expectSettled(page.getByTestId("schedule-mode-trigger"));
    await page.getByTestId("schedule-mode-trigger").click();
    await page.getByTestId("schedule-provider-mode-load-test").click();
    await expect(page.getByTestId("schedule-isolation-trigger")).toHaveCount(0);
    await expect(page.getByText("Worktree isolation is available for git projects.")).toHaveCount(
      0,
    );
    await page.getByLabel("Prompt").fill("Summarize the project status.");
    await page.getByTestId("schedule-agent-workspace-toggle").click();
    await expect(modelTrigger).toHaveCount(0);
    await page.getByTestId("schedule-agent-workspace-toggle").click();
    await expect(modelTrigger).toContainText("Ten second stream");
    await expect(page.getByLabel("Prompt")).toHaveValue("Summarize the project status.");
    const agentWorkspace = page.getByTestId("schedule-agent-workspace-toggle").locator("..");
    await expectNoTruncation(agentWorkspace);
    await modelTrigger.scrollIntoViewIfNeeded();
    await expectSettled(modelTrigger);
    await page.screenshot({ path: testInfo.outputPath("agent-model-desktop.png") });
    await page.setViewportSize(MOBILE_SHEET_VIEWPORT);
    await expectStableHeight(formSheet);
    // The phone sheet mounts the form anew: the choices are kept, the disclosure starts closed.
    await expect(page.getByTestId("schedule-agent-trigger")).toHaveCount(0);
    await page.getByTestId("schedule-agent-workspace-toggle").click();
    await expect(modelTrigger).toContainText("Ten second stream");
    await expectNoTruncation(agentWorkspace);
    await page.getByTestId("schedule-agent-trigger").scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath("agent-model-compact.png") });
    await page.setViewportSize({ width: 1280, height: 900 });

    await page.getByTestId("schedule-cadence-preset-trigger").click();
    await page.getByTestId("schedule-cadence-preset-daily-9").click();
    await expect(page.getByTestId("schedule-cadence-preset-trigger")).toContainText("Daily 9:00");
    // Name and the raw cron control live under the Advanced disclosure.
    await page.getByTestId("schedule-advanced-toggle").click();
    // The raw expression is behind the explicit cron control for a recognized cadence.
    await page.getByTestId("schedule-cadence-cron-toggle").click();
    await expect(page.getByTestId("cadence-cron-expression")).toHaveValue("0 9 * * *");

    await page.getByLabel("Schedule name").fill(scheduleName);
    await page.getByLabel("Prompt").fill("Summarize the project status.");
    await page.getByRole("button", { name: "Create schedule" }).click();

    await expect(page.getByTestId("schedule-form-sheet")).toHaveCount(0, { timeout: 30_000 });
    await expectScheduleCreatedForProject({
      workspace,
      name: scheduleName,
      cadenceExpression: "0 9 * * *",
    });

    const client = workspace.client as unknown as ScheduleSeedClient;
    const saved = (await client.scheduleList()).schedules.find(
      (item) => item.name === scheduleName,
    )!;
    expect(saved.prompt).toBe("Summarize the project status.");
    await page.getByTestId(`schedule-row-${saved.id}`).click();
    await expectStableHeight(page.getByTestId("schedule-form-sheet"));
    await expect(page.getByLabel("Prompt")).toHaveValue("Summarize the project status.");
    await page.getByTestId("schedule-agent-workspace-toggle").click();
    await expect(page.getByTestId("schedule-mode-trigger")).not.toContainText("Default mode");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByTestId("schedule-form-sheet")).toHaveCount(0, { timeout: 30_000 });
    expect(
      (await client.scheduleList()).schedules.find((item) => item.id === saved.id),
    ).toMatchObject({
      prompt: "Summarize the project status.",
      target: { config: { modeId: "load-test" } },
    });

    const secondary = await createScheduleHost();
    cleanupTasks.push(() => secondary.cleanup());
    await addScheduleHostAndReload({
      page,
      serverId: secondary.serverId,
      label: secondary.label,
      port: secondary.port,
    });

    const hostFilterTrigger = page.getByTestId("schedules-host-filter-trigger");
    await expect(hostFilterTrigger).toBeVisible({ timeout: 30_000 });
    await hostFilterTrigger.click();
    const hostFilterPopup = page.getByTestId("combobox-desktop-container").last();
    await expect(hostFilterPopup).toBeVisible({ timeout: 30_000 });
    await expectNoTruncation(hostFilterPopup);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("combobox-desktop-container")).toHaveCount(0, {
      timeout: 5_000,
    });
  });

  test("clears the selected project and model when the host changes", async ({
    page,
  }, testInfo) => {
    test.slow();
    const workspace = await seedWorkspace({ repoPrefix: "schedule-project-host-model-" });
    cleanupTasks.push(() => workspace.cleanup());
    const serverId = getServerId();
    const secondary = await createScheduleHost();
    cleanupTasks.push(() => secondary.cleanup());

    await gotoAppShell(page);
    await waitForSidebarHydration(page);
    await page.goto(buildSchedulesRoute());
    await addScheduleHostAndReload({
      page,
      serverId: secondary.serverId,
      label: secondary.label,
      port: secondary.port,
    });
    await expect(page.getByTestId("schedules-empty")).toBeVisible({ timeout: 30_000 });
    await openNewScheduleSheet(page);
    const formSheet = page.getByTestId("schedule-form-sheet");
    await expect(formSheet).toBeVisible({ timeout: 10_000 });
    await expectStableHeight(formSheet);

    const hostTrigger = page.getByTestId("schedule-host-trigger");
    const projectTrigger = page.getByTestId("schedule-project-trigger");
    const modelTrigger = page.getByTestId("schedule-model-trigger");
    const thinkingTrigger = page.getByTestId("schedule-thinking-trigger");
    const modeTrigger = page.getByTestId("schedule-mode-trigger");
    await expect(hostTrigger).toBeVisible({ timeout: 30_000 });
    await expect(projectTrigger).toHaveCount(0);
    await expect(modelTrigger).toHaveCount(0);
    await expect(thinkingTrigger).toHaveCount(0);
    await expect(modeTrigger).toHaveCount(0);
    await hostTrigger.click();
    await page.getByTestId(`schedule-host-option-${serverId}`).click();
    await expect(projectTrigger).toBeVisible();
    for (const viewport of [{ width: 1280, height: 900 }, MOBILE_SHEET_VIEWPORT]) {
      await page.setViewportSize(viewport);
      // Crossing to the phone layout remounts the form in a bottom sheet; measure after it.
      if (viewport === MOBILE_SHEET_VIEWPORT) await expect(bottomSheetBackdrop(page)).toBeVisible();
      await expectStableHeight(formSheet);
      const hostBox = await hostTrigger.boundingBox();
      const projectBox = await projectTrigger.boundingBox();
      expect(hostBox).not.toBeNull();
      expect(projectBox).not.toBeNull();
      expect(hostBox!.y + hostBox!.height).toBeLessThanOrEqual(projectBox!.y);
      await page.screenshot({
        path: testInfo.outputPath(`host-before-project-${viewport.width}.png`),
      });
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(bottomSheetBackdrop(page)).toHaveCount(0);
    await expect(modelTrigger).toHaveCount(0);
    await expect(thinkingTrigger).toHaveCount(0);
    await expect(modeTrigger).toHaveCount(0);
    await expectSettled(hostTrigger);

    await projectTrigger.click();
    await page
      .getByTestId(`schedule-project-option-${projectEquivalenceViewKey(workspace.projectKey)}`)
      .click();
    await expect(projectTrigger).toContainText(workspace.projectDisplayName);
    await expectSettled(projectTrigger);

    await page.getByTestId("schedule-agent-workspace-toggle").click();
    await selectModelByLabel(page, "Ten second stream");
    await expect(modelTrigger).toContainText("Ten second stream");
    await expectSettled(modelTrigger);
    await expect(thinkingTrigger).toContainText("Low");
    await expectSettled(thinkingTrigger);
    await expect(modeTrigger).toBeVisible();
    await expectSettled(modeTrigger);

    await hostTrigger.click();
    await page.getByTestId(`schedule-host-option-${secondary.serverId}`).click();
    await expect(hostTrigger).toContainText(secondary.label);
    await expect(projectTrigger).toContainText(/select project/i);
    // The new host's provider list loads first; the trigger reads Loading... until it arrives.
    await expect(modelTrigger).toContainText(/select model/i, { timeout: 30_000 });
    await expect(page.getByRole("button", { name: /select model/i })).toBeDisabled();
    await expect(thinkingTrigger).toHaveCount(0);
    await expect(modeTrigger).toBeVisible();
    await expect(modeTrigger).toBeDisabled();
    await expectSettled(hostTrigger);
    await expectSettled(projectTrigger);

    // The project list reloads for the new host and can close an open picker, so reopen it until
    // the host's project is offered.
    const secondaryOption = page.getByTestId(
      `schedule-project-option-${projectEquivalenceViewKey(secondary.projectKey)}`,
    );
    await expect(async () => {
      if (!(await secondaryOption.isVisible())) await projectTrigger.click();
      await expect(secondaryOption).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 30_000 });
    await secondaryOption.click();
    await expect(projectTrigger).toContainText(secondary.projectDisplayName);
    await expectSettled(projectTrigger);
    await expect(modelTrigger).toContainText(/select model/i, { timeout: 30_000 });
    await expectSettled(modelTrigger);
    await expect(thinkingTrigger).toHaveCount(0);
    await expect(modeTrigger).toBeVisible();
    await expect(modeTrigger).toBeDisabled();

    await page.getByTestId("schedule-advanced-toggle").click();
    await page.getByLabel("Schedule name").fill(`Cross host model ${Date.now()}`);
    await page.getByLabel("Prompt").fill("Run on the secondary host project.");
    await expect(page.getByRole("button", { name: "Create schedule" })).toBeDisabled();
  });

  test("creates and edits schedule isolation and archive cleanup knobs", async ({ page }) => {
    const workspace = await seedWorkspace({ repoPrefix: "schedule-knobs-" });
    cleanupTasks.push(() => workspace.cleanup());
    const scheduleName = `Knob schedule ${Date.now()}`;
    cleanupTasks.push(() => deleteScheduleByName(workspace, scheduleName));

    await gotoAppShell(page);
    await waitForSidebarHydration(page);
    await page.goto(buildSchedulesRoute());
    await expect(page.getByTestId("schedules-new")).toBeVisible({ timeout: 30_000 });
    await openNewScheduleSheet(page);

    await page.getByRole("button", { name: /select project/i }).click();
    await page
      .getByTestId(`schedule-project-option-${projectEquivalenceViewKey(workspace.projectKey)}`)
      .click();
    await page.getByTestId("schedule-agent-workspace-toggle").click();
    await selectModelByLabel(page, "Ten second stream");
    await expect(
      page.getByText("Off keeps each run's workspace in the sidebar for inspection."),
    ).toHaveCount(0);
    await page.getByTestId("schedule-isolation-trigger").click();
    await page.getByTestId("schedule-isolation-worktree").click();
    await expect(page.getByTestId("schedule-isolation-trigger")).toContainText("New worktree");
    await page.getByTestId("schedule-archive-on-finish-switch").click();
    await page.getByTestId("schedule-advanced-toggle").click();
    await page.getByLabel("Schedule name").fill(scheduleName);
    await page.getByLabel("Prompt").fill("Run with custom workspace cleanup.");
    await page.getByTestId("schedule-cadence-preset-trigger").click();
    await page.getByTestId("schedule-cadence-preset-every-hour").click();
    await page.getByRole("button", { name: "Create schedule" }).click();

    await expect(page.getByTestId("schedule-form-sheet")).toHaveCount(0, { timeout: 30_000 });
    await expectScheduleKnobs({
      workspace,
      name: scheduleName,
      archiveOnFinish: false,
      isolation: "worktree",
    });

    const scheduleId = await findScheduleIdByName(workspace, scheduleName);
    await page.getByTestId(`schedule-row-${scheduleId}`).click();
    const formSheet = page.getByTestId("schedule-form-sheet");
    await expect(formSheet).toBeVisible({ timeout: 10_000 });
    await expectStableHeight(formSheet);
    await page.getByTestId("schedule-agent-workspace-toggle").click();
    await expect(page.getByTestId("schedule-isolation-trigger")).toContainText("New worktree");
    await expect(page.getByTestId("schedule-archive-on-finish-switch")).toHaveAttribute(
      "aria-checked",
      "false",
    );
    await expect(
      page.getByText("Off keeps each run's workspace in the sidebar for inspection."),
    ).toHaveCount(0);

    await page.getByTestId("schedule-isolation-trigger").click();
    await page.getByTestId("schedule-isolation-local").click();
    await page.getByTestId("schedule-archive-on-finish-switch").click();
    await page.getByRole("button", { name: "Save changes" }).click();

    await expect(page.getByTestId("schedule-form-sheet")).toHaveCount(0, { timeout: 30_000 });
    await expectScheduleKnobs({
      workspace,
      name: scheduleName,
      archiveOnFinish: true,
      isolation: "local",
    });
  });
});
