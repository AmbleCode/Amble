import { expect, test, type Page } from "../support/fixtures";
import type { SeedDaemonClient } from "../support/helpers/seed-client";
import { getServerId } from "../support/helpers/server-id";

// The new Bots layout against a real computer: a Bot's row says when a run finished or failed
// while the person was elsewhere and stops saying it once they have seen the result; the list can
// be a compact grid; and the switching keys move between Bots unless the person is typing.

const BOTS = [
  { id: "planner", name: "Planner" },
  { id: "scout", name: "Scout" },
  { id: "writer", name: "Writer" },
];

async function seedBots(page: Page, serverId: string) {
  // This worker owns its isolated daemon. Keep installed and development hosts out of discovery.
  await page.route(/:(6767|6768|6770)\b/, (route) => route.abort());
  await page.routeWebSocket(/:(6767|6768|6770)\b/, (socket) => socket.close());
  await page.addInitScript(
    ({ serverId: host, bots }) => {
      if (localStorage.getItem("amble.bots-next-switching.e2e")) return;
      localStorage.setItem("amble.bots-next-switching.e2e", "seeded");
      localStorage.setItem(
        "@paseo:app-settings",
        JSON.stringify({ botEnabled: true, theme: "auto", experienceMode: "developer" }),
      );
      localStorage.setItem(
        "amble-dots-v1",
        JSON.stringify({
          version: 1,
          spaces: [],
          dots: bots.map((bot) => ({
            ...bot,
            instructions: "Help.",
            spaceId: null,
            modelBinding: { serverId: host, provider: "mock", model: "e2e-fast-stream" },
          })),
          pages: [],
          tab: "dots",
          selectedDotId: "planner",
          selectedSpaceId: null,
          selectedPageId: null,
          tasks: {},
          query: "",
          layout: "list",
          sort: "recent",
          chats: [],
        }),
      );
    },
    { serverId, bots: BOTS },
  );
}

async function chatAgent(page: Page, botId: string): Promise<string> {
  return page.evaluate((id) => {
    const data = JSON.parse(localStorage.getItem("amble-dots-v1")!) as {
      chats: { dotId: string; agentId?: string }[];
    };
    return data.chats.find((chat) => chat.dotId === id)?.agentId ?? "";
  }, botId);
}

const row = (page: Page, botId: string) => page.getByTestId(`bot-board-bot-${botId}`);
const header = (page: Page) => page.getByTestId("bots-next-chat-header");
const composer = (page: Page) =>
  page.getByRole("textbox", { name: "Message agent...", exact: true }).filter({ visible: true });

async function send(page: Page, text: string) {
  await composer(page).fill(text);
  const button = page
    .getByRole("button", { name: "Send message", exact: true })
    .filter({ visible: true });
  await expect(button).toBeEnabled({ timeout: 45_000 });
  await button.click();
}

/** The Bots as the selector lists them, top to bottom. */
async function listed(page: Page): Promise<string[]> {
  return page
    .locator('[data-testid^="bot-board-bot-"]')
    .evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("data-testid")!.replace("bot-board-bot-", "")),
    );
}

/** Takes the keyboard out of any text field, as a press on the chat's own header does. */
async function leaveTextFields(page: Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

async function shoot(page: Page, name: string) {
  const directory = process.env.E2E_SCREENSHOT_DIR;
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(500);
    const file = `${name}-${scheme}.png`;
    await page.screenshot({
      path: directory ? `${directory}/${file}` : test.info().outputPath(file),
    });
  }
}

