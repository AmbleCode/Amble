import { expect, test, type Page } from "../support/fixtures";
import type { SeedDaemonClient } from "../support/helpers/seed-client";
import { getServerId } from "../support/helpers/server-id";

// Needs you in the new Bots layout, against a real computer: a Bot's question is listed under its
// Bot, nothing answers it by itself, a request that asks several questions with choices is
// answered in its chat, never from a typed answer here, and the question is still listed after a
// full page reload.

interface PendingClient {
  fetchAgent(options: {
    agentId: string;
  }): Promise<{ agent: { pendingPermissions?: { kind?: string }[] } } | null>;
  songBots(request: { action: "get" }): Promise<{ document?: { chats: { agentId?: string }[] } }>;
}

async function seedBots(page: Page, serverId: string) {
  // This worker owns its isolated daemon. Keep installed and development hosts out of discovery.
  await page.route(/:(6767|6768|6770)\b/, (route) => route.abort());
  await page.routeWebSocket(/:(6767|6768|6770)\b/, (socket) => socket.close());
  await page.addInitScript(
    ({ serverId: host }) => {
      if (localStorage.getItem("amble.bots-next-needs-you.e2e")) return;
      localStorage.setItem("amble.bots-next-needs-you.e2e", "seeded");
      localStorage.setItem(
        "@paseo:app-settings",
        JSON.stringify({ songEnabled: true, theme: "dark", experienceMode: "developer" }),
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
  await expect(page.getByRole("button", { name: "Hosts", exact: true })).toContainText(
    "Connected",
    { timeout: 45_000 },
  );
  await page
    .getByRole("button", { name: /^Open bot:? Planner$/ })
    .filter({ visible: true })
    .first()
    .click();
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
        ((await client.songBots({ action: "get" })).document?.chats ?? []).map(
          (chat) => chat.agentId,
        ),
      { timeout: 45_000 },
    )
    .toContain(agentId);

  // The new layout, for this session.
  // Switched in place, as a link inside the app does, so the app keeps what it has loaded.
  await page.evaluate(() => {
    window.history.pushState({}, "", "/dots?ui=next");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page.getByTestId("bots-next-frame-wide")).toBeVisible({ timeout: 45_000 });
  // Home holds Needs you beside the column.
  await page.getByTestId("bots-next-open-home").click();
  const needsYou = page.getByTestId("bots-next-needs-you");
  await expect(needsYou.getByText("Which surface should this apply to?")).toBeVisible({
    timeout: 45_000,
  });
  await expect(needsYou.getByText("Answer this in its chat.")).toBeVisible();

  // Opening it answered nothing, and nothing answers while it is open.
  await page.waitForTimeout(2_000);
  expect(await pending(client, agentId)).toHaveLength(1);

  // Several questions with choices are answered in the chat: a typed answer sends nothing.
  await needsYou.getByRole("textbox", { name: "Your answer" }).fill("App");
  await needsYou.getByRole("button", { name: "Send answer" }).click();
  await expect(needsYou.getByText("Answer this question in its chat.")).toBeVisible();
  expect(await pending(client, agentId)).toHaveLength(1);

  // Full reloads: the question was asked before the page, so no live event brings it back. After
  // the first reload's directory read the device cache holds a cursor past the waiting agent's
  // last change, so the second reload is the one a person makes later in the day.
  for (const reload of [1, 2]) {
    await page.waitForTimeout(3_000);
    await page.reload();
    await expect(page.getByTestId("bots-next-frame-wide")).toBeVisible({ timeout: 45_000 });
    await page.getByTestId("bots-next-open-home").click();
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
  await page.goto("/dots?ui=next");
  await expect(page.getByTestId("bots-next-frame-wide")).toBeVisible({ timeout: 45_000 });
  await page.getByTestId("bots-next-open-home").click();
  const home = page.getByTestId("bots-next-home");
  await expect(home.getByTestId("song-home-continue")).toBeDisabled();
  await home.getByTestId("song-home-input").fill("@Planner Draft the launch note");
  await expect(home.getByTestId("song-home-continue")).toBeEnabled();
  await home.getByTestId("song-home-continue").click();

  // The Bot's own composer has the message, unsent, and the new layout has stepped aside.
  await expect(page.getByTestId("bots-next-frame-wide")).toHaveCount(0, { timeout: 45_000 });
  const composer = page
    .getByRole("textbox", { name: "Message agent...", exact: true })
    .filter({ visible: true });
  await expect(composer).toHaveValue("Draft the launch note", { timeout: 45_000 });
  // Nothing was sent: no chat was made from it (this worker's computer may keep other chats).
  await page.waitForTimeout(2_000);
  const titles = ((await savedBots(page)).chats as { title: string }[]).map((chat) => chat.title);
  expect(titles).not.toContain("Draft the launch note");
});
