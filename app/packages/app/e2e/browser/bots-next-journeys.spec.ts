import { expect, test, type Page } from "../support/fixtures";
import {
  composer,
  mockModel,
  removeBotChatProject,
  savedAgentId,
  savedBots,
  seedBots,
  SIZES,
  userMessages,
  setWidth,
  waitForHost,
  type BotsJourneyClient,
} from "../support/helpers/bots-journeys";
import { getServerId } from "../support/helpers/server-id";
import { swipeOpenMobileExplorer } from "../support/helpers/sidebar";

// The main Bots journeys of `bots-main-paths.spec.ts` with the new layout on: first Send and the
// conversation after it, a waiting approval reached from Needs you, a schedule's Pause and Run now,
// and the phone swipe.

const frame = (page: Page, width: number) =>
  page.getByTestId(width < 900 ? "bots-next-frame-compact" : "bots-next-frame-wide");

/** Loads the new layout, waits for this worker's computer and takes the journey's width. */
async function openBots(page: Page, width: number) {
  await waitForHost(page);
  await setWidth(page, width);
  await expect(frame(page, width)).toBeVisible({ timeout: 45_000 });
}

/** Opens a Bot: its row in the selector on a wide window, its card on a phone's Home. */
/** Where the Bots are listed. */
const botList = (page: Page, width: number) =>
  page.getByTestId(width < 900 ? "bots-next-home-page" : "bots-next-column");

async function showBot(page: Page, width: number, name: string) {
  await botList(page, width).getByText(name, { exact: true }).first().click();
  await expect(page.getByTestId("bots-next-chat")).toBeVisible();
}

async function send(page: Page, text: string) {
  await composer(page).fill(text);
  const button = page.getByRole("button", { name: "Send message", exact: true }).filter({
    visible: true,
  });
  await expect(button).toBeEnabled({ timeout: 45_000 });
  await button.click();
}

const answered = (page: Page) =>
  page.getByTestId("assistant-message").getByText("(end of synthetic stream)", { exact: true });

