import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { expect, test, type Page } from "../support/fixtures";
import { connectDaemonClient } from "../support/helpers/daemon-client-loader";
import { getE2EDaemonPort } from "../support/helpers/daemon-port";
import { getServerId } from "../support/helpers/server-id";

async function prepareBotsMockCatalog() {
  const client = await connectDaemonClient<DaemonClient>({
    clientIdPrefix: "song-conversation-catalog",
    connectionTimeoutMs: 10_000,
  });
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    // A snapshot read can still be loading. Await only this synthetic catalog so
    // this regression exercises conversation continuity with a ready saved model.
    const snapshot = await Promise.race([
      (async () => {
        await client.refreshProvidersSnapshot({ providers: ["mock"] });
        return client.getProvidersSnapshot();
      })(),
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(
          () => reject(new Error("Music mock catalog was not ready within 30s")),
          30_000,
        );
      }),
    ]);
    const provider = snapshot.entries.find((entry) => entry.provider === "mock");
    expect(provider).toMatchObject({ enabled: true, status: "ready" });
    expect(provider?.models?.some((model) => model.id === "ten-second-stream")).toBe(true);
  } finally {
    clearTimeout(timeout);
    await client.close();
  }
}

async function waitForBotsHost(page: Page, serverId: string) {
  await expect(page.getByTestId("wide-shell")).toBeVisible();
  await page.getByTestId("sidebar-hosts-trigger").filter({ visible: true }).click();
  const host = page.getByTestId(`sidebar-host-row-${serverId}`).filter({ visible: true });
  await expect(host).toBeVisible({ timeout: 45_000 });
  const row = host.locator("..");
  await expect(row).toContainText("Connected", { timeout: 45_000 });
  await expect(row).toContainText(getE2EDaemonPort());
  await page.keyboard.press("Escape");
  await expect(host).not.toBeVisible();
}

async function openBotsOverview(page: Page, width: number) {
  const overview = page.getByTestId("song-bots-overview");
  if (await overview.isVisible()) return;
  if (width < 900) {
    // A phone has no sidebar: the header toggle shows the Bots overview.
    await page.getByRole("button", { name: "Toggle Bots navigation", exact: true }).click();
  } else {
    // A wide layout shows the open bot's messages; its header returns to the overview.
    await page.getByRole("button", { name: "Messages overview", exact: true }).click();
  }
  await expect(overview).toBeVisible({ timeout: 45_000 });
}

async function expectCenteredBotsComposer(page: Page) {
  const source = page
    .getByRole("textbox", { name: "Source page URL", exact: true })
    .locator("xpath=ancestor::*[@tabindex='0'][1]");
  const editor = page.getByTestId("message-input-root").filter({ visible: true });
  const landing = page.getByTestId("song-conversation-landing");
  await expect
    .poll(async () => {
      const [reference, message, panel] = await Promise.all([
        source.boundingBox(),
        editor.boundingBox(),
        landing.boundingBox(),
      ]);
      if (!reference || !message || !panel) return Infinity;
      const centered = Math.abs(message.x + message.width / 2 - (panel.x + panel.width / 2));
      // The composer is inset symmetrically in the panel; the source link control has its own inset.
      const left = message.x - panel.x;
      const right = panel.x + panel.width - (message.x + message.width);
      return Math.max(centered, Math.abs(left - right));
    })
    .toBeLessThanOrEqual(1);
  const reference = (await source.boundingBox())!;
  const message = (await editor.boundingBox())!;
  expect(message.y - reference.y - reference.height).toBeGreaterThanOrEqual(8);
}