test("a Bot's row reports a finished or failed run until it is seen, in a list or a grid, and keys switch Bots", async ({
  page,
  e2eWorkerClient,
}) => {
  test.setTimeout(240_000);
  const client = e2eWorkerClient as unknown as SeedDaemonClient;
  await seedBots(page, getServerId());
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dots?ui=next");
  await expect(page.getByTestId("bots-next-frame-wide")).toBeVisible({ timeout: 45_000 });
  await expect(row(page, "writer")).toBeVisible({ timeout: 45_000 });

  // One chat each for two Bots. Their first runs end on screen, so their rows stay ready.
  const agents: Record<string, string> = {};
  for (const bot of BOTS.slice(0, 2)) {
    await row(page, bot.id).click();
    await expect(header(page).getByText(bot.name, { exact: true })).toBeVisible();
    await send(page, `Hello ${bot.name}`);
    await expect
      .poll(async () => (agents[bot.id] = await chatAgent(page, bot.id)), { timeout: 45_000 })
      .not.toBe("");
    await client.waitForFinish(agents[bot.id]!, 45_000);
    await expect(row(page, bot.id)).toContainText("Ready when you are", { timeout: 45_000 });
  }

  // Runs that end while the person is at another Bot are reported on their rows.
  await row(page, "writer").click();
  await expect(header(page).getByText("Writer", { exact: true })).toBeVisible();
  await client.sendAgentMessage(agents.planner!, "Emit synthetic turn failure");
  await client.sendAgentMessage(agents.scout!, "Once more");
  await expect(row(page, "planner")).toContainText("Failed", { timeout: 45_000 });
  await expect(row(page, "scout")).toContainText("Finished", { timeout: 45_000 });
  await shoot(page, "list-desktop");

  await page.getByTestId("bot-board-view").click();
  await expect(page.getByTestId("bot-board-grid")).toBeVisible();
  await expect(row(page, "planner")).toContainText("Failed");
  await expect(row(page, "scout")).toContainText("Finished");
  await shoot(page, "grid-desktop");

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId("bots-next-frame-compact")).toBeVisible();
  const back = page.getByTestId("bots-next-chat-back");
  if (await back.isVisible()) await back.click();
  await expect(page.getByTestId("bot-board-grid")).toBeVisible();
  await shoot(page, "grid-390");
  await page.getByTestId("bot-board-view").click();
  await expect(page.getByTestId("bot-board-grid")).toHaveCount(0);
  await shoot(page, "list-390");
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByTestId("bots-next-frame-wide")).toBeVisible();

  // Seeing the result clears it, and only for the Bot that was opened.
  await row(page, "scout").click();
  await expect(header(page).getByText("Scout", { exact: true })).toBeVisible();
  await expect(row(page, "scout")).toContainText("Ready when you are", { timeout: 45_000 });
  await expect(row(page, "planner")).toContainText("Failed");

  // While the person types, the keys stay with the text.
  await composer(page).click();
  await page.keyboard.press("Alt+KeyJ");
  await page.keyboard.press("Alt+KeyK");
  await page.waitForTimeout(500);
  await expect(header(page).getByText("Scout", { exact: true })).toBeVisible();

  const order = await listed(page);
  expect([...order].sort()).toEqual(["planner", "scout", "writer"]);
  const nameAt = (index: number) =>
    BOTS.find((bot) => bot.id === order[(index + order.length) % order.length])!.name;
  const start = order.indexOf("scout");
  await leaveTextFields(page);

  // Next twice without touching anything in between: the chat that opens leaves the keyboard be.
  await page.keyboard.press("Alt+KeyJ");
  await expect(header(page).getByText(nameAt(start + 1), { exact: true })).toBeVisible();
  await page.keyboard.press("Alt+KeyJ");
  await expect(header(page).getByText(nameAt(start + 2), { exact: true })).toBeVisible();
  await page.keyboard.press("Alt+KeyK");
  await expect(header(page).getByText(nameAt(start + 1), { exact: true })).toBeVisible();
  for (const position of [1, 2, 3]) {
    await page.keyboard.press("Alt+KeyB");
    await page.keyboard.press(`Digit${position}`);
    await expect(header(page).getByText(nameAt(position - 1), { exact: true })).toBeVisible();
  }
  // A result reached by a key is seen like any other.
  await expect(row(page, "planner")).toContainText("Ready when you are", { timeout: 45_000 });
});
