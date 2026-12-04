import { expect, test, type Page } from "../support/fixtures";
import type { SeedDaemonClient } from "../support/helpers/seed-client";
import { getServerId } from "../support/helpers/server-id";
import { swipeOpenMobileExplorer } from "../support/helpers/sidebar";

// The main Bots paths end to end, at a wide and a phone width in both themes, so a rework of the
// Bots screens can be checked against the same journeys before it replaces them.

const SIZES = [
  [1440, "dark"],
  [390, "light"],
] as const;

type Theme = (typeof SIZES)[number][1];

interface SeedBot {
  id: string;
  name: string;
  instructions: string;
  spaceId: null;
  modelBinding?: { serverId: string; provider: string; model: string };
}

interface SeedChat {
  draftId: string;
  dotId: string;
  pageId: null;
  title: string;
  createdAt: number;
  serverId: string;
  workspaceId: string;
  agentId: string;
}

/** The daemon calls these journeys need beyond the shared seed client. */
interface BotsJourneyClient {
  fetchAgent(options: {
    agentId: string;
  }): Promise<{ agent: { id: string; pendingPermissions?: unknown[] } } | null>;
  scheduleCreate(input: {
    prompt: string;
    name?: string;
    cadence: { type: "cron"; expression: string };
    target: { type: "agent"; agentId: string };
    runOnCreate: boolean;
  }): Promise<{ schedule: { id: string } | null; error: string | null }>;
  scheduleInspect(input: {
    id: string;
  }): Promise<{ schedule: { status: string } | null; error: string | null }>;
  scheduleLogs(input: { id: string }): Promise<{ runs: unknown[]; error: string | null }>;
  scheduleDelete(input: { id: string }): Promise<{ error: string | null }>;
}

function mockModel(serverId: string) {
  return { serverId, provider: "mock", model: "ten-second-stream" };
}

/** Seeds this browser's Bots data and appearance once; a reload keeps what the app saved. */
async function seedBots(
  page: Page,
  input: {
    theme: Theme;
    dots: SeedBot[];
    selectedDotId?: string | null;
    tasks?: Record<string, string>;
    chats?: SeedChat[];
  },
) {
  // This worker owns its isolated daemon. Keep installed and development hosts out of discovery.
  await page.route(/:(6767|6768|6770)\b/, (route) => route.abort());
  await page.routeWebSocket(/:(6767|6768|6770)\b/, (socket) => socket.close());
  await page.addInitScript(
    ({ theme, dots, selectedDotId, tasks, chats }) => {
      if (localStorage.getItem("amble.bots-main-paths.e2e")) return;
      localStorage.setItem("amble.bots-main-paths.e2e", "seeded");
      localStorage.setItem(
        "@paseo:app-settings",
        JSON.stringify({ songEnabled: true, theme, experienceMode: "developer" }),
      );
      localStorage.setItem(
        "amble-dots-v1",
        JSON.stringify({
          version: 1,
          spaces: [],
          dots,
          pages: [],
          tab: "dots",
          selectedDotId,
          selectedSpaceId: null,
          selectedPageId: null,
          tasks,
          query: "",
          layout: "list",
          sort: "recent",
          chats,
        }),
      );
    },
    {
      theme: input.theme,
      dots: input.dots,
      selectedDotId: input.selectedDotId ?? null,
      tasks: input.tasks ?? {},
      chats: input.chats ?? [],
    },
  );
}

/** Bots data can render before its computer connects; wait for this worker's daemon. */
async function waitForHost(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByTestId("wide-shell")).toBeVisible({ timeout: 45_000 });
  await expect(page.getByRole("button", { name: "Hosts", exact: true })).toContainText(
    "Connected",
    { timeout: 45_000 },
  );
}

async function useWidth(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await expect(page.getByTestId(width < 900 ? "compact-shell" : "wide-shell")).toBeVisible();
}

/** Back to the Bots home: the list's overview on a wide screen, the menu button on a phone. */
async function goHome(page: Page, width: number) {
  if (width >= 900) {
    await page.getByRole("button", { name: "Messages overview", exact: true }).click();
    return;
  }
  // On a phone the menu button returns from a Bot to the Bots home (from the home it opens the
  // app's main menu instead).
  await page.getByRole("button", { name: "Toggle Bots navigation", exact: true }).click();
}

