import { expect, test } from "../support/fixtures";
import { composerLocator, submitMessageWithButton } from "../support/helpers/composer";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";
import { getServerId } from "../support/helpers/server-id";
import { emptyDotsData } from "../../src/features/agent-session/bots/model";

test("only a person's composer send delivers Bot mentions, including to a busy Bot", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const source = await seedMockAgentWorkspace({ repoPrefix: "bot-tags", title: "Mention origin" });
  try {
    const serverId = getServerId();
    const bots = await Promise.all(
      ["Rimuru", "Build Bot"].map(async (name) => ({
        name,
        agent: await source.client.createAgent({
          provider: "mock",
          modeId: "load-test",
          model: "e2e-fast-stream",
          title: name,
          cwd: source.cwd,
          workspaceId: source.workspaceId,
        }),
      })),
    );
    const [rimuru, build] = bots;
    const data = {
      ...emptyDotsData(),
      dots: bots.map(({ name, agent }) => ({
        id: agent.id,
        name,
        instructions: "",
        spaceId: null,
      })),
      chats: bots.map(({ name, agent }) => ({
        draftId: `draft-${agent.id}`,
        dotId: agent.id,
        pageId: null,
        title: name,
        createdAt: Date.now(),
        serverId,
        workspaceId: source.workspaceId,
        agentId: agent.id,
      })),
    };
    await page.addInitScript((value) => {
      if (!localStorage.getItem("amble-dots-v1")) {
        localStorage.setItem("amble-dots-v1", JSON.stringify(value));
      }
    }, data);
    await openAgentRoute(page, source);

    const composer = composerLocator(page);
    await composer.fill("@Rim");
    const suggestion = page.getByText("@Rimuru", { exact: true });
    await expect(suggestion).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("mention-suggestions.png") });
    await suggestion.click();
    await expect(composer).toHaveValue("@Rimuru ");

    await source.client.sendAgentMessage(
      build.agent.id,
      "hold a running shell tool call for 12000ms",
    );
    await source.client.waitForAgentUpsert(
      build.agent.id,
      (agent) => agent.status === "running",
      15000,
    );
    const prompt = "Review the draft";
    await submitMessageWithButton(page, `@Rimuru @Build Bot ${prompt}`);
    const receipts = page.getByTestId("tag-receipt");
    await expect(receipts).toHaveCount(2);
    await expect(receipts.filter({ hasText: "Sent to Build Bot" })).toContainText(
      "Queued behind the current turn",
    );
    await expect(receipts.filter({ hasText: "Sent to Rimuru" })).not.toContainText(
      "Queued behind the current turn",
    );
    await expect
      .poll(async () => JSON.stringify(await source.client.listAgentQueue(build.agent.id)))
      .toContain(prompt);
    await page.screenshot({ path: testInfo.outputPath("mention-sent.png") });
    const feed = page.getByTestId("agent-chat-scroll").filter({ visible: true });
    await expect(feed.getByText(prompt, { exact: true })).toHaveCount(0);

    await expect(composer).toHaveValue("");
    const unknown = "@NobodyHere stays in this chat";
    await submitMessageWithButton(page, unknown);
    await expect(feed.getByText(unknown, { exact: true })).toBeVisible();
    await source.client.waitForFinish(source.agentId, 15000);
    await source.client.sendAgentMessage(
      source.agentId,
      "Generate a title and a git branch name for a coding agent. Return JSON only with fields 'title' and 'branch'.\n<user-prompt>\nAgent reply mentions @Rimuru\n</user-prompt>",
    );
    await expect(feed.getByText(/"title"\s*:\s*"Agent reply mentions @Rimuru"/)).toBeVisible();
    await expect(receipts).toHaveCount(2);

    await receipts.filter({ hasText: "Sent to Rimuru" }).getByTestId("tag-open-chat").click();
    await expect(feed.getByText(/I tagged you from.*Mention origin/)).toBeVisible();
    await expect(feed.getByText(/Agent reply mentions @Rimuru/)).toHaveCount(0);
    await openAgentRoute(page, {
      workspaceId: source.workspaceId,
      agentId: build.agent.id,
    });
    await expect(feed.getByText(/Review the draft/)).toBeVisible({
      timeout: 20_000,
    });
  } finally {
    await source.cleanup();
  }
});