async function waitForBotsCompletedTurns(
  client: Pick<DaemonClient, "fetchAgentTimeline">,
  agentId: string,
  count: number,
) {
  type Timeline = Awaited<ReturnType<DaemonClient["fetchAgentTimeline"]>>;
  let result!: {
    timeline: Timeline;
    completed: { turnId: string | undefined; messageId: string | undefined }[];
  };
  await expect
    .poll(
      async () => {
        // Read all of this isolated two-turn history, including the first turn
        // when compact rendering has virtualized it out of the DOM.
        const timeline = await client.fetchAgentTimeline(agentId, {
          direction: "tail",
          projection: "projected",
          limit: 0,
          preferCached: false,
        });
        // finishTurn emits this terminal assistant text, then turn_completed.
        // Its separate finalText result is not a rendered timeline message.
        const completed = timeline.entries.flatMap(({ item, turnId }) =>
          item.type === "assistant_message" &&
          item.text.trimEnd().endsWith("_(end of synthetic stream)_")
            ? [{ turnId, messageId: item.messageId }]
            : [],
        );
        result = { timeline, completed };
        return completed.length;
      },
      { timeout: 45_000, intervals: [500, 1_000] },
    )
    .toBe(count);
  expect(result.timeline.agentId).toBe(agentId);
  expect(result.timeline.cached).not.toBe(true);
  expect(result.timeline.hasOlder).toBe(false);
  expect(result.timeline.hasNewer).toBe(false);
  for (const completion of result.completed) {
    expect(completion.turnId).toEqual(expect.any(String));
    expect(completion.turnId).not.toBe("");
    expect(completion.messageId).toEqual(expect.any(String));
    expect(completion.messageId).not.toBe("");
  }
  expect(new Set(result.completed.map(({ turnId }) => turnId)).size).toBe(count);
  expect(new Set(result.completed.map(({ messageId }) => messageId)).size).toBe(count);
  return result;
}