/**
 * Opens a Bot as a person does; a saved selection alone shows the home. A wide screen lists Bots
 * beside the work ("Open bot <name>"); a phone shows them as cards on the home ("Open bot: <name>").
 */
async function showBot(page: Page, name: string) {
  await page
    .getByRole("button", { name: new RegExp(`^Open bot:? ${name}$`) })
    .filter({ visible: true })
    .first()
    .click();
}

type JourneyTimelineClient = Pick<SeedDaemonClient, "fetchAgentTimeline">;

/** The user messages the Bot's agent has received, read from its computer. */
async function userMessages(client: JourneyTimelineClient, agentId: string): Promise<string[]> {
  const timeline = await client.fetchAgentTimeline(agentId, {
    direction: "tail",
    projection: "projected",
    limit: 0,
    preferCached: false,
  });
  return timeline.entries.flatMap(({ item }) => (item.type === "user_message" ? [item.text] : []));
}

/** The Bot's saved chat once its computer has made the agent. */
async function savedAgentId(page: Page): Promise<string> {
  let agentId: unknown;
  await expect
    .poll(
      async () => {
        agentId = (await savedBots(page)).chats[0]?.agentId;
        return typeof agentId === "string" && agentId.length > 0;
      },
      { timeout: 45_000 },
    )
    .toBe(true);
  return agentId as string;
}

/** The first Send makes the Bot's chat in a new project on the computer; the journey removes it. */
async function removeBotChatProject(page: Page, client: SeedDaemonClient): Promise<void> {
  const workspaceId = (await savedBots(page)).chats[0]?.workspaceId;
  const entry = (await client.fetchWorkspaces()).entries.find((row) => row.id === workspaceId);
  if (entry) await client.removeProject(entry.projectId);
}

function composer(page: Page) {
  return page.getByRole("textbox", { name: "Message agent...", exact: true }).filter({
    visible: true,
  });
}

async function savedBots(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem("amble-dots-v1")!));
}