for (const [width, theme] of SIZES) {
  test(`new layout: a new Bot is named, sends its first message and continues (${width}px, ${theme})`, async ({
    page,
    e2eWorkerClient,
  }, testInfo) => {
    test.setTimeout(240_000);
    const serverId = getServerId();
    await seedBots(page, {
      theme,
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
    await openBots(page, width);
    if (width < 900) {
      await page.getByRole("button", { name: "New bot" }).click();
    } else {
      await page.getByTestId("bot-board-add").click();
      await page.getByTestId("bot-board-new-bot").click();
    }
    const place = page.getByTestId("bots-next-new-bot");
    // A phone's sheet puts the test id on its header only, so the form is found on the page.
    const create = page.getByRole("button", { name: "Create", exact: true });
    await expect(create).toBeDisabled({ timeout: 30_000 });
    await page.getByPlaceholder("Research", { exact: true }).fill("Researcher");
    await page.getByPlaceholder("Finds and sums up what's out there").fill("Researches");
    await expect(create).toBeEnabled();
    await create.click();
    await expect(place).toHaveCount(0);
    await expect
      .poll(async () =>
        (await savedBots(page)).dots.filter((dot: { name: string }) => dot.name === "Researcher"),
      )
      .toHaveLength(1);
    const created = await savedBots(page);
    const bot = created.dots.find((dot: { name: string }) => dot.name === "Researcher");
    expect(created.chats).toHaveLength(0);
    // The new Bot is the open one, with its composer ready.
    await expect(composer(page)).toBeVisible({ timeout: 45_000 });
    // This list is the computer's: the Bot is in it once the computer has it. Reload only after
    // that, since a reload before the send keeps a new Bot on this device only. A phone's chat
    // covers the list, so go back to it first.
    if (width < 900) await page.getByTestId("bots-next-chat-back").click();
    await expect(botList(page, width).getByText("Researcher", { exact: true }).first()).toBeVisible(
      {
        timeout: 45_000,
      },
    );

    // Bind it to the mock model the way the composer's model picker saves it, then send.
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
    await openBots(page, width);
    await showBot(page, width, "Researcher");
    await send(page, "First request for the new Bot");
    const agentId = await savedAgentId(page);
    await expect
      .poll(() => userMessages(e2eWorkerClient, agentId), { timeout: 45_000 })
      .toEqual([expect.stringContaining("First request for the new Bot")]);
    await expect(answered(page).last()).toBeVisible({ timeout: 60_000 });

    // The conversation continues in the same chat.
    expect((await e2eWorkerClient.waitForFinish(agentId, 60_000)).status).toBe("idle");
    await send(page, "Second request in the same chat");
    await expect
      .poll(() => userMessages(e2eWorkerClient, agentId), { timeout: 45_000 })
      .toEqual([
        expect.stringContaining("First request for the new Bot"),
        expect.stringContaining("Second request in the same chat"),
      ]);
    const sent = await savedBots(page);
    expect(sent.chats).toHaveLength(1);
    expect(sent.chats[0]).toMatchObject({ dotId: bot.id, serverId });
    await page.screenshot({ path: testInfo.outputPath(`next-first-send-${width}.png`) });
    await removeBotChatProject(page, e2eWorkerClient);
  });

  test(`new layout: a waiting plan is reached from Needs you and approved in its chat (${width}px, ${theme})`, async ({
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
    await openBots(page, width);
    await showBot(page, width, "Planner");
    await send(page, "Emit a synthetic plan approval");
    const agentId = await savedAgentId(page);
    const implement = page
      .getByRole("button", { name: "Implement", exact: true })
      .filter({ visible: true });
    await expect(implement).toBeVisible({ timeout: 45_000 });
    const pending = async () =>
      (await client.fetchAgent({ agentId }))?.agent.pendingPermissions ?? [];

    // Needs you: from Bots Home, on the phone's Bots tab or beside the column.
    if (width < 900) {
      await page.getByTestId("bots-next-chat-back").click();
      await page.getByTestId("bot-hub-approvals-open").click();
    } else {
      await page.getByTestId("bot-board-overview").click();
      await page.getByTestId("bot-hub-approvals-open").click();
    }
    const open = page.getByRole("button", { name: "Open Planner", exact: true });
    await expect(open).toBeVisible({ timeout: 45_000 });
    expect(await pending()).toHaveLength(1);
    await page.screenshot({ path: testInfo.outputPath(`next-needs-you-${width}.png`) });
    await open.click();
    await implement.click();
    await expect.poll(pending, { timeout: 30_000 }).toHaveLength(0);
    await removeBotChatProject(page, e2eWorkerClient);
  });

  test(`new layout: a Bot's schedule pauses and runs now (${width}px, ${theme})`, async ({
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
    await openBots(page, width);
    await showBot(page, width, "Digest");
    await send(page, "Start the digest");
    const agentId = await savedAgentId(page);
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
      if (width < 900) await page.getByTestId("bots-next-chat-back").click();
      await page.getByRole("button", { name: "Scheduled & activity", exact: true }).click();
      // Scheduled & activity only lists; a routine is changed in its Bot's Routines.
      await expect(page.getByTestId(`bot-activity-schedule-${scheduleId}`)).toBeVisible({
        timeout: 45_000,
      });
      await page.getByTestId("bot-activity-routines-digest").click();
      const routines = page.getByTestId("bots-next-routines-place");
      const active = routines.getByRole("switch", { name: "Daily digest is active" });
      const status = async () =>
        (await client.scheduleInspect({ id: scheduleId })).schedule?.status;
      await active.click();
      await expect.poll(status).toBe("paused");
      await active.click();
      await expect.poll(status).toBe("active");
      await routines.getByText("Daily digest", { exact: true }).click();
      let asked = "";
      page.once("dialog", async (dialog) => {
        asked = dialog.message();
        await dialog.accept();
      });
      await page.getByText("Run now", { exact: true }).click();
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

test("new layout: on a phone, a swipe from the right edge opens the open Bot's settings", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await seedBots(page, {
    theme: "light",
    dots: [
      {
        id: "writer",
        name: "Writer",
        instructions: "Write drafts.",
        spaceId: null,
        modelBinding: mockModel(getServerId()),
      },
    ],
    selectedDotId: "writer",
  });
  await page.goto("/dots");
  await openBots(page, 390);
  await showBot(page, 390, "Writer");
  await expect(composer(page)).toBeVisible({ timeout: 45_000 });
  await expect(page.getByTestId("bots-next-bot-panel")).toHaveCount(0);
  await swipeOpenMobileExplorer(page);
  await expect(page.getByTestId("bots-next-bot-panel")).toBeVisible();
});