for (const [width, theme] of [
  [1440, "dark"],
  [390, "light"],
] as const) {
  test(`Music sends and continues in its own conversation (${width}px, ${theme})`, async ({
    page,
    e2eWorkerClient,
  }, testInfo) => {
    test.setTimeout(180_000);
    const serverId = getServerId();
    const beforeProjects = new Set(
      (await e2eWorkerClient.fetchWorkspaces()).entries.map((entry) => entry.projectId),
    );
    // The desktop host picker exposes connection details. Compact Song keeps
    // the global sidebar closed and uses a separate mobile computer selector.
    await page.setViewportSize({ width: 1440, height: 900 });
    // This fixture owns only its isolated worker. Keep the installed host and
    // the separate development/validation hosts out of discovery and retries.
    await page.route(/:(6767|6768|6770)\b/, (route) => route.abort());
    await page.routeWebSocket(/:(6767|6768|6770)\b/, (socket) => socket.close());
    await page.addInitScript(
      ({ host, appearance }) => {
        if (localStorage.getItem("lyre.song-continuity.e2e")) return;
        localStorage.setItem("lyre.song-continuity.e2e", "seeded");
        localStorage.setItem(
          "@paseo:app-settings",
          JSON.stringify({
            songEnabled: true,
            theme: appearance,
            experienceMode: "developer",
          }),
        );
        localStorage.setItem(
          "amble-dots-v1",
          JSON.stringify({
            version: 1,
            spaces: [],
            dots: [
              {
                id: "researcher",
                name: "Researcher",
                instructions: "Help with the user's research.",
                spaceId: null,
                modelBinding: { serverId: host, provider: "mock", model: "ten-second-stream" },
              },
              { id: "writer", name: "Writer", instructions: "Help write drafts.", spaceId: null },
            ],
            pages: [],
            tab: "dots",
            selectedDotId: "researcher",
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
      { host: serverId, appearance: theme },
    );
    try {
      await page.goto("/dots");
      // The Bots home asks for a Bot and a message, then Continue stages it in that Bot's composer.
      await page.getByRole("button", { name: "Choose a Bot", exact: true }).click();
      await page.getByTestId("song-bot-selector-option-researcher").click();
      await page
        .getByRole("textbox", { name: "Message for your Bots", exact: true })
        .fill("Music continuity first request");
      await page.getByTestId("song-home-continue").click();
      const composer = page
        .getByRole("textbox", { name: "Message agent...", exact: true })
        .filter({ visible: true });
      const task = composer;
      await expect(task).toHaveValue("Music continuity first request", { timeout: 45_000 });
      // Song's device data can render before its bound host finishes connecting.
      // Preparing a bound model deliberately denies an offline host.
      await waitForBotsHost(page, serverId);
      await prepareBotsMockCatalog();
      await page.setViewportSize({ width, height: 900 });
      await expect(page.getByTestId(width === 390 ? "compact-shell" : "wide-shell")).toBeVisible();
      await expect(task).toHaveValue("Music continuity first request");
      await expect(page.getByTestId("task-mode-control").filter({ visible: true })).toHaveCount(0);
      await expect(page.getByText("What would you like to change?", { exact: true })).toHaveCount(
        0,
      );
      await expect(page.getByRole("button", { name: "Prepare chat", exact: true })).toHaveCount(0);
      await expect(
        page.getByTestId("agent-controls-toolbar").filter({ visible: true }),
      ).toBeVisible();
      await expect(page.getByRole("textbox").filter({ visible: true })).toHaveCount(1);
      await page.getByRole("button", { name: "Add source page link", exact: true }).click();
      await page.getByRole("textbox", { name: "Source page URL", exact: true }).fill("https://");
      await expect(page.getByRole("button", { name: "Send message", exact: true })).toBeDisabled();
      await expect(page.getByText("Enter a complete http or https source URL.")).toBeVisible();
      await page
        .getByRole("textbox", { name: "Source page URL", exact: true })
        .fill("https://example.com/research");
      await expectCenteredBotsComposer(page);
      await page.screenshot({
        path: testInfo.outputPath(`song-start-${width}.png`),
        fullPage: true,
      });
      expect(
        (await e2eWorkerClient.fetchWorkspaces()).entries
          .map((entry) => entry.projectId)
          .every((id) => beforeProjects.has(id)),
      ).toBe(true);
      await page.reload();
      // A reload returns to the Bots home; reopen the Bot to reach its retained draft.
      await page.getByRole("button", { name: /^Open bot: Researcher/ }).click();
      await expect(composer).toHaveValue("Music continuity first request", { timeout: 45_000 });
      await expect(page.getByRole("textbox", { name: "Source page URL", exact: true })).toHaveValue(
        "https://example.com/research",
      );
      await expectCenteredBotsComposer(page);
      await expect(page.getByRole("button", { name: "Send message", exact: true })).toBeEnabled({
        timeout: 45_000,
      });
      await expect(composer).toHaveValue(/Music continuity first request/, { timeout: 45_000 });
      await expect(page).toHaveURL(/\/dots(?:\?|$)/);
      await page.getByRole("button", { name: "Send message", exact: true }).click();
      // The send is accepted when the app writes the chat link; the host binding and agent follow
      // when the create-flow receipt lands.
      await expect
        .poll(
          async () => {
            const chat = (
              await page.evaluate(() => JSON.parse(localStorage.getItem("amble-dots-v1")!))
            ).chats[0];
            return chat?.serverId === serverId && typeof chat?.agentId === "string";
          },
          { timeout: 45_000 },
        )
        .toBe(true);
      const created = await page.evaluate(() => JSON.parse(localStorage.getItem("amble-dots-v1")!));
      expect(created.chats).toHaveLength(1);
      expect(created.chats[0]).toMatchObject({ dotId: "researcher", serverId });
      expect(typeof created.chats[0].agentId).toBe("string");
      const agentId = created.chats[0].agentId as string;
      expect((await e2eWorkerClient.fetchAgent({ agentId }))?.agent).toMatchObject({
        id: agentId,
        workspaceId: created.chats[0].workspaceId,
        provider: "mock",
        model: "ten-second-stream",
      });
      const firstTurn = await waitForBotsCompletedTurns(e2eWorkerClient, agentId, 1);
      // The finished synthetic turn's end marker is a finalText result, not a rendered row; the
      // user's message in the timeline is the UI proof that the chat opened and rendered.
      await expect(
        page.getByText("Music continuity first request", { exact: true }).last(),
      ).toBeVisible({ timeout: 45_000 });
      const initialMessages = firstTurn.timeline.entries.filter(
        ({ item }) => item.type === "user_message",
      );
      expect(initialMessages).toHaveLength(1);
      expect(initialMessages[0]!.item).toMatchObject({
        text: "Music continuity first request",
      });
      const context = await page.evaluate(
        (draftId) =>
          JSON.parse(
            localStorage.getItem(`amble-song-draft-context-v1:${encodeURIComponent(draftId)}`)!,
          ),
        created.chats[0].draftId,
      );
      expect(context.instructions).toContain("Help with the user's research.");
      expect(context.instructions).toContain("https://example.com/research");
      expect(initialMessages[0]!.item).toMatchObject({
        attachments: [
          {
            type: "text",
            mimeType: "text/plain",
            title: "Specialist context",
            text: context.instructions,
          },
        ],
      });
      await expect(page).toHaveURL(/\/dots(?:\?|$)/);
      await expect(page.getByTestId("song-conversation")).toBeVisible();
      await expect(page.getByTestId("task-mode-control").filter({ visible: true })).toHaveCount(0);
      await expect(page.getByText("What would you like to change?", { exact: true })).toHaveCount(
        0,
      );
      await composer.fill("Keep this unsent specialist draft");
      await page.screenshot({
        path: testInfo.outputPath(`song-chat-${width}.png`),
        fullPage: true,
      });

      await openBotsOverview(page, width);
      await page.getByRole("button", { name: "Open bot: Writer", exact: true }).click();
      await expect(task).toBeVisible();
      await task.fill("Keep this separate writer task");
      await openBotsOverview(page, width);
      await page.getByRole("button", { name: "Open bot: Researcher", exact: true }).click();
      await expect(composer).toHaveValue("Keep this unsent specialist draft");

      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("amble-dots-v1")!));
      expect(saved.chats).toHaveLength(1);
      expect(saved.chats[0]).toMatchObject({ dotId: "researcher", serverId });
      expect(saved.chats[0].agentId).toBe(agentId);

      await page.reload();
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect(page.getByTestId("wide-shell")).toBeVisible({ timeout: 45_000 });
      // Reload creates a new browser connection to the same isolated worker.
      // Let automatic restoration settle before explicitly reopening its link.
      await waitForBotsHost(page, serverId);
      await page.setViewportSize({ width, height: 900 });
      await expect(page.getByTestId(width === 390 ? "compact-shell" : "wide-shell")).toBeVisible();
      await expect(composer).toHaveValue("Keep this unsent specialist draft");
      await expect(page.getByText(/DOTS_CHAT_UNAVAILABLE/)).not.toBeVisible();
      await expect(page).toHaveURL(/\/dots(?:\?|$)/);
      // Reopen the bot whose retained chat and draft survived the reload.
      await openBotsOverview(page, width);
      await page.getByRole("button", { name: "Open bot: Researcher", exact: true }).click();
      await expect(composer).toHaveValue("Keep this unsent specialist draft");
      await expect(page).toHaveURL(/\/dots(?:\?|$)/);
      await composer.fill("Music continuity follow-up request");
      await page
        .getByRole("button", { name: "Send message", exact: true })
        .filter({ visible: true })
        .click();
      const continued = await waitForBotsCompletedTurns(e2eWorkerClient, agentId, 2);
      expect(continued.completed[0]).toEqual(firstTurn.completed[0]);
      await expect(
        page.getByText("Music continuity follow-up request", { exact: true }).last(),
      ).toBeVisible({ timeout: 45_000 });
      const reloaded = await page.evaluate(() =>
        JSON.parse(localStorage.getItem("amble-dots-v1")!),
      );
      expect(reloaded.chats).toHaveLength(1);
      expect(reloaded.chats[0].agentId).toBe(agentId);
      expect(reloaded.tasks.writer).toBe("Keep this separate writer task");
      const messages = continued.timeline.entries.filter(
        ({ item }) => item.type === "user_message",
      );
      expect(messages).toHaveLength(2);
      expect(messages[0]!.item).toMatchObject({
        text: "Music continuity first request",
      });
      expect(messages[1]!.item).toMatchObject({ text: "Music continuity follow-up request" });
      await page.screenshot({
        path: testInfo.outputPath(`song-continued-${width}.png`),
        fullPage: true,
      });
      // The chat's workspace is already asserted at the daemon above: the agent's workspaceId is
      // the chat link's. The header's Open workspace button (`song-open-workspace`) was removed in
      // 8d140ed675 with the header-actions refactor, and this build offers no chat control that
      // opens the workspace, so the journey ends on the conversation it proved.
    } finally {
      await page.close();
      const after = await e2eWorkerClient.fetchWorkspaces();
      for (const projectId of new Set(after.entries.map((entry) => entry.projectId))) {
        if (!beforeProjects.has(projectId)) await e2eWorkerClient.removeProject(projectId);
      }
    }
  });
}