for (const [width, theme] of SIZES) {
  test(`New bot asks for a name, creates the Bot and opens it (${width}px, ${theme})`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    const serverId = getServerId();
    await seedBots(page, {
      theme,
      // A saved Bot bound to the mock model: the new Bot below starts from the same computer.
      dots: [
        {
          id: "helper",
          name: "Helper",
          instructions: "Help.",
          spaceId: null,
          modelBinding: mockModel(serverId),
        },
      ],
    });
    await page.goto("/dots");
    await waitForHost(page);
    await useWidth(page, width);
    await page
      .getByRole("button", { name: "New bot", exact: true })
      .filter({ visible: true })
      .first()
      .click();
    // New bot asks for a name first; Create stays off until there is one.
    const submit = page.getByTestId("song-create-bot-submit");
    await expect(submit).toBeDisabled({ timeout: 30_000 });
    await page.getByTestId("song-create-bot-name").fill("Researcher");
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect(page.getByTestId("song-create-bot")).toHaveCount(0);
    await expect
      .poll(async () =>
        (await savedBots(page)).dots.some((dot: { name: string }) => dot.name === "Researcher"),
      )
      .toBe(true);
    const created = await savedBots(page);
    const named = created.dots.filter((dot: { name: string }) => dot.name === "Researcher");
    // One press of Create makes one Bot.
    expect(named.map((dot: { id: string }) => dot.id)).toHaveLength(1);
    const bot = named[0];
    expect(bot.instructions).toBe("");
    expect(created.chats).toHaveLength(0);
    // The new Bot is the open one, with its composer ready and nothing sent.
    await expect.poll(async () => (await savedBots(page)).selectedDotId).toBe(bot.id);
    await expect(composer(page)).toBeVisible({ timeout: 45_000 });
    await page.screenshot({ path: testInfo.outputPath(`new-bot-named-${width}.png`) });
  });

  test(`a new Bot is named and sends its first message (${width}px, ${theme})`, async ({
    page,
    e2eWorkerClient,
  }, testInfo) => {
    test.setTimeout(180_000);
    const serverId = getServerId();
    await seedBots(page, {
      theme,
      // A saved Bot bound to the mock model: the new Bot below starts from the same computer.
      dots: [
        {
          id: "helper",
          name: "Helper",
          instructions: "Help.",
          spaceId: null,
          modelBinding: mockModel(serverId),
        },
      ],
    });
    await page.goto("/dots");
    await waitForHost(page);
    await useWidth(page, width);
    await page
      .getByRole("button", { name: "New bot", exact: true })
      .filter({ visible: true })
      .first()
      .click();
    // New bot asks for a name first; Create stays off until there is one.
    const submit = page.getByTestId("song-create-bot-submit");
    await expect(submit).toBeDisabled({ timeout: 30_000 });
    await page.getByTestId("song-create-bot-name").fill("Researcher");
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect(page.getByTestId("song-create-bot")).toHaveCount(0);
    await expect
      .poll(async () =>
        (await savedBots(page)).dots.some((dot: { name: string }) => dot.name === "Researcher"),
      )
      .toBe(true);
    const created = await savedBots(page);
    const bot = created.dots.find((dot: { name: string }) => dot.name === "Researcher");
    expect(bot).toBeTruthy();
    expect(bot.instructions).toBe("");
    expect(created.chats).toHaveLength(0);
    await page.screenshot({ path: testInfo.outputPath(`new-bot-named-${width}.png`) });

    // Bind the new Bot to the mock model the way the composer's model picker saves it, then send.
    await page.evaluate(
      ({ id, binding }) => {
        const data = JSON.parse(localStorage.getItem("amble-dots-v1")!);
        data.dots = data.dots.map((dot: { id: string }) =>
          dot.id === id ? { ...dot, modelBinding: binding } : dot,
        );
        data.selectedDotId = id;
        localStorage.setItem("amble-dots-v1", JSON.stringify(data));
      },
      { id: bot.id, binding: mockModel(serverId) },
    );
    await page.reload();
    await waitForHost(page);
    await useWidth(page, width);
    await showBot(page, "Researcher");
    await composer(page).fill("First request for the new Bot");
    const send = page.getByRole("button", { name: "Send message", exact: true }).filter({
      visible: true,
    });
    await expect(send).toBeEnabled({ timeout: 45_000 });
    await send.click();
    // The first Send makes the Bot's chat and delivers the message to its new agent, once.
    const agentId = await savedAgentId(page);
    await expect
      .poll(() => userMessages(e2eWorkerClient, agentId), { timeout: 45_000 })
      .toEqual([expect.stringContaining("First request for the new Bot")]);
    await expect(
      page
        .getByTestId("assistant-message")
        .last()
        .getByText("(end of synthetic stream)", { exact: true }),
    ).toBeVisible({ timeout: 60_000 });
    const sent = await savedBots(page);
    expect(sent.chats).toHaveLength(1);
    expect(sent.chats[0]).toMatchObject({ dotId: bot.id, serverId });
    await page.screenshot({ path: testInfo.outputPath(`new-bot-sent-${width}.png`) });
    await removeBotChatProject(page, e2eWorkerClient);
  });

  test(`a Bot waiting for approval is answered in place from Needs you (${width}px, ${theme})`, async ({
    page,
    e2eWorkerClient,
  }, testInfo) => {
    test.setTimeout(180_000);
    const client = e2eWorkerClient as unknown as BotsJourneyClient;
    const serverId = getServerId();
    await seedBots(page, {
      theme,
      dots: [
        {
          id: "planner",
          name: "Planner",
          instructions: "Plan the work.",
          spaceId: null,
          modelBinding: mockModel(serverId),
        },
      ],
      selectedDotId: "planner",
    });
    await page.goto("/dots");
    await waitForHost(page);
    await useWidth(page, width);
    await showBot(page, "Planner");
    await composer(page).fill("Emit a synthetic plan approval");
    const send = page.getByRole("button", { name: "Send message", exact: true }).filter({
      visible: true,
    });
    await expect(send).toBeEnabled({ timeout: 45_000 });
    await send.click();
    const agentId = await savedAgentId(page);
    // The Bot stops and asks for approval of its plan in its own conversation.
    await expect(
      page.getByRole("button", { name: "Implement", exact: true }).filter({ visible: true }),
    ).toBeVisible({ timeout: 45_000 });

    // Back on the Bots home, the waiting Bot is listed under Needs you with its question.
    await goHome(page, width);
    const row = page.getByTestId("song-needs-planner");
    await expect(row).toBeVisible({ timeout: 45_000 });
    await page.screenshot({ path: testInfo.outputPath(`needs-you-${width}.png`) });
    await row.getByRole("button", { name: /Answer/ }).click();
    await row.getByRole("button", { name: "Implement", exact: true }).click();
    // Answered in place: the Bot leaves Needs you and the agent has nothing pending.
    await expect(row).toHaveCount(0, { timeout: 45_000 });
    await expect
      .poll(async () => (await client.fetchAgent({ agentId }))?.agent.pendingPermissions ?? [], {
        timeout: 30_000,
      })
      .toHaveLength(0);
    await removeBotChatProject(page, e2eWorkerClient);
  });

  test(`a Bot's schedule pauses and runs now from Scheduled & activity (${width}px, ${theme})`, async ({
    page,
    e2eWorkerClient,
  }) => {
    test.setTimeout(180_000);
    const client = e2eWorkerClient as unknown as BotsJourneyClient;
    const serverId = getServerId();
    await seedBots(page, {
      theme,
      dots: [
        {
          id: "digest",
          name: "Digest",
          instructions: "Write a digest.",
          spaceId: null,
          modelBinding: mockModel(serverId),
        },
      ],
      selectedDotId: "digest",
    });
    await page.goto("/dots");
    await waitForHost(page);
    await useWidth(page, width);
    await showBot(page, "Digest");
    await composer(page).fill("Start the digest");
    const send = page.getByRole("button", { name: "Send message", exact: true }).filter({
      visible: true,
    });
    await expect(send).toBeEnabled({ timeout: 45_000 });
    await send.click();
    const agentId = await savedAgentId(page);
    // A schedule cannot run while the Bot is still answering (SCHEDULE_TARGET_BUSY).
    expect((await e2eWorkerClient.waitForFinish(agentId, 60_000)).status).toBe("idle");
    const created = await client.scheduleCreate({
      prompt: "Write today's digest.",
      name: "Daily digest",
      cadence: { type: "cron", expression: "0 9 * * *" },
      target: { type: "agent", agentId },
      runOnCreate: false,
    });
    if (!created.schedule) throw new Error(created.error ?? "Failed to create the schedule");
    const scheduleId = created.schedule.id;
    try {
      await goHome(page, width);
      await page
        .getByRole("button", { name: "Scheduled & activity", exact: true })
        .filter({ visible: true })
        .first()
        .click();
      const controls = page.getByTestId(`song-activity-schedule-controls-${scheduleId}`);
      await expect(controls).toBeVisible({ timeout: 45_000 });
      await controls.getByRole("button", { name: "Pause", exact: true }).click();
      await expect(controls.getByRole("button", { name: "Resume", exact: true })).toBeVisible();
      await expect
        .poll(async () => (await client.scheduleInspect({ id: scheduleId })).schedule?.status)
        .toBe("paused");
      await controls.getByRole("button", { name: "Resume", exact: true }).click();
      await expect(controls.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
      // Run now asks first (the browser's own confirmation on the web), then starts one run.
      let asked = "";
      page.once("dialog", async (dialog) => {
        asked = dialog.message();
        await dialog.accept();
      });
      await controls.getByRole("button", { name: "Run now", exact: true }).click();
      await expect.poll(() => asked).toContain("Run this task now?");
      await expect
        .poll(async () => (await client.scheduleLogs({ id: scheduleId })).runs.length, {
          timeout: 45_000,
        })
        .toBeGreaterThan(0);
    } finally {
      await client.scheduleDelete({ id: scheduleId });
      await removeBotChatProject(page, e2eWorkerClient);
    }
  });
}

test("on a phone, a swipe from the right edge opens the open Bot's settings", async ({ page }) => {
  test.setTimeout(120_000);
  const serverId = getServerId();
  await seedBots(page, {
    theme: "light",
    dots: [
      {
        id: "writer",
        name: "Writer",
        instructions: "Write drafts.",
        spaceId: null,
        modelBinding: mockModel(serverId),
      },
    ],
    selectedDotId: "writer",
  });
  await page.goto("/dots");
  await waitForHost(page);
  await useWidth(page, 390);
  await showBot(page, "Writer");
  await expect(composer(page)).toBeVisible({ timeout: 45_000 });
  const name = page.getByRole("textbox", { name: "Specialist name", exact: true });
  await expect(name).toHaveCount(0);
  await swipeOpenMobileExplorer(page);
  await expect(name).toHaveValue("Writer", { timeout: 15_000 });
});
