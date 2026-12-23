import { expect, test, type Page } from "../support/fixtures";
import type { SeedDaemonClient } from "../support/helpers/seed-client";
import { getServerId } from "../support/helpers/server-id";

// Needs you in the new Bots layout, against a real computer: a Bot's question is listed under its
// Bot, nothing answers it by itself, a request that asks several questions with choices is
// answered in its chat, with no answer box here, and the question is still listed after a full
// page reload.

interface PendingClient {
  fetchAgent(options: {
    agentId: string;
  }): Promise<{ agent: { pendingPermissions?: { kind?: string }[] } } | null>;
  bots(request: { action: "get" }): Promise<{ document?: { chats: { agentId?: string }[] } }>;
}

async function seedBots(page: Page, serverId: string) {
  // This worker owns its isolated daemon. Keep installed and development hosts out of discovery.
  await page.route(/:(6767|6768|6770|6777)\b/, (route) => route.abort());
  await page.routeWebSocket(/:(6767|6768|6770|6777)\b/, (socket) => socket.close());
  await page.addInitScript(
    ({ serverId: host }) => {
      if (localStorage.getItem("amble.bots-next-needs-you.e2e")) return;
      localStorage.setItem("amble.bots-next-needs-you.e2e", "seeded");
      localStorage.setItem(
        "@paseo:app-settings",
        JSON.stringify({ botEnabled: true, theme: "dark", experienceMode: "developer" }),
      );
      localStorage.setItem(
        "amble-dots-v1",
        JSON.stringify({
          version: 1,
          spaces: [],
          dots: [
            {
              id: "planner",
              name: "Planner",
              instructions: "Plan the work.",
              spaceId: null,
              modelBinding: { serverId: host, provider: "mock", model: "ten-second-stream" },
            },
          ],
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
    { serverId },
  );
}

async function savedBots(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem("amble-dots-v1")!));
}

async function pending(client: PendingClient, agentId: string) {
  return (await client.fetchAgent({ agentId }))?.agent.pendingPermissions ?? [];
}

test("Needs you in the new layout lists a Bot's question, answers nothing by itself and keeps it after a reload", async ({
  page,
  e2eWorkerClient,
}) => {
  test.setTimeout(180_000);
  const client = e2eWorkerClient as unknown as PendingClient;
  await seedBots(page, getServerId());
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dots");
  await expect(page.getByTestId("wide-shell")).toBeVisible({ timeout: 45_000 });
  await expect(page.getByTestId("sidebar-host-connection-status")).toHaveAttribute(
    "aria-label",
    "Connected",
    { timeout: 45_000 },
  );
  await expect(page.getByTestId("bots-next-frame-wide")).toBeVisible({ timeout: 45_000 });
  await page.getByTestId("bots-next-column").getByText("Planner", { exact: true }).click();
  await expect(page.getByTestId("bots-next-chat")).toBeVisible();
  await page
    .getByRole("textbox", { name: "Message agent...", exact: true })
    .filter({ visible: true })
    .fill("Emit synthetic questions");
  const send = page.getByRole("button", { name: "Send message", exact: true }).filter({
    visible: true,
  });
  await expect(send).toBeEnabled({ timeout: 45_000 });
  await send.click();
  let agentId = "";
  await expect
    .poll(
      async () => {
        agentId = (await savedBots(page)).chats[0]?.agentId ?? "";
        return agentId ? (await pending(client, agentId)).map((row) => row.kind) : [];
      },
      { timeout: 45_000 },
    )
    .toEqual(["question"]);

  // The new layout reads the Bots the computer keeps: wait until it has this chat.
  await expect
    .poll(
      async () =>
        ((await client.bots({ action: "get" })).document?.chats ?? []).map((chat) => chat.agentId),
      { timeout: 45_000 },
    )
    .toContain(agentId);

  // The new layout, for this session.
  // Switched in place, as a link inside the app does, so the app keeps what it has loaded.
  await page.evaluate(() => {
    window.history.pushState({}, "", "/dots");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page.getByTestId("bots-next-frame-wide")).toBeVisible({ timeout: 45_000 });
  // Home's row for what waits opens Needs you beside the column.
  await page.getByTestId("bot-board-overview").click();
  await page.getByTestId("bot-hub-approvals-open").click();
  const needsYou = page.getByTestId("bots-next-needs-you");
  await expect(needsYou.getByText("Which surface should this apply to?")).toBeVisible({
    timeout: 45_000,
  });
  await expect(needsYou.getByText("Answer this in its chat.")).toBeVisible();

  // Opening it answered nothing, and nothing answers while it is open.
  await page.waitForTimeout(2_000);
  expect(await pending(client, agentId)).toHaveLength(1);

  // Several questions with choices are answered in the chat: no answer box is offered here.
  await expect(needsYou.getByRole("textbox", { name: "Your answer" })).toHaveCount(0);
  await expect(needsYou.getByRole("button", { name: "Open Planner", exact: true })).toBeVisible();
  expect(await pending(client, agentId)).toHaveLength(1);

  // Full reloads: the question was asked before the page, so no live event brings it back. After
  // the first reload's directory read the device cache holds a cursor past the waiting agent's
  // last change, so the second reload is the one a person makes later in the day.
  for (const reload of [1, 2]) {
    await page.waitForTimeout(3_000);
    await page.reload();
    await expect(page.getByTestId("bots-next-frame-wide")).toBeVisible({ timeout: 45_000 });
    await page.getByTestId("bot-board-overview").click();
    await page.getByTestId("bot-hub-approvals-open").click();
    await expect(
      needsYou.getByText("Which surface should this apply to?"),
      `listed after reload ${reload}`,
    ).toBeVisible({ timeout: 45_000 });
  }
  expect(await pending(client, agentId)).toHaveLength(1);

  const seed = e2eWorkerClient as unknown as SeedDaemonClient;
  const workspaceId = (await savedBots(page)).chats[0]?.workspaceId;
  const entry = (await seed.fetchWorkspaces()).entries.find((row) => row.id === workspaceId);
  if (entry) await seed.removeProject(entry.projectId);
});

test("Home in the new layout opens the chosen Bot's chat with the message ready, sending nothing", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await seedBots(page, getServerId());
  await page.setViewportSize({ width: 1440, height: 900 });
  // Nothing waits here, so the column's foot has no Home: a Needs you link opens it.
  await page.goto("/dots?view=approvals");
  await expect(page.getByTestId("bots-next-frame-wide")).toBeVisible({ timeout: 45_000 });
  const home = page.getByTestId("bots-next-home");
  await home.getByRole("button", { name: "Bots", exact: true }).click();
  await expect(home.getByTestId("bot-home-continue")).toBeDisabled();
  await home.getByTestId("bot-home-input").fill("@Planner Draft the launch note");
  await expect(home.getByTestId("bot-home-continue")).toBeEnabled();
  await home.getByTestId("bot-home-continue").click();

  // The new layout's own chat has the message, unsent.
  await expect(page.getByTestId("bots-next-frame-wide")).toBeVisible({ timeout: 45_000 });
  const composer = page
    .getByTestId("bots-next-chat")
    .getByRole("textbox", { name: "Message agent...", exact: true })
    .filter({ visible: true });
  await expect(composer).toHaveValue("Draft the launch note", { timeout: 45_000 });
  // Nothing was sent: no chat was made from it (this worker's computer may keep other chats).
  await page.waitForTimeout(2_000);
  const titles = ((await savedBots(page)).chats as { title: string }[]).map((chat) => chat.title);
  expect(titles).not.toContain("Draft the launch note");
});
